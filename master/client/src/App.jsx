import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { AppShell } from './components/AppShell.jsx';
import { LoadingState } from './components/States.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { SignupPage } from './pages/SignupPage.jsx';
import { VerifyEmailPage } from './pages/VerifyEmailPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { EnvironmentsPage } from './pages/EnvironmentsPage.jsx';
import { DevicesPage } from './pages/DevicesPage.jsx';
import { DeviceDetailPage } from './pages/DeviceDetailPage.jsx';
import { MonitoringPage } from './pages/MonitoringPage.jsx';
import { ServicesPage } from './pages/ServicesPage.jsx';
import { CommandsPage } from './pages/CommandsPage.jsx';
import { IncidentsPage } from './pages/IncidentsPage.jsx';
import { AuditLogsPage } from './pages/AuditLogsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

function ProtectedRoutes() {
  const { isAuthenticated, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <LoadingState label="Checking session…" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <AppShell />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route element={<ProtectedRoutes />}>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/environments" element={<EnvironmentsPage />} />
            <Route path="/devices" element={<DevicesPage />} />
            <Route path="/devices/:deviceId" element={<DeviceDetailPage />} />
            <Route path="/monitoring" element={<MonitoringPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/commands" element={<CommandsPage />} />
            <Route path="/incidents" element={<IncidentsPage />} />
            <Route path="/audit" element={<AuditLogsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
