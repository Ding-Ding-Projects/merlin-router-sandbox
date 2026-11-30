# Wiki publication pending

The GitHub wiki for `merlin-router-sandbox` has not been created yet. No wiki page has been
published, and nothing in this folder should be read as published.

## Why

A GitHub wiki does not exist until its first page is created through the web interface or the wiki
repository is initialised. That step needs repository owner access, and it has not happened for this
repository. The prepared pages are kept here so the content is not lost and so the generated
documentation site can include it.

## Intended inventory

Every page below is written, reviewed and included in the generated site at `site/wiki/<slug>.html`
and in the PDF edition. The wiki publication itself is the only missing step.

| Order | Title | Source file | Intended wiki page |
| --- | --- | --- | --- |
| 1 | Getting started | `getting-started.md` | `Getting-started` |
| 2 | NVRAM reference basics | `nvram-reference-basics.md` | `NVRAM-reference-basics` |
| 3 | Diagnostics reference | `diagnostics-reference.md` | `Diagnostics-reference` |
| 4 | Export formats | `export-formats.md` | `Export-formats` |
| 5 | Troubleshooting | `troubleshooting.md` | `Troubleshooting` |
| 6 | Architecture and provenance | `architecture-and-provenance.md` | `Architecture-and-provenance` |

The wiki index should list the six pages in that order and link to the generated site once it has a
public address.

## What to do when the wiki is created

1. Create the first page through the repository's wiki interface, using the content of this index
   plus a short introduction.
2. Publish the six pages in the order above, keeping the file names as the page titles.
3. Rewrite the relative links: wiki pages use page names, not `.md` paths, so
   `[Getting started](getting-started.md)` becomes `[Getting started](Getting-started)`.
4. Links from the wiki to the task guides should point at the generated site once it is hosted,
   because the guides are not planned as wiki pages.
5. Read back every published page and confirm the links resolve.

## Boundaries

- No page in this folder contains credentials, private paths or user data.
- Nothing here is a screenshot or a substitute for one. Captures of the running sandbox are to be
  captured.
- If the wiki is never created, the documentation site and PDF remain complete. The wiki is a second
  delivery surface, not the only one.
