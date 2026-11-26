import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Leaving a list for a detail page unmounts it, so filters, page and scroll offset
 * would all reset on the way back. These keep that browsing state for the session.
 */
const memory = new Map<string, unknown>();

/** Drop-in useState that survives unmount, keyed by a name unique to the view. */
export const useRememberedState = <T>(key: string, initial: T) => {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? memory.get(key) as T : initial));

  useEffect(() => {
    memory.set(key, value);
  }, [key, value]);

  return [value, setValue] as const;
};

/** Attach the returned ref to a scrollable element to resume its offset. */
export const useScrollMemory = <T extends HTMLElement>(key: string) => {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const stored = memory.get(`scroll:${key}`);
    if (typeof stored === 'number') node.scrollTop = stored;
    const remember = () => memory.set(`scroll:${key}`, node.scrollTop);
    node.addEventListener('scroll', remember, { passive: true });
    return () => node.removeEventListener('scroll', remember);
  }, [key]);

  return ref;
};
