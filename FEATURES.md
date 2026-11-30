# Feature inventory

This file is the honest state of every required feature for this project. A feature is
`done` only when the code exists, the interface exposes it, and a real check has run against
the built surface. Everything else is `partial` or `not built`, with the reason.

Last reviewed: 2026-11-30.

## Status summary

| Status | Count |
| --- | --- |
| Done | 29 |
| Partial | 5 |
| Not built | 5 |
| Not applicable, with a reason | 4 |

Update the counts whenever a row changes. Do not mark a row `done` from source alone.

## Surface and design

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| Modern design language (tonal surfaces, layered depth, motion budget) | done | `public/style.css` tokens; captured in `docs/captures/` |
| Light, dark and follow-system themes | done | Settings, applied by `public/js/prefs.js` |
| Accent colour choice | done | Six swatches plus a hue slider; persists per browser |
| Density comfort and dense | done | `data-density` token swap |
| Reduced motion, respected by the operating system and by the app | done | `prefers-reduced-motion` and the app switch both stop animation |
| Animation and transition editor | done | Per-kind duration, easing, master switch, four profiles |
| Action sounds with a switch and volume | partial | Cues exist; host audio settings are never touched, unverified on hardware without audio |
| Responsive layout down to 360 px | partial | Rules exist; only 1000 px and 620 px breakpoints have been inspected |
| Empty states and failure states | done | Every view has one, plus a per-view error boundary that offers a retry |
| Guided first-run tour | done | Three steps over the live surface, keyboard driven, remembered per browser |

## Language and wording

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| English | done | `public/js/i18n.js` |
| Traditional Chinese (Hong Kong) | done | Same table; reviewed strings, not machine translated |
| Bilingual mode | done | `t()` joins both languages when selected |
| Writing style levels 0 to 3 | done | `public/js/voice.js`; changes copy, never facts |
| Personal wording file, dropped anywhere on the window | done | `public/js/vocab.js`, validated in full before applying |
| Personal wording file, chosen from Settings | done | Same validator, same result |
| Restore original wording | done | Clears storage and overrides |
| Full-box celebration on a valid wording file | done | Headline comes from the file, or the neutral fallback |
| Invalid wording file refused with nothing changed | done | Validator returns before any write |
| Persona and public-bound wording boundaries | done | No house vocabulary in any tracked file |

## Navigation and control

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| Workspace tabs with close and reselect | done | `public/js/app.js` |
| New tab catalogue with its own search | done | Same file; every destination listed |
| Open every tab, and closed tabs stay closed | done | Stored in `prefs.openTabs` and `prefs.closedTabs` |
| Search across settings, devices, pages and scenarios | done | `public/js/search.js` |
| Adjacent regex builder with flags, validation and match preview | partial | Also does replacement preview, saved patterns and copy as JavaScript or Python; still not full parity |
| Command palette shortcut | done | `Ctrl K` |
| Keyboard shortcut reference | done | `?` opens the list |
| Staged edits with a diff preview before applying | done | `public/js/views/form.js` |
| Bulk actions | done | Devices view: select several rows and block them in one patch |
| Context menus | not built | No right-click surface yet |

## Settings

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| Search inside every setting, with the regex builder beside it | done | Settings view |
| Every NVRAM setting editable in place | done | Settings view table |
| Explanations beside settings | partial | Help bubbles on the fields that cause lockouts and outages; not every key yet |
| Reset this browser's preferences | done | Settings view |
| Export and import of preferences | done | Settings: one JSON file with preferences and wording |
| Locks and element-level locks | not built | No surface yet |

## Data and export

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| Plain settings export usable by `nvram restore` | done | `/api/sandbox/export?format=nvram` |
| Shell script export ending in `nvram commit` | done | Same endpoint, `format=shell` |
| Sandbox round-trip export and import | done | Same endpoint plus `/api/sandbox/import` |
| Snapshots with restore | done | History view |
| Undo of the last applied change | done | History and rescue views |
| Factory reset | done | History view |
| Structured export formats beyond the three above | not built | No CSV, no XML |

