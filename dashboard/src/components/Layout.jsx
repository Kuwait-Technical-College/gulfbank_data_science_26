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
import PlayCircleOutlined from '@mui/icons-material/PlayCircleOutlined';
import RouteOutlined from '@mui/icons-material/RouteOutlined';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import StorageOutlined from '@mui/icons-material/StorageOutlined';
import ListAltOutlined from '@mui/icons-material/ListAltOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import SlideshowOutlined from '@mui/icons-material/SlideshowOutlined';
import SpaceDashboardOutlined from '@mui/icons-material/SpaceDashboardOutlined';

export const REPO_URL = 'https://github.com/Kuwait-Technical-College/gulfbank_data_science_26';
export const COLAB_URL = 'https://colab.research.google.com/github/Kuwait-Technical-College/gulfbank_data_science_26/blob/main/colab/gulfbank_try_it.ipynb';
const DRAWER = 256;
const SIDEBAR = { bg: '#0b2545', text: 'rgba(255,255,255,0.74)', muted: 'rgba(255,255,255,0.5)', line: 'rgba(255,255,255,0.09)' };

const NAV = [
  { to: '/dashboard', label: 'Overview', icon: <SpaceDashboardOutlined /> },
  { to: '/fraud', label: 'Fraud triage', icon: <GppMaybeOutlined /> },
  { to: '/credit', label: 'Credit early warning', icon: <CreditScoreOutlined /> },
  { to: '/features', label: 'Features explained', icon: <ListAltOutlined /> },
  { to: '/models', label: 'Models explained', icon: <AccountTreeOutlined /> },
  { to: '/explorer', label: 'Data explorer', icon: <StorageOutlined /> },
  { to: '/journey', label: 'How it works in the bank', icon: <RouteOutlined /> },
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
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', bgcolor: SIDEBAR.bg, color: '#fff' }}>
      <Box sx={{ px: 2, pt: 2.25, pb: 2 }}>
        <Box component="a" href="/dashboard" aria-label="Kuwait Technical College"
          sx={{ display: 'block', bgcolor: '#fff', borderRadius: 2.5, px: 2, py: 1.25, boxShadow: '0 1px 0 rgba(255,255,255,0.2) inset' }}>
          <Box component="img" src="/media/logos/ktech.png" alt="ktech, Kuwait Technical College" sx={{ display: 'block', width: '100%', maxWidth: 170, mx: 'auto', height: 'auto' }} />
        </Box>
        <Typography variant="caption" sx={{ color: SIDEBAR.muted, display: 'block', mt: 1.25, textAlign: 'center', lineHeight: 1.4 }}>
          Gulf Bank Datathon 2026<br />Data Science Track
        </Typography>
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
        <ListItemButton component="a" nativeButton={false} href={COLAB_URL} target="_blank" rel="noopener noreferrer" sx={itemSx}>
          <ListItemIcon><PlayCircleOutlined /></ListItemIcon>
          <ListItemText primary="Try it in Colab" />
        </ListItemButton>
        <ListItemButton component="a" nativeButton={false} href={REPO_URL} target="_blank" rel="noopener noreferrer" sx={itemSx}>
          <ListItemIcon><GitHub /></ListItemIcon>
          <ListItemText primary="Source code" />
        </ListItemButton>
      </List>

      <Box sx={{ flex: 1 }} />
      <Box sx={{ px: 2, pt: 1.5, pb: 2 }}>
        <Box sx={{ display: 'grid', gap: 1 }}>
          {[['coded', 'CODED'], ['gulfbank', 'Gulf Bank']].map(([f, name]) => (
            <Box key={f} sx={{ bgcolor: '#fff', borderRadius: 2, px: 1.5, py: 0.75, display: 'grid', placeItems: 'center' }}>
              <Box component="img" src={`/media/logos/${f}.png`} alt={name} sx={{ display: 'block', height: f === 'coded' ? 30 : 28, width: 'auto', maxWidth: '100%' }} />
            </Box>
          ))}
        </Box>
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
            <>
              <Tooltip title="Try it in Colab">
                <IconButton component="a" href={COLAB_URL} target="_blank" rel="noopener noreferrer" aria-label="Try it in Colab" color="primary"><PlayCircleOutlined /></IconButton>
              </Tooltip>
              <Tooltip title="View the presentation">
                <IconButton component="a" href="/presentation" aria-label="View the presentation" color="primary"><SlideshowOutlined /></IconButton>
              </Tooltip>
            </>
          ) : (
            <>
              <Button component="a" href={COLAB_URL} target="_blank" rel="noopener noreferrer" variant="outlined" startIcon={<PlayCircleOutlined />}>Try it in Colab</Button>
              <Button component="a" href="/presentation" variant="contained" startIcon={<SlideshowOutlined />}>View presentation</Button>
            </>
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
