# Documentation

Everything a reader needs, in source form. Two zero-dependency scripts turn it into a site and a PDF.

## Structure

```
docs/
  README.md                 this file
  articles/                 task-led English guides
    *.zh-HK.md              Traditional Chinese (Hong Kong) translations of three guides
  captures/README.md        capture plan and its honest pending state
  wiki/                     reference pages
    README.md               wiki index (not built as a page)
    pending/README.md       publication status while the GitHub wiki does not exist
site-src/
  home.html                 the home page body, authored as HTML
  app.js                    search, regex builder, language, theme and motion
  style.css                 the only stylesheet
  features.json             feature catalogue with done / unfinished status
  i18n.json                 English and Traditional Chinese (Hong Kong) interface strings
  favicon.svg               local icon, no remote assets
scripts/
  build-site.mjs            generates site/
  build-pdf.mjs             generates site/merlin-router-sandbox-docs.pdf
site/                       generated output, ignored by git
```

## Commands

From the repository root, with Node.js 22 or newer:

```sh
node scripts/build-site.mjs
node scripts/build-pdf.mjs
```

`build-pdf.mjs` expects `site/` to exist; run `build-site.mjs` first. Neither script installs
anything, fetches anything, or writes outside `site/`.

## Article front matter

Every Markdown file starts with a small block:

```yaml
---
title: Change your Wi-Fi password without losing your devices
summary: One sentence for the index and the search result.
group: everyday
category: Wireless
order: 1
updated: 2026-11-30
lang: en
translation: change-wifi-password.zh-HK.md
---
```

- `group` is one of `everyday`, `network`, `safety`, `reference`. The generator owns the group
  titles and introductions.
- `order` sorts articles inside a group.
- `lang` is `en` or `zh-HK`.
- `translation` points from an English article to its Chinese file; `translationOf` points back.
- `updated` is the content date, and it is the only date the generator uses. There is no build
  timestamp, so output is reproducible.

Wiki pages use the same block without `group` or `translation`.

## Markdown support

The renderer is deliberately small: headings, paragraphs, unordered and ordered lists, fenced code,
tables, blockquotes, horizontal rules, inline code, bold, italic and links. Raw HTML in Markdown is
escaped, not executed. All text is HTML-escaped, including code spans and attribute values.

## Page inventory in the built site

| Output | Source |
| --- | --- |
| `site/index.html` | `site-src/home.html` |
| `site/guides.html` and `site/guides/<group>.html` | article front matter, grouped |
| `site/articles/<slug>.html` | each article and translation |
| `site/wiki.html` | wiki front matter |
| `site/wiki/<slug>.html` | each wiki page |
| `site/features.html` | `site-src/features.json` |
| `site/search.json`, `site/search-index.js` | every page's title and plain text |
| `site/sitemap.xml` | every page above |

## Honesty rules for this folder

- Only state behaviour that the code proves. Cite the module or the key.
- Put anything unbuilt in `features.json` as `unfinished`, with the reason.
- No screenshots. Captures of the running application are to be captured.
- Public-bound prose: ordinary professional English, no em dashes, no private vocabulary.
