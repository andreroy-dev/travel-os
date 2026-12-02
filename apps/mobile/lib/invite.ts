import * as Linking from 'expo-linking';

/** A link that opens the app: exp:// in Expo Go, travelos:// in a build. The code is repeated so it can be pasted at Join. */
export function inviteMessage(code: string, name?: string | null) {
  const link = Linking.createURL(`invite/${code}`);
  const hello = name ? `${name}, join my trip on Travel OS. This link is just for you.` : 'Join my trip on Travel OS.';
  return `${hello}\n${link}\n\nIf the link does not open, open the app, tap Join with a code, and enter: ${code}`;
}
