import { useEffect, useState } from 'react';

const msUntilNextDay = (): number => {
  const now = new Date();
  const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  return nextDay.getTime() - now.getTime();
};

/**
 * Re-renders when the calendar day rolls over, so a tab left open overnight stops
 * calling yesterday "今天". Also re-checks when the tab regains focus.
 */
export const useDayTick = (): void => {
  const [, tick] = useState(0);

  useEffect(() => {
    let timer = window.setTimeout(function roll() {
      tick(n => n + 1);
      timer = window.setTimeout(roll, msUntilNextDay());
    }, msUntilNextDay());

    const onVisible = () => {
      if (document.visibilityState === 'visible') tick(n => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
};
