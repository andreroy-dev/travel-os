import { Redirect } from 'expo-router';

/** Landing route for the Google sign-in redirect (vyago://auth-callback). The session is handled in sign-in. */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
