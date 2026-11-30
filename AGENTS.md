# Working notes for agents

## What this project is

A sandbox that reproduces an Asuswrt-Merlin router's settings model. Read `README.md` first, then
`HANDOFF.md` for the current state and `FEATURES.md` for what is genuinely finished.

## Non-negotiables

- The sandbox must never touch a real router. No SSH client, no router HTTP calls, no network
  egress from the engine. If a request needs one, it is out of scope for this product.
- Every default comes from the extracted pack, and every derived value says that it is derived.
  Never invent a firmware default to make a screen look complete.
- A change is staged before it is applied, and the preview must show the diagnostics it would
  produce. Removing the preview to make a flow faster is a regression.
- Exported shell scripts overwrite a real router's settings. Keep the header warning and keep the
  keys that the firmware writes for itself out of that export.
- Prose bound for this repository is ordinary professional English. No em dashes.
- The design animates with transforms and short transitions. Do not animate opacity on a large
  surface: a background tab can pause it and leave a capture looking washed out.

## Where things live

- `server/engine/nvram.mjs` holds the defaults evaluation. Change a profile here, not in a view.
- `server/engine/derive.mjs` is the single place that turns settings into interfaces. A view must
  not re-derive anything.
- `server/engine/world.mjs` owns the simulated household and the reachability rules.
- `server/engine/sandbox.mjs` owns state transitions and every export format.
- `public/js/views/*.js` are one file per router area, and they only compose controls and call
  `editor.set`.

## Checks before a commit

```sh
node --test tests/
node --check <each changed .mjs>
```

The interface has no build step, so a syntax check per changed module plus a real browser pass is
the check.

## Agent conversation vocabulary

Agents working in this repository use the shared private conversation vocabulary defined in
the maintainer's canonical agent instructions for every reply, including chat prose, visible
reasoning, status lines, and task or session titles. Read those instructions and apply them
in full. They are deliberately not restated here, because this file is part of this
repository's public record.

That vocabulary never appears in anything published. Keep it out of commit messages, branch
names, code, code comments, test names, documentation, this file, issues, pull requests,
discussions, release notes, published sites, logs, and every other file in this repository.
Published writing uses ordinary professional English, and exact technical identifiers always
keep their literal spelling. The single documented public-safe exception is named in those
canonical instructions; do not infer any other.

Scan any text bound for a public surface against that vocabulary before publishing it. A
reviewer cannot tell a correct release note from a leaking one by reading it, so the scan is
a step, not a habit.
