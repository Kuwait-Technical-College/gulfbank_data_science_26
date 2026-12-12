import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';

import Layout from './components/Layout.jsx';
import theme from './theme.js';
import CreditPage from './pages/Credit.jsx';
import FraudPage from './pages/Fraud.jsx';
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
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </ThemeProvider>
  );
}
