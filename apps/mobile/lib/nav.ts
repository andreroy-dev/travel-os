import { router } from 'expo-router';

/** Goes back when there is a screen to go back to, otherwise to Home. A bare `router.back()` with an empty history raises "GO_BACK was not handled". */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}
