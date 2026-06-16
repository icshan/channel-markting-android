import { observer } from "mobx-react-lite";
import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Spin } from "antd";
import { authStore } from "./auth/authStore";
import LoginPage from "./pages/Login/LoginPage";
import AdminLayout from "./layouts/AdminLayout";
import DashboardPage from "./pages/Dashboard/DashboardPage";
import CampaignListPage from "./pages/Campaigns/CampaignListPage";
import CampaignDetailPage from "./pages/Campaigns/CampaignDetailPage";
import NumberPoolPage from "./pages/NumberPools/NumberPoolPage";
import TaskListPage from "./pages/Tasks/TaskListPage";
import TaskDetailPage from "./pages/Tasks/TaskDetailPage";
import UserListPage from "./pages/Users/UserListPage";
import UserDetailPage from "./pages/Users/UserDetailPage";
import SettingsPage from "./pages/Settings/SettingsPage";
import AdminUsersPage from "./pages/AdminUsers/AdminUsersPage";
import AuditLogPage from "./pages/AuditLogs/AuditLogPage";

const App = observer(() => {
  useEffect(() => {
    void authStore.bootstrap();
  }, []);

  if (!authStore.initialized) {
    return (
      <div className="full-height" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={authStore.isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />} />
      {authStore.isAuthenticated ? (
        <Route path="/" element={<AdminLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="campaigns" element={<CampaignListPage />} />
          <Route path="campaigns/:id" element={<CampaignDetailPage />} />
          <Route path="campaigns/:id/numbers" element={<NumberPoolPage />} />
          <Route path="tasks" element={<TaskListPage />} />
          <Route path="tasks/:id" element={<TaskDetailPage />} />
          <Route path="users" element={<UserListPage />} />
          <Route path="users/:id" element={<UserDetailPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="admin-users" element={<AdminUsersPage />} />
          <Route path="audit-logs" element={<AuditLogPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      ) : (
        <Route path="*" element={<Navigate to="/login" replace />} />
      )}
    </Routes>
  );
});

export default App;
