import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CreditScoreOutlined from '@mui/icons-material/CreditScoreOutlined';
import GitHub from '@mui/icons-material/GitHub';
import GppMaybeOutlined from '@mui/icons-material/GppMaybeOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import SlideshowOutlined from '@mui/icons-material/SlideshowOutlined';
import SpaceDashboardOutlined from '@mui/icons-material/SpaceDashboardOutlined';
import VerifiedUserOutlined from '@mui/icons-material/VerifiedUserOutlined';

export const REPO_URL = 'https://github.com/Kuwait-Technical-College/gulfbank_data_science_26';
const DRAWER = 256;
const SIDEBAR = { bg: '#0b2545', text: 'rgba(255,255,255,0.74)', muted: 'rgba(255,255,255,0.5)', line: 'rgba(255,255,255,0.09)' };

const NAV = [
  { to: '/dashboard', label: 'Overview', icon: <SpaceDashboardOutlined /> },
  { to: '/fraud', label: 'Fraud triage', icon: <GppMaybeOutlined /> },
  { to: '/credit', label: 'Credit early warning', icon: <CreditScoreOutlined /> },
];

const itemSx = {
  borderRadius: 2, mx: 1.5, my: 0.25, py: 1, color: SIDEBAR.text,
  '& .MuiListItemIcon-root': { color: 'inherit', minWidth: 38 },
  '& .MuiListItemText-primary': { fontSize: '0.9rem', fontWeight: 550 },
  '&:hover': { bgcolor: 'rgba(255,255,255,0.07)', color: '#fff' },
  '&.Mui-selected': { bgcolor: 'rgba(255,255,255,0.13)', color: '#fff', '&:hover': { bgcolor: 'rgba(255,255,255,0.16)' } },
};
const subheaderSx = { bgcolor: 'transparent', color: SIDEBAR.muted, fontSize: '0.68rem', fontWeight: 650, letterSpacing: '0.09em', lineHeight: '32px', px: 3.5, textTransform: 'uppercase' };

function Sidebar({ pathname, onNavigate }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: SIDEBAR.bg, color: '#fff' }}>
      <Box sx={{ px: 2.5, py: 2.25, display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box sx={{ width: 38, height: 38, borderRadius: '10px', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '0.95rem', background: 'linear-gradient(135deg,#2f6fc4,#1a3f7a)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.2)' }}>GB</Box>
        <Box>
          <Typography sx={{ fontWeight: 700, lineHeight: 1.2 }}>Gulf Bank</Typography>
          <Typography variant="caption" sx={{ color: SIDEBAR.muted }}>Data Science Track</Typography>
        </Box>
      </Box>
      <Divider sx={{ borderColor: SIDEBAR.line }} />

      <List component="nav" aria-label="Dashboards" sx={{ pt: 1.5 }} subheader={<ListSubheader disableSticky sx={subheaderSx}>Dashboards</ListSubheader>}>
        {NAV.map((item) => (
          <ListItemButton key={item.to} component={Link} nativeButton={false} to={item.to} selected={pathname === item.to} onClick={onNavigate} sx={itemSx}>
            <ListItemIcon>{item.icon}</ListItemIcon>
            <ListItemText primary={item.label} />
          </ListItemButton>
        ))}
      </List>

      <List component="nav" aria-label="Resources" sx={{ pt: 1 }} subheader={<ListSubheader disableSticky sx={subheaderSx}>Resources</ListSubheader>}>
        <ListItemButton component="a" nativeButton={false} href="/presentation" sx={itemSx}>
          <ListItemIcon><SlideshowOutlined /></ListItemIcon>
          <ListItemText primary="Presentation" />
        </ListItemButton>
        <ListItemButton component="a" nativeButton={false} href={REPO_URL} target="_blank" rel="noopener noreferrer" sx={itemSx}>
          <ListItemIcon><GitHub /></ListItemIcon>
          <ListItemText primary="Source code" />
        </ListItemButton>
      </List>

      <Box sx={{ flex: 1 }} />
      <Box sx={{ m: 1.5, p: 1.75, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.06)', border: `1px solid ${SIDEBAR.line}` }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          <VerifiedUserOutlined sx={{ fontSize: 18, color: '#6fd39a' }} />
          <Typography variant="subtitle2" sx={{ color: '#fff' }}>Competition data</Typography>
        </Box>
        <Typography variant="caption" sx={{ color: SIDEBAR.muted, display: 'block', lineHeight: 1.5 }}>
          Every number is a check on past data the models had not seen. The real test runs on June to November 2026.
        </Typography>
      </Box>
    </Box>
  );
}

export default function Layout({ children }) {
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up('md'));
  const narrow = useMediaQuery(theme.breakpoints.down('sm'));
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const current = NAV.find((n) => n.to === pathname) || NAV[0];

  useEffect(() => { document.title = `${current.label} | Gulf Bank Datathon 2026`; }, [current]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar position="fixed" color="inherit" elevation={0}
        sx={{ bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider', ml: { md: `${DRAWER}px` }, width: { md: `calc(100% - ${DRAWER}px)` } }}>
        <Toolbar sx={{ minHeight: 64, gap: 1.5 }}>
          {!wide && (
            <IconButton edge="start" aria-label="Open the menu" onClick={() => setOpen(true)}><MenuIcon /></IconButton>
          )}
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}>
            {!narrow && <Typography variant="body2" sx={{ color: 'text.secondary' }}>Dashboards /</Typography>}
            <Typography variant="subtitle1" noWrap>{current.label}</Typography>
          </Box>
          <Box sx={{ flex: 1 }} />
          {narrow ? (
            <Tooltip title="View the presentation">
              <IconButton component="a" href="/presentation" aria-label="View the presentation" color="primary"><SlideshowOutlined /></IconButton>
            </Tooltip>
          ) : (
            <Button component="a" href="/presentation" variant="contained" startIcon={<SlideshowOutlined />}>View presentation</Button>
          )}
        </Toolbar>
      </AppBar>

      <Box component="nav" aria-label="Main" sx={{ width: { md: DRAWER }, flexShrink: { md: 0 } }}>
        {wide ? (
          <Drawer variant="permanent" open slotProps={{ paper: { sx: { width: DRAWER, border: 0 } } }}>
            <Sidebar pathname={pathname} />
          </Drawer>
        ) : (
          <Drawer variant="temporary" open={open} onClose={() => setOpen(false)}
            slotProps={{ paper: { sx: { width: DRAWER, border: 0 } } }}>
            <Sidebar pathname={pathname} onNavigate={() => setOpen(false)} />
          </Drawer>
        )}
      </Box>

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, pt: '64px' }}>
        <Box sx={{ maxWidth: 1680, mx: 'auto', p: { xs: 2, sm: 3 } }}>{children}</Box>
      </Box>
    </Box>
  );
}
