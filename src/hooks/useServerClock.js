import { useEffect, useState } from 'react';
import { serverTime } from '../lib/work';

export function useServerClock() {
  const [clock, setClock] = useState({ value: null, failed: false });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let anchor = null;
    let pending = false;

    function update() {
      if (!anchor) return;
      setClock({ value: anchor.time + performance.now() - anchor.anchor, failed: false });
    }

    async function sync() {
      if (pending) return;
      pending = true;
      try {
        const timestamp = await serverTime(controller.signal);
        if (controller.signal.aborted) return;
        anchor = { time: Date.parse(timestamp), anchor: performance.now() };
        update();
      } catch {
        if (!controller.signal.aborted) {
          anchor = null;
          setClock({ value: null, failed: true });
        }
      } finally {
        pending = false;
      }
    }

    sync();
    const tick = window.setInterval(update, 1000);
    const refresh = window.setInterval(sync, 60_000);
    const onVisibility = () => { if (!document.hidden) sync(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      window.clearInterval(tick);
      window.clearInterval(refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [retry]);

  return { clock, retryClock: () => setRetry((value) => value + 1) };
}
