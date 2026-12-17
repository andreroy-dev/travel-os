import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

/**
 * Something that may play only once on this phone (the trip start and end moments).
 * 'wait' while the phone's memory is read, then 'play' the first time and 'skip' ever after.
 */
export function useOnce(key: string, enabled: boolean): 'wait' | 'play' | 'skip' {
  const [known, setKnown] = useState<{ key: string; result: 'play' | 'skip' } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    AsyncStorage.getItem(key)
      .then((seen) => {
        if (!live) return;
        setKnown({ key, result: seen ? 'skip' : 'play' });
        if (!seen) void AsyncStorage.setItem(key, '1').catch(() => undefined);
      })
      .catch(() => live && setKnown({ key, result: 'skip' }));
    return () => {
      live = false;
    };
  }, [key, enabled]);
  if (!enabled) return 'skip';
  return known?.key === key ? known.result : 'wait';
}
