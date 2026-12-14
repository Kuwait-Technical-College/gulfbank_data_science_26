import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BaseEdge, EdgeLabelRenderer, getSmoothStepPath, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import BlockOutlined from '@mui/icons-material/BlockOutlined';
import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined';
import CreditCardOutlined from '@mui/icons-material/CreditCardOutlined';
import LeaderboardOutlined from '@mui/icons-material/LeaderboardOutlined';
import Pause from '@mui/icons-material/Pause';
import PlayArrow from '@mui/icons-material/PlayArrow';
import PlaylistAddCheckOutlined from '@mui/icons-material/PlaylistAddCheckOutlined';
import QueryStatsOutlined from '@mui/icons-material/QueryStatsOutlined';
import Replay from '@mui/icons-material/Replay';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
import SkipNext from '@mui/icons-material/SkipNext';
import SkipPrevious from '@mui/icons-material/SkipPrevious';
import StorageOutlined from '@mui/icons-material/StorageOutlined';
import SupportAgentOutlined from '@mui/icons-material/SupportAgentOutlined';

import { brand } from '../theme.js';
import { LANE_W, NODE_W } from '../journey/flows.js';

const ICONS = {
  pay: CreditCardOutlined, bank: AccountBalanceOutlined, data: StorageOutlined, signals: QueryStatsOutlined, model: AccountTreeOutlined,
  rules: RuleOutlined, rank: LeaderboardOutlined, queue: PlaylistAddCheckOutlined, analyst: SupportAgentOutlined,
  block: BlockOutlined, ok: CheckCircleOutlined, money: SavingsOutlined,
};

// Colour of each kind of step: where it happens in the bank.
const KIND = {
  customer: { c: '#6b7280', bg: '#f4f5f7' },
  bank: { c: brand.blue, bg: '#eaf0fa' },
  data: { c: '#0f766e', bg: '#e6f4f2' },
  model: { c: '#1f5fbf', bg: '#e3edfc' },
  rule: { c: brand.amber, bg: '#fdf3df' },
  people: { c: brand.green, bg: '#e6f3ec' },
  risk: { c: brand.red, bg: '#fbe9e8' },
  money: { c: brand.green, bg: '#dff1e6' },
};

const hidden = { opacity: 0, width: 1, height: 1, minWidth: 0, minHeight: 0, border: 0 };
const SIDES = [['t', Position.Top], ['b', Position.Bottom], ['l', Position.Left], ['r', Position.Right]];

