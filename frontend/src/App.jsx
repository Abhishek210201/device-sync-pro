import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ProtectedRoute, PublicOnly } from "./components/ProtectedRoute.jsx";
import AppShell from "./components/AppShell.jsx";
import Landing from "./pages/Landing.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Files from "./pages/Files.jsx";
import Devices from "./pages/Devices.jsx";
import Share from "./pages/Share.jsx";
import Settings from "./pages/Settings.jsx";
import NotFound from "./pages/NotFound.jsx";

function LegacyInviteRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "/app/share", search, hash }} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/share" element={<LegacyInviteRedirect />} />
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><Login mode="register" /></PublicOnly>} />

      <Route path="/app" element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/app/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="files" element={<Files />} />
          <Route path="devices" element={<Devices />} />
          <Route path="share" element={<Share />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
