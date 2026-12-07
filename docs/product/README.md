# Travel OS product documentation

What the app does and how it is built, kept in step with the code.

- [Architecture](architecture.md), [Data model](data-model.md), [API reference](api-reference.md), [Mobile app](mobile-app.md), [Configuration and operations](configuration-and-operations.md)
- [Feature pages](features/README.md): one page per feature, usable as source for content
- [Edit log](EDIT_LOG.md): every change, newest first
- [Launch plan](launch-plan.md): user journey, AI, gaps against PRD v4, launch phases, AI test plan and the owner's to-do list
- [Roadmap to launch](roadmap-to-launch.md): the step-by-step build order (forwarding setup in onboarding, provider picker, Gmail beta allowlist), every API, the test matrix and the launch checklist

## Keeping the docs current
Every change updates the affected feature and reference pages, adds a row at the top of the edit log, moves its "Logged through commit" line and refreshes `Last reviewed`. The rule is in the repo's `CLAUDE.md`; run `/travel-os-docs` to catch up on commits not yet logged.

## Confluence
Fully mirrored on 2026-12-07 at commit bfbcf2b: personal site andreadityaroy.atlassian.net (cloudId f0752765-cfdc-49ce-b8f6-eac5bd0ae2cc), space MFS ("My first space"), parent page "Travel OS" (id 655361). Every reference and planning page is a child of it as "Travel OS: <page title>"; "Travel OS: Features" (720897) holds the index and one child page per feature; "Travel OS: Edit Log" (720919) mirrors EDIT_LOG.md. The repo is the source of truth: mirror changed pages after each change. Use the Atlassian (Personal) connector. Do not use the Simplelyft space.

Never write secrets, key values, tokens or personal data here. Name settings only.