function StepNode({ data }) {
  const k = KIND[data.kind], Icon = ICONS[data.icon];
  const faded = data.state === 'todo', active = data.state === 'active';
  return (
    <Box sx={{ width: data.w || NODE_W, bgcolor: '#fff', border: '1.5px solid', borderColor: active ? k.c : 'divider', borderLeft: `5px solid ${k.c}`,
      borderRadius: 2, p: 1.25, boxShadow: active ? `0 0 0 4px ${k.c}33, 0 8px 24px rgba(11,37,69,.18)` : '0 1px 3px rgba(11,37,69,.1)',
      opacity: faded ? 0.28 : 1, transition: 'opacity .3s, box-shadow .3s', cursor: 'pointer' }}>
      {SIDES.map(([id, pos]) => (
        <span key={id}>
          <Handle type="target" id={id} position={pos} style={hidden} isConnectable={false} />
          <Handle type="source" id={id} position={pos} style={hidden} isConnectable={false} />
        </span>
      ))}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
        <Box sx={{ width: 28, height: 28, borderRadius: '8px', bgcolor: k.bg, color: k.c, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <Icon sx={{ fontSize: 18 }} />
        </Box>
        <Typography sx={{ fontWeight: 700, fontSize: '0.86rem', lineHeight: 1.2 }}>{data.title}</Typography>
      </Stack>
      <Typography sx={{ fontSize: '0.76rem', color: 'text.secondary', lineHeight: 1.35 }}>{data.text}</Typography>
      {data.stat && <Chip size="small" label={data.stat} sx={{ mt: 0.75, bgcolor: k.bg, color: k.c, fontWeight: 700, height: 22, maxWidth: '100%' }} />}
    </Box>
  );
}

function LaneNode({ data }) {
  return (
    <Box sx={{ width: LANE_W - 10, height: data.height, borderRadius: 3, bgcolor: data.i % 2 ? '#eef2f8' : '#f6f8fc', border: '1px dashed', borderColor: 'divider', pointerEvents: 'none' }}>
      <Typography sx={{ textAlign: 'center', pt: 2, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.09em', textTransform: 'uppercase', color: 'text.secondary' }}>{data.label}</Typography>
    </Box>
  );
}

function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, label, data, style, markerEnd }) {
  const [path, lx, ly] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 14, offset: data?.loop ? 36 : 20 });
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd}
        style={{ ...style, stroke: data?.loop ? brand.amber : '#8a97ad', strokeWidth: 2, strokeDasharray: data?.loop ? '6 5' : undefined }} />
      {label && (
        <EdgeLabelRenderer>
          <Box sx={{ position: 'absolute', transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, bgcolor: '#fff', border: '1px solid', borderColor: 'divider', borderRadius: 1,
            px: 0.75, py: 0.1, fontSize: '0.68rem', fontWeight: 600, color: data?.loop ? '#a86a00' : 'text.secondary', pointerEvents: 'none', maxWidth: 150, textAlign: 'center', lineHeight: 1.25 }}>
            {label}
          </Box>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { step: StepNode, lane: LaneNode };
const edgeTypes = { smoothstep: FlowEdge };

const GUTTER = 130;                       // room right of the last lane for the learning-loop arrow

function Flow({ journey, title, subtitle }) {
  const { setViewport } = useReactFlow();
  const [active, setActive] = useState(null);            // null: the whole map; otherwise the index of the step being explained
  const [playing, setPlaying] = useState(false);
  const [width, setWidth] = useState(1000);
  const total = journey.nodes.length;
  const box = useRef(null);

  // The whole map always fits the page width, so the page scrolls instead of the map.
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const zoom = Math.min(1.1, Math.max(0.45, width / (journey.width + GUTTER)));
  useEffect(() => { setViewport({ x: Math.max(0, (width - (journey.width + GUTTER) * zoom) / 2), y: 0, zoom }); }, [width, zoom, journey, setViewport]);

  const laneNodes = useMemo(() => journey.lanes.map((label, i) => ({
    id: `lane-${i}`, type: 'lane', position: { x: i * LANE_W + 5, y: 0 }, data: { label, i, height: journey.height }, draggable: false, selectable: false, zIndex: -1,
  })), [journey]);

  const nodes = useMemo(() => [...laneNodes, ...journey.nodes.map((n) => ({
    ...n, data: { ...n.data, state: active === null ? 'all' : n.data.order === active ? 'active' : n.data.order < active ? 'done' : 'todo' },
  }))], [journey, laneNodes, active]);

  const edges = useMemo(() => journey.edges.map((e) => {
    const a = journey.nodes.find((n) => n.id === e.source).data.order, b = journey.nodes.find((n) => n.id === e.target).data.order;
    const live = active === null || Math.max(a, b) <= active;
    return { ...e, style: { opacity: live ? 1 : 0.15 }, markerEnd: { type: 'arrowclosed', color: e.data.loop ? brand.amber : '#8a97ad' }, zIndex: 0 };
  }), [journey, active]);

  const go = useCallback((i) => {
    setActive(i);
    requestAnimationFrame(() => document.querySelector(`[data-id="${journey.nodes[i].id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }, [journey]);
  const showAll = () => { setPlaying(false); setActive(null); };

  useEffect(() => {
    if (!playing) return undefined;
    const t = setTimeout(() => { if (active === null || active >= total - 1) setPlaying(false); else go(active + 1); }, 3400);
    return () => clearTimeout(t);
  }, [playing, active, total, go]);

  const step = active === null ? null : journey.nodes[active].data;
  const start = () => { go(active === null || active >= total - 1 ? 0 : active); setPlaying(true); };

  return (
    <Stack spacing={2}>
      <Card sx={{ position: 'sticky', top: 72, zIndex: 5, overflow: 'visible' }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ p: 2, alignItems: { md: 'center' } }}>
          <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
            <Button variant="contained" size="small" startIcon={playing ? <Pause /> : <PlayArrow />} onClick={() => (playing ? setPlaying(false) : start())}>
              {playing ? 'Pause' : active === null ? 'Walk through' : 'Play'}
            </Button>
            <Button size="small" aria-label="Previous step" disabled={active === null || active === 0} onClick={() => { setPlaying(false); go(active - 1); }}><SkipPrevious /></Button>
            <Button size="small" aria-label="Next step" disabled={active !== null && active >= total - 1} onClick={() => { setPlaying(false); go(active === null ? 0 : active + 1); }}><SkipNext /></Button>
            <Button size="small" startIcon={<Replay />} disabled={active === null} onClick={showAll}>Whole map</Button>
          </Stack>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            {step ? (
              <>
                <Typography variant="subtitle2">Step {active + 1} of {total}: {step.title}</Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>{step.detail}</Typography>
              </>
            ) : (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Read it from top to bottom, or press <b>Walk through</b> to follow one {journey.unit} step by step. Click any box for the detail. Dashed arrows are the learning loop.
              </Typography>
            )}
          </Box>
        </Stack>
      </Card>
      <Card>
        <Box sx={{ px: 2.5, py: 1.75, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Typography variant="subtitle1" component="h2">{title}</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{subtitle}</Typography>
        </Box>
        <Box ref={box} sx={{ height: journey.height * zoom + 8, bgcolor: '#fff' }}>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} defaultViewport={{ x: 0, y: 0, zoom }}
            nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} minZoom={0.3} maxZoom={1.4}
            panOnDrag={false} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} preventScrolling={false}
            onNodeClick={(_, n) => { if (n.type === 'step') { setPlaying(false); go(n.data.order); } }}>
            <Background gap={24} color="#e6ebf3" />
          </ReactFlow>
        </Box>
      </Card>
    </Stack>
  );
}

export default function JourneyFlow({ journey, title, subtitle }) {
  return <ReactFlowProvider key={journey.key}><Flow journey={journey} title={title} subtitle={subtitle} /></ReactFlowProvider>;
}
