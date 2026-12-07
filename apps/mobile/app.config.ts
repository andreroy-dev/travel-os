import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json. The in-app Google map is switched on only when GOOGLE_MAPS_IOS_API_KEY is set
 * at build time (an EAS secret or a local env var, never committed). Without it the app uses Apple Maps.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const key = process.env.GOOGLE_MAPS_IOS_API_KEY;
  return {
    ...(config as ExpoConfig),
    plugins: [...(config.plugins ?? []), ...(key ? [['react-native-maps', { iosGoogleMapsApiKey: key }] as [string, unknown]] : [])],
    extra: { ...config.extra, googleMaps: !!key },
  };
};
