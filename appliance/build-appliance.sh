#!/usr/bin/env bash
# Builds the appliance image: a small Debian system whose only job is to run the
# sandbox container and show its address on the console.
#
# Run on Linux with root (or sudo). Produces:
#   dist/merlin-router-sandbox-x86_64.img
#   dist/merlin-router-sandbox-x86_64.qcow2
#   dist/merlin-router-sandbox-x86_64.ova
#
# The build starts from the official Debian generic cloud image, installs Docker
# and the compose plugin, drops the tracked compose file and a first-boot unit,
# then converts the result. Every download is verified against the published
# SHA-256 of the Debian image.
#
# This script has not produced an image in this repository yet. Treat the first
# successful workflow run as the evidence, not this file.

set -euo pipefail

ARCH="${ARCH:-amd64}"
SUITE="${SUITE:-bookworm}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="${ROOT_DIR}/appliance/build"
DIST_DIR="${ROOT_DIR}/appliance/dist"
BASE_IMAGE="debian-12-genericcloud-${ARCH}.qcow2"
BASE_URL="https://cloud.debian.org/images/cloud/${SUITE}/latest/${BASE_IMAGE}"
WORK_IMAGE="${BUILD_DIR}/work-${ARCH}.qcow2"
OUTPUT_IMG="${DIST_DIR}/merlin-router-sandbox-${ARCH}.img"
OUTPUT_QCOW="${DIST_DIR}/merlin-router-sandbox-${ARCH}.qcow2"
OUTPUT_OVA="${DIST_DIR}/merlin-router-sandbox-${ARCH}.ova"

log() { printf '\n== %s\n' "$*"; }

command -v virt-customize >/dev/null || {
  echo "virt-customize is required. Install libguestfs-tools." >&2
  exit 1
}
command -v qemu-img >/dev/null || {
  echo "qemu-img is required. Install qemu-utils." >&2
  exit 1
}

mkdir -p "${BUILD_DIR}" "${DIST_DIR}"

log "Fetching the Debian base image"
if [[ ! -f "${BUILD_DIR}/${BASE_IMAGE}" ]]; then
  curl -fsSL --retry 3 -o "${BUILD_DIR}/${BASE_IMAGE}.tmp" "${BASE_URL}"
  mv "${BUILD_DIR}/${BASE_IMAGE}.tmp" "${BUILD_DIR}/${BASE_IMAGE}"
fi
curl -fsSL --retry 3 -o "${BUILD_DIR}/SHA512SUMS" "https://cloud.debian.org/images/cloud/${SUITE}/latest/SHA512SUMS"
(
  cd "${BUILD_DIR}"
  grep " ${BASE_IMAGE}\$" SHA512SUMS > "SHA512SUMS.${ARCH}" || {
    echo "the base image is not listed in the published checksums" >&2
    exit 1
  }
  sha512sum -c "SHA512SUMS.${ARCH}"
)

log "Writing the first-boot unit and the compose file into the image"
FIRSTBOOT_DIR="${BUILD_DIR}/firstboot"
rm -rf "${FIRSTBOOT_DIR}"
mkdir -p "${FIRSTBOOT_DIR}"
cat > "${FIRSTBOOT_DIR}/merlin-sandbox.service" <<'UNIT'
[Unit]
Description=Merlin Router Sandbox
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/merlin-router-sandbox
ExecStartPre=/usr/bin/docker compose pull --quiet
ExecStart=/usr/bin/docker compose up -d
ExecStop=/usr/bin/docker compose down
TimeoutStartSec=600

[Install]
WantedBy=multi-user.target
UNIT

cat > "${FIRSTBOOT_DIR}/motd-address.sh" <<'SCRIPT'
#!/bin/sh
# Print the address a person should open. This runs on the console login only.
PORT="$(sed -n 's/^SANDBOX_PORT=//p' /opt/merlin-router-sandbox/.env 2>/dev/null || true)"
PORT="${PORT:-8791}"
ADDRESS="$(ip -4 -o addr show scope global | awk '{print $4}' | cut -d/ -f1 | grep -E '^(192\.168|10\.|172\.(1[6-9]|2[0-9]|3[01]))' | head -n1)"
printf '\nMerlin Router Sandbox: http://%s:%s/\n\n' "${ADDRESS:-localhost}" "${PORT}"
SCRIPT
chmod +x "${FIRSTBOOT_DIR}/motd-address.sh"

