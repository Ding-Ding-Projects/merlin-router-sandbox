# Changelog

## 0.1.0, 2026-11-30

First build.

- Extracted the Asuswrt-Merlin defaults table, page inventory, menu labels and English strings
  from tag `3006.102.9` with recorded provenance.
- Added a preprocessor evaluator for the table's condition rows and three model profiles.
- Added the NVRAM store, field validation and the derived router model.
- Added the simulated household, lease staleness and reachability rules.
- Added staged edits with a preview of the diff, the diagnostics and the affected world.
- Added snapshots, restore, undo, factory reset and eight failure scenarios.
- Added plain, shell and archive exports, plus archive import.
- Added the owner account, session handling and security headers.
- Added the interface: live topology, devices, internet, network, wireless, firewall, VPN,
  bandwidth, parental controls, break-it lab, rescue, history, export, settings and source.
- Added search with a bounded regex builder, three languages, writing style levels, personal
  wording files, action sounds, a motion editor, density and accent choices.
- Added the container definition, compose file, interactive setup command and host launcher.
- Added the appliance image build definition and the release workflow for it.
- Added the documentation site with 13 articles, 6 wiki pages, a feature status page, a search
  index with a regex builder, and a 73 page phone PDF with a tappable contents and internal links.
- Added the Windows build entrypoints and two desktop companions: one that runs Build, Build and
  run, and Build installer with streamed output, one that hosts the container, imports an appliance
  and manages instances.
- Added a Squirrel.Windows package (2.0.1) plus a reproducible unsigned bundle, with the installer
  installed and uninstalled during verification.
- Added a three step first-run tour, bulk device actions, inline setting explanations, preference
  export and import, and replacement and saved patterns in the regex builder.
- Fixed the duplicate channel diagnostic, which keyed on a per-band label and could never fire.
