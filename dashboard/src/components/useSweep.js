import { useCallback, useEffect, useRef, useState } from 'react';

// Animates the review budget from 0 to its maximum (a slow ease in and out), so a presenter can show the cut-off moving.
export default function useSweep(setK, kmax, duration) {
  const raf = useRef(0);
  const [running, setRunning] = useState(false);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    setRunning(false);
  }, []);

  const toggle = useCallback(() => {
    if (raf.current) { stop(); return; }
    setRunning(true);
    const t0 = performance.now();
    const step = (t) => {
      const u = Math.min((t - t0) / duration, 1), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      setK(Math.round(e * kmax));
      if (u < 1) raf.current = requestAnimationFrame(step); else stop();
    };
    setK(0);
    raf.current = requestAnimationFrame(step);
  }, [setK, kmax, duration, stop]);

  useEffect(() => stop, [stop]);
  return { running, toggle, stop };
}
