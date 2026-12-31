import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import PublicOnlyRoute from './components/PublicOnlyRoute';
import ToastContainer from './components/ToastContainer';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';

const BoardViewPage = lazy(() => import('./pages/BoardViewPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const WorkspaceSettingsPage = lazy(() => import('./pages/WorkspaceSettingsPage'));
const SecurityDashboardPage = lazy(() => import('./pages/SecurityDashboardPage'));
const ProfileActivityPage = lazy(() => import('./pages/profile/ProfileActivityPage'));
const ProfileApplicationsPage = lazy(() => import('./pages/profile/ProfileApplicationsPage'));
const ProfileCardsPage = lazy(() => import('./pages/profile/ProfileCardsPage'));
const ProfileLabsPage = lazy(() => import('./pages/profile/ProfileLabsPage'));
const ProfileSettingsPage = lazy(() => import('./pages/profile/ProfileSettingsPage'));
const ProfileVisibilityPage = lazy(() => import('./pages/profile/ProfileVisibilityPage'));

function RouteFallback() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        backgroundColor: 'var(--tb-bg-app)',
        color: 'var(--tb-text-subtle)',
        fontWeight: 500,
      }}
    >
      Loading TaskBoard...
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <NotificationProvider>
              <ToastContainer />
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                <Route path="/" element={<Navigate to="/boards" replace />} />
                <Route
                  path="/login"
                  element={
                    <PublicOnlyRoute>
                      <LoginPage />
                    </PublicOnlyRoute>
                  }
                />
                <Route
                  path="/register"
                  element={
                    <PublicOnlyRoute>
                      <RegisterPage />
                    </PublicOnlyRoute>
                  }
                />
                <Route
                  path="/forgot-password"
                  element={
                    <PublicOnlyRoute>
                      <ForgotPasswordPage />
                    </PublicOnlyRoute>
                  }
                />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route
                  path="/boards"
                  element={
                    <ProtectedRoute>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/templates"
                  element={
                    <ProtectedRoute>
                      <DashboardPage defaultTab="templates" />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/home"
                  element={
                    <ProtectedRoute>
                      <DashboardPage defaultTab="home" />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/workspace"
                  element={<Navigate to="/workspace/members" replace />}
                />
                <Route
                  path="/workspace/boards"
                  element={
                    <ProtectedRoute>
                      <DashboardPage defaultTab="workspace_boards" />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/workspace/:section"
                  element={
                    <ProtectedRoute>
                      <WorkspaceSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/security"
                  element={
                    <ProtectedRoute>
                      <SecurityDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/boards/:id"
                  element={
                    <ProtectedRoute>
                      <BoardViewPage />
                    </ProtectedRoute>
                  }
                />

                {/* Trello-style User Profile & Personal Settings Hub (/u/:username/*) */}
                <Route
                  path="/u/:username"
                  element={
                    <ProtectedRoute>
                      <ProfileVisibilityPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/u/:username/profile"
                  element={
                    <ProtectedRoute>
                      <ProfileVisibilityPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/u/:username/activity"
                  element={
                    <ProtectedRoute>
                      <ProfileActivityPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/u/:username/cards"
                  element={
                    <ProtectedRoute>
                      <ProfileCardsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/u/:username/account"
                  element={
                    <ProtectedRoute>
                      <ProfileSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/u/:username/account/applications"
                  element={
                    <ProtectedRoute>
                      <ProfileApplicationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/u/:username/labs"
                  element={
                    <ProtectedRoute>
                      <ProfileLabsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/u/:username/boards"
                  element={
                    <ProtectedRoute>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />

                {/* Friendly aliases */}
                <Route
                  path="/settings/profile"
                  element={
                    <ProtectedRoute>
                      <ProfileVisibilityPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/settings/activity"
                  element={
                    <ProtectedRoute>
                      <ProfileActivityPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/settings/cards"
                  element={
                    <ProtectedRoute>
                      <ProfileCardsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/settings/preferences"
                  element={
                    <ProtectedRoute>
                      <ProfileSettingsPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/boards" replace />} />
                </Routes>
              </Suspense>
            </NotificationProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
