import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';

export function Legend({ items }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px 18px', px: 2, py: 0.9, borderRadius: 99, bgcolor: 'rgba(11,23,48,0.84)', border: '1px solid rgba(255,255,255,0.12)', backdropFilter: 'blur(6px)' }}>
      {items.map((it) => (
        <Typography key={it.label} variant="caption" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, color: 'rgba(255,255,255,0.86)', whiteSpace: 'nowrap' }}>
          <Box component="i" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: it.color, display: 'inline-block' }} />
          {it.label}
        </Typography>
      ))}
    </Box>
  );
}

// Hosts a three.js Explorer (see three/Explorer.js). The page keeps all the state; this component pushes it into the engine and
// reports clicks back. 'create(host, handlers)' must be a stable function (useCallback) or the engine is rebuilt.
export default function ExplorerCanvas({ create, state, view, pinned, onPick, onKey, renderTip, legend, hint, height = 560 }) {
  const hostRef = useRef(null);
  const engineRef = useRef(null);
  const latest = useRef({});
  latest.current = { state, view, pinned, onPick };
  const [tip, setTip] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false, engine = null;
    const make = () => {
      if (cancelled) return;
      engine = create(hostRef.current, {
        onHover: (i, m) => setTip(i >= 0 ? { i, x: m.x, y: m.y } : null),
        onPick: (i) => latest.current.onPick?.(i),
      });
      engineRef.current = engine;
      const { state: s, view: v, pinned: p } = latest.current;
      engine.setState(s);
      engine.setView(v, true);
      engine.setPinned(p);
      window.__dash = engine;                    // handy in the browser console
      setReady(true);
    };
    // the axis labels are drawn on canvases, so wait for the web font before building them
    const fonts = document.fonts && document.fonts.load
      ? Promise.all([document.fonts.load('500 40px "Inter Variable"'), document.fonts.load('700 40px "Inter Variable"')])
      : Promise.resolve();
    fonts.catch(() => {}).then(make);
    return () => { cancelled = true; engine?.dispose(); engineRef.current = null; };
  }, [create]);

  useEffect(() => { engineRef.current?.setState(state); }, [state]);
  useEffect(() => { engineRef.current?.setView(view); }, [view]);
  useEffect(() => { engineRef.current?.setPinned(pinned); }, [pinned]);

  const hostWidth = hostRef.current ? hostRef.current.clientWidth : 900;
  const hostHeight = hostRef.current ? hostRef.current.clientHeight : 560;
  return (
    <Box tabIndex={0} onKeyDown={onKey} role="application" aria-label="3D chart. Drag to rotate, scroll to zoom, arrow keys change the budget."
      sx={{ position: 'relative', height, bgcolor: '#0b1730', outline: 'none', overflow: 'hidden', '&:focus-visible': { boxShadow: 'inset 0 0 0 2px #4a74b5' } }}>
      <Box ref={hostRef} sx={{ position: 'absolute', inset: 0 }} />
      {!ready && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <CircularProgress size={28} sx={{ color: '#7fb2ff' }} />
        </Box>
      )}
      {tip && (
        <Paper elevation={8} sx={{ position: 'absolute', left: Math.max(8, Math.min(tip.x + 16, hostWidth - 276)), top: Math.max(8, Math.min(tip.y + 16, hostHeight - 170)), pointerEvents: 'none', p: 1.5, width: 260, zIndex: 3 }}>
          {renderTip(tip.i)}
        </Paper>
      )}
      <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, p: 1.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, pointerEvents: 'none' }}>
        {hint && <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.58)', textAlign: 'center' }}>{hint}</Typography>}
        {legend}
      </Box>
    </Box>
  );
}
