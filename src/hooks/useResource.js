import { useEffect, useState } from 'react';

export function useResource(request) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    async function run() {
      try {
        const data = await request(controller.signal);
        if (!controller.signal.aborted) setResult({ request, version, status: 'success', data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ request, version, status: 'error', error });
      }
    }
    run();
    return () => controller.abort();
  }, [request, version]);

  const reload = () => setVersion((value) => value + 1);
  return result?.request === request && result.version === version
    ? { ...result, reload }
    : { status: 'loading', reload };
}
