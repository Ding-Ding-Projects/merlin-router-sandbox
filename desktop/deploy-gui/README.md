# Deploy companion

A WinForms window with four tabs: host the sandbox on this computer, import the appliance
image into a hypervisor, write an image to a removable disk, and manage the instances this
tool created. It is compiled by `build.bat` with the C# compiler that ships with Windows.

## Host on this computer

Runs, from the repository root:

```
docker compose -f compose.yaml up -d
```

Then polls `http://127.0.0.1:8791/health` for up to three minutes, finds the local network
address with the Windows network interfaces (virtual adapters are ranked below Ethernet and
Wi-Fi), and shows `http://<address>:8791/` as a clickable link.

The exact Docker output is streamed into the output pane. If the daemon is not running, the
pull fails, or the port is taken, the failure text is shown and nothing is recorded as
healthy. When the containers are created but the health check never answers, the instance is
still recorded so it can be stopped or removed from the Instances tab.

The compose project name is read from `compose.yaml` (or derived from the folder name) and
recorded. Later start, stop, and remove commands pass `-p <that project>` so they act on the
recorded project only.

## Appliance image

Uses `appliance/dist/merlin-router-sandbox.ova`.

- VirtualBox: `VBoxManage import <ova>`, finds the new VM by diffing `VBoxManage list vms`,
  then `VBoxManage startvm <name> --type headless`, then waits for the health endpoint.
- VMware: `ovftool --acceptAllEulas --name="Merlin Router Sandbox" <ova> <vmx>` into
  `%APPDATA%\MerlinRouterSandbox\vms\vmware`, then `vmrun -T ws start <vmx> nogui`.

Each button is disabled with the reason shown when the hypervisor tool or the OVA is
missing. An import that reports success but produces no new VM is reported as a failure.

## Flash a disk

This is the destructive tab, so the rules are strict:

- Only removable disks are listed. A disk is treated as removable when Windows reports a USB
  bus, removable or external media, and it is never the disk that holds the running operating
  system. System disks are filtered out before the list is built.
- Nothing is preselected. Selecting a row in the list does not choose it. The person types
  the disk number and types `ERASE` exactly. A second confirmation dialog names the disk,
  its model, and its size.
- The image must exist and must fit on the disk. Images are
  `appliance/dist/merlin-router-sandbox-x86_64.img` and
  `appliance/dist/merlin-router-sandbox-arm64.img`.
- Writing a physical disk needs administrator rights. When the tool is not elevated it starts
  itself again with the standard Windows elevation prompt and waits for the result. If the
  prompt is declined, the exact message says nothing was written.
- The write locks and dismounts the volumes on the target disk, writes the image with
  write-through, flushes, then reopens the disk and compares every byte against the source
  image. Both SHA-256 values are printed. Success is reported only when every byte matches.
  Any read-back mismatch is a failure with the first differing offset.

Windows may offer to format the new media after an image with an unrecognized filesystem is
written. Dismiss that prompt. The image is already verified.

## Instances

The inventory lives at `%APPDATA%\MerlinRouterSandbox\instances.json` and holds only
instances this tool created. Each row shows name, target, version, health, URL, and creation
time. Actions:

- Start: compose up for a Docker instance, `startvm` for VirtualBox, `vmrun start` for VMware,
  then a health check.
- Stop: compose stop, `controlvm poweroff`, or `vmrun stop ... hard`.
- Open: opens the recorded URL in the default browser.
- Copy link: copies the recorded URL.
- Remove: shows exactly what will be deleted before doing it. Docker removes the compose
  containers and network and keeps named volumes. VirtualBox unregisters the VM with
  `--delete`, which removes its virtual disks. VMware stops the VM and deletes its folder.

Containers and virtual machines that this tool did not create are never listed, adopted,
started, stopped, or removed.

## Headless checks

```
MerlinRouterSandboxDeploy.exe --selftest
MerlinRouterSandboxDeploy.exe --host-selftest [--keep]
MerlinRouterSandboxDeploy.exe --probe <capture.png> [receipt.txt]
MerlinRouterSandboxDeploy.exe --flash <disk> <image> <result> <progress>
```

`--selftest` prints the detected Docker, VirtualBox, VMware, removable disks, LAN address,
and performs an instance store round-trip in a temporary file. It changes nothing.

`--host-selftest` runs the same Docker and health helpers the Host button uses, then removes
the containers it started unless `--keep` is passed.

`--flash` is the elevated worker the window starts. It is not meant to be run by hand.

## Limits

- The Docker engine was not running on the development machine, so hosting was verified
  through its real failure path only (the exact daemon error is reported, nothing is
  recorded). A successful host run still needs a machine with Docker running.
- No removable disk was attached during development. The disk list, filtering, and the
  elevation decision were exercised, but a real write and read-back has not been run here.
  The write path is implemented and refuses to run without the typed confirmation.
- The appliance images are produced by the appliance build. When
  `appliance/dist/merlin-router-sandbox.ova` is absent, both import buttons are disabled and
  the reason is shown.
