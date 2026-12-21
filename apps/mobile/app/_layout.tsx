import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { Stack, usePathname, useRouter, DarkTheme, DefaultTheme, ThemeProvider as NavigationTheme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlaceCardLab from '@/app/place-card-lab';
import ShareCardLab from '@/app/share-card-lab';
import SignInScreen from '@/app/sign-in';
import { AccountDetails } from '@/components/AccountDetails';
import { theme } from '@/components/ui';
import { ThemeProvider, useScheme } from '@/components/theme';
import { accountGaps } from '@/lib/accountDetails';
import { api } from '@/lib/api';
import { applyAppearance } from '@/lib/appearance';
import { useOnline } from '@/lib/online';
import { flushOutbox } from '@/lib/outbox';
import { registerForPush } from '@/lib/push';
import { setReportingToken } from '@/lib/report';
import { useSession, SessionProvider } from '@/lib/session';
import type { Preferences } from '@/lib/types';
import { pushTarget } from '@/lib/pushTarget';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useScheme();
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
    <ThemeProvider>
    <SessionProvider>
      <Shell />
    </SessionProvider>
    </ThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** The app's backdrop, status bar and root view colour, kept in step with light and dark mode. */
function Shell() {
  const scheme = useScheme();
  const navigation = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, primary: theme.moss, background: theme.paper, card: theme.paper, text: theme.ink, border: theme.line } };
  }, [scheme]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.paper).catch(() => undefined);
  }, [scheme]);

  return (
    <View
      style={{
        flex: 1,
        width: '100%',
        minHeight: Platform.OS === 'web' ? '100vh' : undefined,
        backgroundColor: theme.paper,
      }}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {/* Native header buttons and transitions take light or dark from the navigator's own theme. */}
      <NavigationTheme value={navigation}>
        <RootNavigator />
      </NavigationTheme>
    </View>
  );
}