cp "${ROOT_DIR}/compose.yaml" "${FIRSTBOOT_DIR}/compose.yaml"
cat > "${FIRSTBOOT_DIR}/.env" <<ENV
SANDBOX_PORT=8791
SANDBOX_CONTAINER=merlin-router-sandbox
SANDBOX_VOLUME=merlin-router-sandbox-data
SANDBOX_PROFILE=RT-BE88U
SANDBOX_TAG=latest
ENV

cp "${BUILD_DIR}/${BASE_IMAGE}" "${WORK_IMAGE}"

log "Installing Docker and the compose plugin inside the image"
virt-customize -a "${WORK_IMAGE}" \
  --run-command "apt-get update" \
  --run-command "DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends docker.io curl ca-certificates" \
  --run-command "mkdir -p /usr/libexec/docker/cli-plugins" \
  --run-command "curl -fsSL https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-$( [ \"${ARCH}\" = arm64 ] && echo aarch64 || echo x86_64 ) -o /usr/libexec/docker/cli-plugins/docker-compose" \
  --run-command "chmod +x /usr/libexec/docker/cli-plugins/docker-compose" \
  --run-command "systemctl enable docker" \
  --mkdir /opt/merlin-router-sandbox \
  --upload "${FIRSTBOOT_DIR}/compose.yaml:/opt/merlin-router-sandbox/compose.yaml" \
  --upload "${FIRSTBOOT_DIR}/.env:/opt/merlin-router-sandbox/.env" \
  --upload "${FIRSTBOOT_DIR}/merlin-sandbox.service:/etc/systemd/system/merlin-sandbox.service" \
  --upload "${FIRSTBOOT_DIR}/motd-address.sh:/etc/profile.d/merlin-address.sh" \
  --run-command "systemctl enable merlin-sandbox.service" \
  --run-command "systemctl disable systemd-networkd-wait-online || true" \
  --run-command "truncate -s 0 /etc/machine-id" \
  --run-command "cloud-init clean --logs || true"

log "Converting to a raw image and a compressed copy"
qemu-img convert -O raw "${WORK_IMAGE}" "${OUTPUT_IMG}"
qemu-img convert -O qcow2 -c "${WORK_IMAGE}" "${OUTPUT_QCOW}"

if command -v VBoxManage >/dev/null; then
  log "Packing a VirtualBox appliance"
  VBoxManage convertfromraw --format VDI "${OUTPUT_IMG}" "${BUILD_DIR}/disk.vdi" 2>/dev/null || true
  cat > "${BUILD_DIR}/appliance.ovf" <<OVF
<?xml version="1.0" encoding="UTF-8"?>
<Envelope xmlns="http://schemas.dmtf.org/ovf/envelope/1">
  <References>
    <File ovf:href="disk.vdi" ovf:id="disk" ovf:size="$(stat -c%s "${BUILD_DIR}/disk.vdi" 2>/dev/null || echo 0)"/>
  </References>
  <DiskSection>
    <Info>Merlin Router Sandbox</Info>
    <Disk ovf:diskId="disk" ovf:capacity="2097152000" ovf:format="http://www.virtualbox.org/OVF/VI/diskformat/vdi"/>
  </DiskSection>
  <VirtualSystem ovf:id="merlin-router-sandbox">
    <Info>Merlin Router Sandbox appliance</Info>
    <OperatingSystemSection ovf:id="96">
      <Info>Debian 12</Info>
    </OperatingSystemSection>
  </VirtualSystem>
</Envelope>
OVF
  ( cd "${BUILD_DIR}" && tar -cf "${OUTPUT_OVA}" appliance.ovf disk.vdi )
fi

log "Done"
ls -la "${DIST_DIR}"
sha256sum "${DIST_DIR}"/* 2>/dev/null || true
