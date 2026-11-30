# Roadmap

## What works today

- [x] Extract the firmware's defaults table, page inventory, menu and interface strings from Asuswrt-Merlin `3006.102.9`, with provenance hashes
- [x] Evaluate the table's preprocessor conditions for three model profiles
- [x] Build a real NVRAM store with the firmware's field sizes and shape validation
- [x] Derive WAN, LAN, DHCP, radios, guest networks, firewall, VPN, QoS, parental controls and system policy
- [x] Simulate a household of twelve devices, including leases that go stale when the LAN moves
- [x] Stage a patch, preview the diff and the diagnostics, then apply
- [x] Snapshots, restore, undo and factory reset
- [x] Eight documented failure scenarios in the break-it lab
- [x] Export as a plain `nvram` file, a shell script, or a sandbox archive; import the archive
- [x] Owner account with scrypt hashing, signed sessions and attempt limiting
- [x] Interface: live topology, device detail, every router area, settings, history, export
- [x] Search across settings, devices, pages and scenarios, with a bounded regex builder beside it
- [x] English, Traditional Chinese and a bilingual mode
- [x] Writing style levels, personal wording files, action sounds, a motion editor, density and accent
- [x] Keyboard shortcuts, notifications and a tab catalogue
- [x] Container definition, compose file and an interactive setup command

## Next

- [ ] Build and smoke-test the container image on a machine with a running Docker daemon, then record the LAN address
- [ ] Produce the appliance image for x86_64 and arm64, boot it, and record the health check
- [ ] Add the Minecraft server creator and manager surface
- [ ] Vendor dockview for split panes and saved layouts
- [ ] Extend the regex builder to RegexBuddy parity: comparison, conversion, collections, file grep
- [ ] Add a bulk-action surface for devices
- [ ] Add preference export and import
- [ ] Verify the 360 px layout on every view and record it

## Deliberately out of scope

- ~~Running the actual firmware in a container~~ — the firmware is for Broadcom hardware and cannot run here; the settings model is the part that matters
- ~~Producing a Merlin settings backup file~~ — the format is encrypted and reproducing it would be a guess
- ~~Touching a real router~~ — this product is a sandbox, and the export exists so a person can apply a reviewed change themselves

## Known gaps

- The container image has not been built here: Docker Desktop was not running on this machine.
- The appliance image is defined and wired to a workflow but no image exists yet.
- The documentation site is generated but not yet deployed to GitHub Pages.
- The GitHub wiki has not been created; prepared pages sit in `docs/wiki/pending/`.
- The Squirrel.Windows installer was not produced.
