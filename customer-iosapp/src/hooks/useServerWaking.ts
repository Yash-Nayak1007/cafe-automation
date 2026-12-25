import { useEffect, useState } from 'react';
import { subscribeServerWaking } from '@/api';

export function useServerWaking(): boolean {
  const [waking, setWaking] = useState(false);

  useEffect(() => subscribeServerWaking(setWaking), []);

  return waking;
}
