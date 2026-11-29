import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorNote, Field, Muted, Screen, Title } from '@/components/ui';

/** Paste an invite link (or just its code) when the deep link does not open the app. */
export default function JoinScreen() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  function go() {
    const code = text.trim().split('/').filter(Boolean).pop();
    if (!code) {
      setError('Paste the invite link you were sent.');
      return;
    }
    router.replace(`/invite/${code}` as never);
  }

  return (
    <Screen>
      <Title>Join a trip</Title>
      <Muted>Paste the invite link someone shared with you.</Muted>
      <Field label="Invite link" value={text} onChangeText={setText} placeholder="travelos://invite/…" />
      <ErrorNote message={error} />
      <Button label="Continue" onPress={go} />
    </Screen>
  );
}
