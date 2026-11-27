import { useEffect, useState } from 'react';

/** Tracks a CSS media query; the first render already has the right answer, so nothing flashes. */
export const useMediaQuery = (query: string): boolean => {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const list = window.matchMedia(query);
    const sync = () => setMatches(list.matches);
    sync();
    list.addEventListener('change', sync);
    return () => list.removeEventListener('change', sync);
  }, [query]);

  return matches;
};

/** Phones held upright. Wider screens (tablets, laptops) keep the sidebar layout. */
export const MOBILE_QUERY = '(max-width: 767px)';

export const useIsMobile = (): boolean => useMediaQuery(MOBILE_QUERY);

/** No hover (phones, tablets): anything revealed on :hover has to be visible all the time. */
export const useIsTouch = (): boolean => useMediaQuery('(hover: none)');
