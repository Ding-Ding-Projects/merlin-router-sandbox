# Appliance image

The container-hosted form needs a computer with Docker on it. The appliance is the other delivery:
one image that boots straight into Docker and starts the sandbox, so a spare machine or a virtual
machine becomes a router sandbox with no setup.

## What it builds

`build-appliance.sh` starts from the official Debian 12 generic cloud image, verifies it against the
published SHA-512, then:

1. installs `docker.io` and the Compose v2 plugin
2. drops the tracked `compose.yaml`, an `.env` and `merlin-sandbox.service`
3. enables the unit so the container starts on boot
4. prints the address on the console login
5. converts the result to a raw image and a compressed qcow2
6. packs an OVA when `VBoxManage` is present

## Build

On a Linux host with `libguestfs-tools` and `qemu-utils`:

```sh
sudo ARCH=amd64 ./appliance/build-appliance.sh
```

Outputs land in `appliance/dist/`:

- `merlin-router-sandbox-amd64.img` for a USB stick or a hypervisor
- `merlin-router-sandbox-amd64.qcow2` for QEMU or Proxmox
- `merlin-router-sandbox-amd64.ova` when VirtualBox tools are available

## State

The build definition exists and is wired to `.github/workflows/appliance.yml`. **No image has been
produced or booted yet.** The first successful workflow run is the evidence; until then this is a
reviewable recipe, not a delivered artifact.

## Raspberry Pi

The arm64 image needs a Raspberry Pi bootloader and a real board to boot-test. That is not part of
this build yet, and it is listed as unfinished in `FEATURES.md`.

## First boot

The image boots to a console. Log in with the cloud-init default and it prints:

```
Merlin Router Sandbox: http://192.168.1.42:8791/
```

That address is how the sandbox is reachable on the local network. It keeps its own sign-in; the
first account to register becomes the owner.
