/**
 * Which person the store SDK is signed in as. Kept free of React Native so it can be tested in node.
 *
 * Calls run one at a time in the order they were made, so a quick sign-out and sign-in can't
 * overlap. `current` is only set once the SDK has confirmed the person: a purchase must never be
 * recorded against whoever used this phone before.
 */
export type IdentitySdk = {
  configure: (userId: string) => void;
  logIn: (userId: string) => Promise<unknown>;
  logOut: () => Promise<unknown>;
};

export function createIdentity(sdk: IdentitySdk) {
  let configured = false;
  let current: string | null = null;
  let wanted: string | null = null;
  let queue: Promise<void> = Promise.resolve();

  async function apply(): Promise<void> {
    const target = wanted;
    if (target === current) return;
    try {
      if (target === null) {
        current = null;
        await sdk.logOut();
        return;
      }
      current = null;
      // The SDK is configured once per launch; every later person signs in to that instance.
      if (configured) await sdk.logIn(target);
      else {
        sdk.configure(target);
        configured = true;
      }
      current = target;
    } catch {
      // Billing is optional: a failure here must never block the app. `ready` tries again.
    }
  }

  const run = () => (queue = queue.then(apply));

  return {
    /** Sign in as this person, or out with null. */
    set(userId: string | null): Promise<void> {
      wanted = userId;
      return run();
    },
    /** The person the SDK is signed in as, after any sign-in still under way (or a failed one, retried). */
    async ready(): Promise<string | null> {
      await run();
      return current;
    },
  };
}
