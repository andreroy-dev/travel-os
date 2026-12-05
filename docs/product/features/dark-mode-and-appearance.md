# Dark mode and appearance
> The whole app in light or dark, following the phone, with a Light, Dark or System choice on Android.

## What it does (for users)
- The app switches between light and dark with the phone's setting, live, without a restart.
- Dark follows the dark mode wireframes (L1 to L3): a near-black green background, slightly lighter cards, softened teal and coral, hero cards in a deep green, a dark tab bar and sheets.
- **Android:** Settings has an Appearance row that opens a screen with System default, Light and Dark. The choice is saved to the account and remembered on the phone, so it applies from the first frame next time.
- **iPhone:** no in-app choice. The app follows Settings › Display & Brightness, as Apple recommends.
- Light mode looks exactly as it did before dark mode.
- The photo viewer and document viewer stay dark in both modes.

## How it works
- `components/tokens.ts` has matching `light` and `dark` palettes and tint sets. `setScheme()` rewrites the live `theme`, `tints` and `elevation` objects.
- `components/theme.tsx`: `ThemeProvider` (root layout) reads React Native's `useColorScheme()`; `useScheme()` re-renders a component on change; `createStyles()` keeps one StyleSheet per scheme.
- `lib/appearance.ts`: `applyAppearance()` calls `Appearance.setColorScheme` on Android only and caches the choice under `travelos.appearance`.
- `app.json`: `userInterfaceStyle` is `automatic` and the `expo-system-ui` plugin sets the root background.
- Web: `+html.tsx` sets a dark page background under `prefers-color-scheme: dark`.
- Rules for code: no token reads at module level; `useScheme()` in components that read tokens; copy colours into constants before Reanimated worklets.

Known gaps: only some screens had wireframes, the rest were mapped to the same colour roles; not yet checked on a phone; `app.json` changes need an Expo Go restart or a new build, and system bar colours may not follow in Expo Go; the dark and tinted iOS app icons are not made.

## Screens and components
Every screen and component (styles moved to `createStyles`). New: `components/theme.tsx`, `app/appearance.tsx`, `lib/appearance.ts`.

## API
`PUT /preferences` with `appearance` (`auto`, `light` or `dark`), already present.

## Data
`user_preferences.appearance` (existing column).

## Settings
`app.json` `userInterfaceStyle: automatic`, `expo-system-ui` plugin. Device key `travelos.appearance`.

## Tests
No automated tests. Checked with `tsc` and `expo lint`, and on web in the dark colour scheme (sign-in screen).

## History
- 2026-12-06: built from the dark mode wireframes (uncommitted).

## Related
[Settings and calendar export](settings-and-calendar-export.md), [Mobile app](../mobile-app.md), [Architecture](../architecture.md).

Last reviewed: 2026-12-06, uncommitted (on top of 326b551)
