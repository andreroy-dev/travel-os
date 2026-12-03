---
name: travel-os-docs
description: Bring the Travel OS documentation (docs/product) and edit log up to date with the code and git history. Use when the user runs /travel-os-docs, asks to update or sync the docs or edit log, or after a batch of commits that were not documented.
---

# Travel OS docs sync

Docs live in `docs/product/`: `README.md` (index), `EDIT_LOG.md`, `architecture.md`, `data-model.md`, `api-reference.md`, `mobile-app.md`, `configuration-and-operations.md`, and `features/<slug>.md`.

## Steps

1. Read the `Logged through commit` line in `docs/product/EDIT_LOG.md`.
2. List what is new: `git log --reverse --pretty='%h %ad %s' --date=short <that-commit>..HEAD` and `git diff --stat <that-commit>..HEAD`. If the working tree has uncommitted changes, include them.
3. For each change, find the feature page(s) it touches (use `docs/product/features/README.md`; `graphify query` if `graphify-out/graph.json` exists). Read the changed code, then edit those pages: behaviour, screens, API table, data, settings, tests, and add the commit to the History list. Never guess: verify against the code.
4. Update reference pages that changed: endpoints (`api-reference.md`), models and migrations (`data-model.md`), screens (`mobile-app.md`), settings and runbooks (`configuration-and-operations.md`), structure (`architecture.md`).
5. New feature: create `features/<slug>.md` from the template of an existing page and add it to `features/README.md`.
6. Add one row per commit to the top of `EDIT_LOG.md` (Commit | What changed | Docs updated), under the right date heading, and update `Logged through commit`.
7. Set `Last reviewed` on every page you touched to today's date and the current `git rev-parse --short HEAD`.
8. Mirror changed pages to Confluence (personal site andreadityaroy.atlassian.net, cloudId f0752765-cfdc-49ce-b8f6-eac5bd0ae2cc, space MFS, parent page 655361; Features index 720897, Edit Log 720919) with the Atlassian (Personal) connector, and add the same log row to the Edit Log page.
9. Tell the user in one line which pages were updated.

## Rules

- No secrets, key values, tokens or personal data in docs. Name settings only.
- Plain, concrete language. State gaps instead of guessing.
- Do not use the Simplelyft Confluence space: Travel OS is a personal project.
