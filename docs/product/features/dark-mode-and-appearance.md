# Dark mode and appearance
> The whole app in light or dark, following the phone, with a System, Light or Dark choice in Settings on iPhone and Android.

## What it does (for users)
- The app switches between light and dark with the phone's setting, live, without a restart.
- Dark follows the dark mode wireframes (L1 to L3): a near-black green background, slightly lighter cards, softened teal and coral, hero cards in a deep green, a dark tab bar and sheets.
- **Settings › Appearance** (Profile › More settings): a System / Light / Dark switch that changes the look at once, on iPhone and Android. System follows the phone. The choice is saved to the account and remembered on the phone, so it applies from the first frame next time. If the save fails the previous look comes back.
- **Preview and options** under the switch opens the full Appearance screen (wireframe L3) with preview tiles and the same three choices.
- **Web build:** always follows the browser; the override does nothing there.
- Light mode looks exactly as it did before dark mode.
- The photo viewer and document viewer stay dark in both modes.
- Screen headers and their Back buttons follow the chosen mode.

## How it works
- `components/tokens.ts` has matching `light` and `dark` palettes and tint sets. `setScheme()` rewrites the live `theme`, `tints` and `elevation` objects.
- `components/theme.tsx`: `ThemeProvider` (root layout) reads React Native's `useColorScheme()`; `useScheme()` re-renders a component on change; `createStyles()` keeps one StyleSheet per scheme.
- `lib/appearance.ts`: `applyAppearance()` calls `Appearance.setColorScheme` on every native platform (`unspecified` for System) and caches the choice under `travelos.appearance`.
- `app.json`: `userInterfaceStyle` is `automatic` and the `expo-system-ui` plugin sets the root background.
- Web: `+html.tsx` sets a dark page background under `prefers-color-scheme: dark`.
- Rules for code: no token reads at module level; `useScheme()` in components that read tokens; copy colours into constants before Reanimated worklets.

Known gaps: only some screens had wireframes, the rest were mapped to the same colour roles; not yet checked on a phone; `app.json` changes need an Expo Go restart or a new build, and system bar colours may not follow in Expo Go; the dark and tinted iOS app icons are not made.

## Screens and components
Every screen and component (styles moved to `createStyles`). New: `components/theme.tsx`, `app/appearance.tsx`, `lib/appearance.ts`. The root layout (`app/_layout.tsx`) passes a matching navigation theme. The viewers use the `viewer`, `viewerText` and `viewerMeta` tokens.

## API
`PUT /preferences` with `appearance` (`auto`, `light` or `dark`), already present.

## Data
`user_preferences.appearance` (existing column).

## Settings
`app.json` `userInterfaceStyle: automatic`, `expo-system-ui` plugin. Device key `travelos.appearance`.

## Tests
No automated tests. Checked with `tsc` and `expo lint`, and on web in the dark colour scheme (sign-in screen).

## History
- (uncommitted) 2026-12-16 Native headers follow dark mode; remaining hard-coded viewer colours moved to tokens.
- 2026-12-06: built from the dark mode wireframes (d5677a4).

## Related
[Settings and calendar export](settings-and-calendar-export.md), [Mobile app](../mobile-app.md), [Architecture](../architecture.md).

Last reviewed: 2026-12-16 against commit 77b82d4 (plus uncommitted changes).
