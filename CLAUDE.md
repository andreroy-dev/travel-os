# Travel OS

Personal project (not a Simplelyft project). FastAPI API in `apps/api`, Expo app in `apps/mobile`. Mobile-specific rules are in `apps/mobile/CLAUDE.md`.

## Documentation rule (applies to every change)

The product documentation lives in `docs/product/` and must always match the code. Every piece of work updates it in the same change:

1. **Feature pages:** `docs/product/features/<slug>.md`, one per feature. Update every page whose behaviour, screens, endpoints, data, settings or tests changed. Create a new page (copy the template from an existing one) for a new feature and add it to `docs/product/features/README.md`.
2. **Reference pages:** update `api-reference.md` when endpoints change, `data-model.md` when models or migrations change, `mobile-app.md` when screens or components change, `configuration-and-operations.md` when settings, deploy steps or runbooks change, `architecture.md` for structural changes.
3. **Edit log:** add a row at the top of `docs/product/EDIT_LOG.md` (Commit, What changed, Docs updated) and move its "Logged through commit" line forward.
4. Set each touched page's `Last reviewed` line to today's date and commit hash.

Skip docs only for typos, formatting and refactors with no behaviour change. When unsure, update them. Run `/travel-os-docs` to catch up on any commits not yet in the edit log.

Never write secrets, key values, tokens or real personal data into the docs. Name settings only.

Confluence: personal site andreadityaroy.atlassian.net (cloudId f0752765-cfdc-49ce-b8f6-eac5bd0ae2cc), space MFS, parent page id 655361 (Features index 720897, Edit Log 720919), via the "Atlassian (Personal)" connector. Mirror changed pages there. Do not use the Simplelyft space.
