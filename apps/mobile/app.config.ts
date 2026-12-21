import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json. The in-app Google map is switched on only when GOOGLE_MAPS_IOS_API_KEY is set
 * at build time (an EAS secret or a local env var, never committed). Without it the app uses Apple Maps.
 *
 * Share cards (spec 11.5): Instagram Stories sharing needs the `instagram-stories` and `instagram`
 * URL schemes on iOS (so the app can check Instagram is installed) and a package query for
 * com.instagram.android on Android 11+ (plugins/withInstagramQueries.js). The Meta app id itself is
 * read from EXPO_PUBLIC_META_APP_ID at bundle time; without it the Instagram button stays hidden.
 */
const IG_SCHEMES = ['instagram-stories', 'instagram'];

export default ({ config }: ConfigContext): ExpoConfig => {
  const key = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const infoPlist = config.ios?.infoPlist ?? {};
  const schemes: string[] = Array.isArray(infoPlist.LSApplicationQueriesSchemes) ? infoPlist.LSApplicationQueriesSchemes : [];
  return {
    ...(config as ExpoConfig),
    ios: {
      ...config.ios,
      infoPlist: { ...infoPlist, LSApplicationQueriesSchemes: [...schemes, ...IG_SCHEMES.filter((s) => !schemes.includes(s))] },
    },
    plugins: [
      ...(config.plugins ?? []),
      './plugins/withInstagramQueries',
      ...(key ? [['react-native-maps', { iosGoogleMapsApiKey: key }] as [string, unknown]] : []),
    ],
    extra: { ...config.extra, googleMaps: !!key },
  };
};
