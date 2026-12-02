# Profile screen: layout

Decided 2 December 2026. The profile tab had grown into one long list. It is now a header
card plus a few short groups, ordered from "who I am" to "my data".

```
┌──────────────────────────────────────────┐
│ (MF)  Maya Fernandes               Edit  │  header card
│       @maya.fernandes                    │  "Pick a username" in orange if none
│       email                              │
└──────────────────────────────────────────┘
  Edit opens the account editor in place:
  Name · Username (suggested from the name,
  "@x is free" / "taken" as you type) · Cancel / Save

TRAVEL PROFILE
  Language                              >
  Follow my phone's time zone        [on]
  Budget       chips
  Interests    chips + "Add your own"
  Food and dietary needs   chips
  Stays, accessibility     chips
  Countries, pace and climate           >   (opens onboarding questions)

SETTINGS
  Home currency                    🇮🇳 INR >
  Time zone                        Kolkata >
  Reminders                             On

CONNECTIONS
  Gmail accounts / Connect Gmail
  Forwarding address
  Import a PDF or pasted confirmation   >

TOOLS
  Emergency wallet    Documents, contacts >
  Packing and clocks                    >

YOUR DATA
  Export my data
  Sign out
  Delete account                 (red, confirms first)
```

## Usernames

- 3 to 30 characters: start with a letter, then letters, numbers, dots or underscores;
  no doubled dot and no dot at the end. Stored lowercase and unique.
- Reserved words (admin, support, travelos, …) are refused.
- `GET /users/username-check?username=` answers free / taken / invalid plus a suggestion;
  `PATCH /users/me` returns 422 for an invalid name and 409 for a taken one.
- Trip members show `@username` under their name, so people can tell two "Sam"s apart.
