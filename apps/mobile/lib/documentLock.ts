import * as LocalAuthentication from 'expo-local-authentication';

/**
 * Ask for Face ID, Touch ID or the phone passcode before showing an identity document.
 * A phone with no lock set up at all is let through, because there is nothing to ask for.
 */
export async function unlockDocuments(reason = 'Show your identity documents'): Promise<boolean> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (level === LocalAuthentication.SecurityLevel.NONE) return true;
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason });
  return result.success;
}
