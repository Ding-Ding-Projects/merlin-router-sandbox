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

- [x] Build, start and health check the container image in the image workflow, and publish it to the registry
- [ ] Produce the appliance image for x86_64 and arm64, boot it, and record the health check (blocked: libguestfs user networking, see HANDOFF.md)
- [ ] Add the Minecraft server creator and manager surface
- [ ] Vendor dockview for split panes and saved layouts
- [ ] Extend the regex builder to RegexBuddy parity: comparison, conversion, collections, file grep
- [x] Add a bulk-action surface for devices
- [x] Add preference export and import
- [ ] Verify the 360 px layout on every view and record it
- [ ] Record a LAN address from a real host running the published image

## Deliberately out of scope

- ~~Running the actual firmware in a container~~ — the firmware is for Broadcom hardware and cannot run here; the settings model is the part that matters
- ~~Producing a Merlin settings backup file~~ — the format is encrypted and reproducing it would be a guess
- ~~Touching a real router~~ — this product is a sandbox, and the export exists so a person can apply a reviewed change themselves

## Known gaps

- The container image is built and health checked in the workflow, but no LAN address has been recorded from a host running it.
- The appliance image is defined and wired to a workflow, but libguestfs cannot start its user network on the runner, so no image exists yet.
- The GitHub wiki has not been created; its pages live inside the deployed site and are staged in `docs/wiki/pending/`.
- The Squirrel.Windows installer was not produced.
