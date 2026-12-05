import { createContext, ReactNode, useContext } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';

import { currentScheme, setScheme, type Scheme } from '@/components/tokens';

/**
 * Light and dark mode (dark mode wireframes L1 to L3).
 *
 * The app follows the phone: React Native's `useColorScheme()` reports the system scheme, or the
 * Android-only override set with `Appearance.setColorScheme` from the Appearance screen. The provider
 * rewrites the live tokens (`theme`, `tints`, `elevation`) before its children render, so any code
 * that reads `theme.ink` during render gets the current colour.
 *
 * Components subscribe with `useScheme()`, which re-renders them when the scheme changes, and their
 * styles come from `createStyles`, which keeps one StyleSheet per scheme.
 */
const SchemeContext = createContext<Scheme>('light');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  setScheme(scheme);
  return <SchemeContext.Provider value={scheme}>{children}</SchemeContext.Provider>;
}

/** The current scheme. Calling it also re-renders the component when the scheme changes. */
export function useScheme(): Scheme {
  return useContext(SchemeContext);
}

type Styles = Parameters<typeof StyleSheet.create>[0];

/**
 * A StyleSheet that follows the scheme. The factory runs once per scheme, the first time a style is
 * read in it, and reads the live tokens, so `styles.title` always has the current colours.
 */
export function createStyles<S extends Styles>(factory: () => S & Styles): Readonly<S> {
  const cache: Partial<Record<Scheme, Readonly<S>>> = {};
  return new Proxy({} as Readonly<S>, {
    get(_target, key) {
      const scheme = currentScheme();
      const sheet = (cache[scheme] ??= StyleSheet.create(factory()));
      return sheet[key as keyof S];
    },
  });
}
