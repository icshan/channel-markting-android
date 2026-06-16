import { observer } from "mobx-react-lite";
import { Layout, Menu, Avatar, Dropdown, Button } from "antd";
import {
  DashboardOutlined,
  NotificationOutlined,
  UnorderedListOutlined,
  TeamOutlined,
  SettingOutlined,
  SafetyOutlined,
  FileSearchOutlined,
  LogoutOutlined,
} from "@ant-design/icons";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import type { ItemType } from "antd/es/menu/interface";
import { authStore } from "../auth/authStore";

const { Header, Sider, Content } = Layout;

/**
 * Authenticated shell with the persistent left navigation and topbar.
 * Menu items are filtered by the current admin's permissions.
 */
const AdminLayout = observer(() => {
  const navigate = useNavigate();
  const location = useLocation();

  // Top-level navigation. Each entry declares the permission(s) required to see it.
  const allItems: Array<ItemType & { permissions?: string[] }> = [
    { key: "/", icon: <DashboardOutlined />, label: "概览" },
    {
      key: "/campaigns",
      icon: <NotificationOutlined />,
      label: "活动管理",
      permissions: ["campaign:view"],
    },
    {
      key: "/tasks",
      icon: <UnorderedListOutlined />,
      label: "任务管理",
      permissions: ["task:view"],
    },
    {
      key: "/users",
      icon: <TeamOutlined />,
      label: "用户管理",
      permissions: ["user:view"],
    },
    {
      key: "/settings",
      icon: <SettingOutlined />,
      label: "系统设置",
      permissions: ["settings:view"],
    },
    {
      key: "/admin-users",
      icon: <SafetyOutlined />,
      label: "管理员",
      permissions: ["admin:user_manage"],
    },
    {
      key: "/audit-logs",
      icon: <FileSearchOutlined />,
      label: "审计日志",
      permissions: ["audit:view"],
    },
  ];
  // 仅展示当前角色拥有任一所需权限的菜单。
  const items = allItems.filter(
    (item) =>
      !item.permissions ||
      item.permissions.some((p) => authStore.has(p)),
  );

  // Highlight whichever top-level path matches; nested paths still match their parent.
  const selected = items
    .map((item) => String(item!.key))
    .filter((key) => key === "/" ? location.pathname === "/" : location.pathname.startsWith(key))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <Layout className="full-height">
      <Sider width={220} theme="dark">
        <div style={{ color: "#fff", fontSize: 16, fontWeight: 600, padding: "20px 24px" }}>
          Channel Marketing
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={selected ? [selected] : []}
          items={items.map(({ permissions, ...rest }) => {
            void permissions;
            return rest;
          })}
          onClick={(info) => navigate(info.key)}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: "#fff",
            padding: "0 24px",
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            borderBottom: "1px solid #f0f0f0",
            gap: 12,
          }}
        >
          <Dropdown
            menu={{
              items: [
                {
                  key: "logout",
                  icon: <LogoutOutlined />,
                  label: "退出登录",
                  onClick: async () => {
                    await authStore.logout();
                    navigate("/login");
                  },
                },
              ],
            }}
          >
            <Button type="text" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Avatar size="small" style={{ background: "#0f766e" }}>
                {authStore.profile?.username.slice(0, 1).toUpperCase()}
              </Avatar>
              <span>{authStore.profile?.username}</span>
              <span style={{ color: "#94a3b8", fontSize: 12 }}>
                {authStore.profile?.roleName}
              </span>
            </Button>
          </Dropdown>
        </Header>
        <Content style={{ padding: 24, background: "#f5f7fa" }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
});

export default AdminLayout;
