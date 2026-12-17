import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';

import Layout from './components/Layout.jsx';
import theme from './theme.js';
import CreditPage from './pages/Credit.jsx';
import FraudPage from './pages/Fraud.jsx';
import ExplorerPage from './pages/Explorer.jsx';
import FeaturesPage from './pages/Features.jsx';
import JourneyPage from './pages/Journey.jsx';
import ModelsPage from './pages/Models.jsx';
import Overview from './pages/Overview.jsx';

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/dashboard" element={<Overview />} />
            <Route path="/fraud" element={<FraudPage />} />
            <Route path="/credit" element={<CreditPage />} />
            <Route path="/explorer" element={<ExplorerPage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/models" element={<ModelsPage />} />
            <Route path="/journey" element={<JourneyPage />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </ThemeProvider>
  );
}