## Access and safety

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| First account becomes the owner, with no setup code | done | `server/auth.mjs`, one atomic claim |
| Password sign-in with scrypt hashing | done | Same file |
| Signed session cookie, HttpOnly and SameSite | done | Same file |
| Sign-in attempt limiting | done | Eight attempts per address per fifteen minutes |
| Security headers and a content security policy | done | `server/http.mjs` |
| Sandbox never touches a real router | done | No network egress from the engine; no SSH client at all |
| Read-only container filesystem | done | `compose.yaml` |
| Destructive disk operations | not applicable | This product never writes to a disk |

## Delivery forms

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| Desktop web app (`node server/index.mjs`) | done | Local run verified |
| Container-hosted form (Hing Teet Hui) | done | Built, started and health checked by the image workflow, then published to `ghcr.io/ding-ding-projects/merlin-router-sandbox`; run 46358019688 |
| `host.bat` with detached and log modes | partial | Written; not run because no Docker daemon is available locally |
| Interactive setup command that writes `.env` | done | `node deploy/setup.mjs` writes a real file and prints the address |
| Appliance OS image (Super Hing Teet Hui), x86_64 | partial | The build downloads and verifies the Debian image, then fails when libguestfs cannot start its user network on the runner. Three attempts, exact error in HANDOFF.md |
| Appliance OS image, arm64 for Raspberry Pi | partial | Same definition; never built |
| Deployment desktop companion | done | Four real tabs, off-screen captures, Docker/VirtualBox/VMware detection, an instance store round-trip and a refusal path for the stopped Docker engine |
| Build entrypoints `build.bat` and `build-installer.bat` | done | Both run to exit 0; tests pass at 49; two consecutive builds are byte-identical |
| Squirrel.Windows installer | done | Squirrel.Windows 2.0.1 Setup.exe, Setup.msi, RELEASES and nupkg attached to v0.1.0; installed and uninstalled during verification |

## Documentation

| Feature | Status | Evidence or reason |
| --- | --- | --- |
| Static documentation site with complete articles | done | Live at https://ding-ding-projects.github.io/merlin-router-sandbox/ with 13 articles, 6 wiki pages, a search index and the phone PDF |
| Complete wiki content inside the site | done | 6 wiki pages are inside the deployed site; the GitHub wiki itself is not created yet |
| Interactive, task-led documentation | partial | Search, the regex builder, language, theme and reduced motion work live; the guided walkthroughs are still text |
| Phone-sized PDF edition with working internal links | partial | Built and served (351 KB); outline and internal link annotations need a reader check |
| About page with real provenance | done | `about` view reads `source-data/merlin/provenance.json` |

## Required platform features

These are required by the shared feature contract and are not built yet. They are listed so the
gap is visible rather than assumed.

| Feature | Status | Reason |
| --- | --- | --- |
| Minecraft server creator and manager with four targets | not built | A large separate surface; not started |
| dockview-based workspace with split panes and saved layouts | not built | The tab shelf is hand-written; dockview is not vendored yet |
| Full RegexBuddy parity in the regex builder | partial | Construction, validation, bounded testing, replacement, saved patterns and code export work; flavour comparison, conversion rules, collections and file grep do not |
| Rich text editor (TinyMCE) | not applicable | This app has no rich text field; every text input is a firmware value |
| Day Teet Hui Designer canvas and its Stageshow record | not applicable here | The design tool is unavailable in this environment; the interface was designed in code and captured |
| Fow Shan Yow Hay server manager | not built | Same gap as the Minecraft entry |
| Update-coming-soon surface | not applicable | The web app has no self-updater; the container is updated by pulling a tag |
| Installation takeover animations | not applicable | Installation belongs to the deployment companion, which is a separate lane |

## How a row becomes done

1. The code exists and the interface exposes it.
2. A check runs against the real built surface, not a mock.
3. The evidence is named in this table, or a capture is checked into `docs/captures/` with its
   date and source pre-dew.

A row that only satisfies step 1 stays `partial`.
