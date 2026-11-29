import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { CartProvider } from "./contexts/CartContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ToastProvider } from "./contexts/ToastContext";
import LandingPage from "./pages/LandingPage";
import SuperAdminConsolePage from "./pages/admin/SuperAdminConsolePage";
import LoginPage from "./pages/auth/LoginPage";
import CustomerMenuPage from "./pages/customer/CustomerMenuPage";
import AuditLogsPage from "./pages/dashboard/AuditLogsPage";
import KitchenDisplayPage from "./pages/dashboard/KitchenDisplayPage";
import LiveOrdersPage from "./pages/dashboard/LiveOrdersPage";
import MenuManagerPage from "./pages/dashboard/MenuManagerPage";
import NotificationsPage from "./pages/dashboard/NotificationsPage";
import OverviewAnalyticsPage from "./pages/dashboard/OverviewAnalyticsPage";
import SettingsPage from "./pages/dashboard/SettingsPage";
import StaffPage from "./pages/dashboard/StaffPage";
import SubscriptionPage from "./pages/dashboard/SubscriptionPage";
import TablesQrPage from "./pages/dashboard/TablesQrPage";

function ProtectedRoute({
  children,
  requirePlatformAdmin = false,
}: {
  children: React.ReactNode;
  requirePlatformAdmin?: boolean;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
        <div className="skeleton" style={{ width: 220, height: 36 }} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (requirePlatformAdmin && !user.is_platform_admin) {
    return <Navigate to="/dashboard/orders" replace />;
  }
  return <>{children}</>;
}

function DashboardDefaultRedirect() {
  const { activeMembership } = useAuth();
  const isMgmt = activeMembership?.role === "OWNER" || activeMembership?.role === "MANAGER";
  return <Navigate to={isMgmt ? "/dashboard/overview" : "/dashboard/orders"} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/m/:qrToken" element={<CustomerMenuPage />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardDefaultRedirect />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/overview"
        element={
          <ProtectedRoute>
            <OverviewAnalyticsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/orders"
        element={
          <ProtectedRoute>
            <LiveOrdersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/kds"
        element={
          <ProtectedRoute>
            <KitchenDisplayPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/menu"
        element={
          <ProtectedRoute>
            <MenuManagerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/tables"
        element={
          <ProtectedRoute>
            <TablesQrPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/staff"
        element={
          <ProtectedRoute>
            <StaffPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/notifications"
        element={
          <ProtectedRoute>
            <NotificationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/subscription"
        element={
          <ProtectedRoute>
            <SubscriptionPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/audit"
        element={
          <ProtectedRoute>
            <AuditLogsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/settings"
        element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin-console"
        element={
          <ProtectedRoute requirePlatformAdmin>
            <SuperAdminConsolePage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