function RootNavigator() {
  useScheme();
  const { ready, token, user } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const online = useOnline();
  // Until we know whether this person still needs onboarding, a cover hides the tabs so Home never flashes.
  const [checked, setChecked] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  // Someone without a name, email or username gives us those first, then goes on to onboarding.
  const unfinished = user !== null && accountGaps(user).ask;

  // Back online: send what was queued while the phone had no connection.
  useEffect(() => {
    if (online && token) void flushOutbox(token);
  }, [online, token]);

  useEffect(() => {
    setReportingToken(token);
  }, [token]);

  // Register this phone for push once signed in, if reminders are on.
  useEffect(() => {
    setChecked(false);
    setGaveUp(false);
    if (!ready || !token || unfinished) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Offline or slow: do not keep the cover up for long.
    const giveUp = setTimeout(() => setGaveUp(true), 4000);
    const start = (waits: number[]) => api<Preferences>('/preferences', { token })
      .then((prefs) => {
        if (!active) return;
        applyAppearance(prefs.appearance);
        // New people start with the personalised onboarding; it can be skipped at any point.
        if (!prefs.onboarding_done && !prefs.onboarding_complete) router.replace('/onboarding' as never);
        // Let the onboarding screen mount before the cover lifts.
        setTimeout(() => active && setChecked(true), 150);
        return registerForPush(token, prefs.notifications_enabled !== false).catch(() => undefined);
      })
      .catch(() => {
        // A failed first request must not cost a new person their onboarding: try again.
        if (active && waits.length) timer = setTimeout(() => void start(waits.slice(1)), waits[0]);
      });
    void start([2000, 5000, 15000]);
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(giveUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, token, unfinished]);

  // Tapping a push opens the trip's Decisions for decision and price pushes, otherwise the inbox.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      router.push(pushTarget(response.notification.request.content.data) as never);
    });
    return () => sub.remove();
  }, [router]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.paper }} />;
  // Development builds can open the place card prototype without signing in.
  if (!token) {
    if (__DEV__ && pathname === '/place-card-lab') return <PlaceCardLab />;
    if (__DEV__ && pathname === '/share-card-lab') return <ShareCardLab />;
    return <SignInScreen />;
  }
  if (unfinished) return <AccountDetails key={user.id} token={token} user={user} />;
  const covered = !gaveUp && !(checked && user);

  return (
    <View style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.paper },
          headerShadowVisible: false,
          headerTintColor: theme.ink,
          headerTitleStyle: { fontSize: 18, fontWeight: '700' },
          contentStyle: { backgroundColor: theme.paper },
          headerBackTitle: Platform.OS === 'ios' ? 'Back' : undefined,
          animation: 'slide_from_right',
          animationDuration: 280,
          gestureEnabled: true,
          fullScreenGestureEnabled: Platform.OS === 'ios',
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
        <Stack.Screen name="notify-prime" options={{ title: '', presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="new-space" options={{ title: 'New space', presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="spaces/[id]/index" options={{ headerShown: false }} />
        <Stack.Screen name="spaces/[id]/itinerary" options={{ headerShown: false }} />
        <Stack.Screen name="spaces/[id]/bookings" options={{ headerShown: false }} />
        <Stack.Screen name="spaces/[id]/calendar" options={{ headerShown: false }} />
        <Stack.Screen name="spaces/[id]/places" options={{ headerShown: false }} />
        <Stack.Screen name="new-booking" options={{ title: 'Add booking', presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="import-confirmation" options={{ title: 'Import', presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="gmail" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="bookings/[id]" options={{ title: 'Booking' }} />
        <Stack.Screen name="merge-space" options={{ title: 'Merge spaces' }} />
        <Stack.Screen name="add-journey" options={{ title: 'Add travel', presentation: 'modal' }} />
        <Stack.Screen name="add-stay" options={{ title: 'Where are you staying?', presentation: 'modal' }} />
        <Stack.Screen name="living/[id]" options={{ title: 'Living' }} />
        <Stack.Screen name="memories/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="share-card/[id]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="share-card/wrapped/[year]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="share-card/badge/[kind]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="share-card/country/[code]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="share-card/index" options={{ title: 'Share', headerBackTitle: 'Back' }} />
        <Stack.Screen name="memories/story/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="expenses" options={{ title: 'Expenses' }} />
        <Stack.Screen name="ledger/[id]" options={{ title: 'Money', headerBackTitle: 'Back' }} />
        <Stack.Screen name="map" options={{ headerShown: false }} />
        <Stack.Screen name="document/[id]" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="trip-bookings" options={{ title: 'Bookings' }} />
        <Stack.Screen name="wallet" options={{ title: '', headerBackTitle: 'Back' }} />
        {/* The paywall fades in over the screen it came from, then draws its own rise (no hard page push). */}
        <Stack.Screen
          name="premium/index"
          options={{ headerShown: false, presentation: 'transparentModal', animation: 'fade', animationDuration: 180, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <Stack.Screen name="premium/compare" options={{ title: 'Compare plans', presentation: 'modal' }} />
        <Stack.Screen
          name="premium/welcome"
          options={{ headerShown: false, presentation: 'transparentModal', animation: 'fade', animationDuration: 220, gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <Stack.Screen name="plan" options={{ title: 'Subscription', headerBackTitle: 'Back' }} />
        <Stack.Screen name="appearance" options={{ title: 'Appearance', headerBackTitle: 'Back' }} />
        <Stack.Screen name="details" options={{ title: 'Details', headerBackTitle: 'Back' }} />
        <Stack.Screen name="currency" options={{ title: 'Home currency', headerBackTitle: 'Back' }} />
        <Stack.Screen name="units" options={{ title: 'Units', headerBackTitle: 'Back' }} />
        <Stack.Screen name="export-calendar" options={{ title: 'Export calendar', headerBackTitle: 'Back' }} />
        <Stack.Screen name="connections" options={{ title: 'Connections', headerBackTitle: 'Back' }} />
        <Stack.Screen name="notification-settings" options={{ title: 'Notifications', headerBackTitle: 'Back' }} />
        <Stack.Screen name="username" options={{ title: 'Name and username', headerBackTitle: 'Back' }} />
        <Stack.Screen name="people/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="decisions/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="decision/new" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="decision/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="activity/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="invite/[token]" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="join" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="privacy/index" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="privacy/retention" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="privacy/accounts" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="privacy/data" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="privacy/log" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="privacy/shared-links" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="compare/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="discover/listing" options={{ headerShown: false }} />
        <Stack.Screen name="discover/flight" options={{ headerShown: false }} />
        <Stack.Screen name="discover/map" options={{ headerShown: false }} />
        <Stack.Screen name="discover/providers" options={{ title: 'More providers', headerBackTitle: 'Back' }} />
        <Stack.Screen name="discover/compare" options={{ title: 'Compare and book', headerBackTitle: 'Back' }} />
        <Stack.Screen name="sync" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="tools" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="planner/[id]" options={{ title: 'Plan with AI', headerBackTitle: 'Back' }} />
        <Stack.Screen name="document/share/[id]" options={{ title: 'Share document', headerBackTitle: 'Back' }} />
      </Stack>
      {covered ? <View pointerEvents="auto" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.paper }} /> : null}
    </View>
  );
}
