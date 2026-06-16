import { useEffect, useState } from "react";
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  App as AntApp,
} from "antd";
import { adminUserApi, type AdminRole, type AdminUser } from "../../api/services";

const AdminUsersPage = () => {
  const { message, modal } = AntApp.useApp();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [createForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const [u, r] = await Promise.all([adminUserApi.list(), adminUserApi.roles()]);
      setUsers(u);
      setRoles(r);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function onCreate() {
    try {
      const values = await createForm.validateFields();
      await adminUserApi.create(values);
      message.success("已创建");
      setCreateOpen(false);
      createForm.resetFields();
      await refresh();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    }
  }

  async function onEdit() {
    if (!editing) return;
    try {
      const values = await editForm.validateFields();
      await adminUserApi.update(editing.id, values);
      message.success("已更新");
      setEditing(null);
      editForm.resetFields();
      await refresh();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    }
  }

  async function toggleStatus(u: AdminUser) {
    const next = u.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    modal.confirm({
      title: `确认将管理员置为 ${next}?`,
      onOk: async () => {
        try {
          await adminUserApi.update(u.id, { status: next });
          message.success("已更新");
          await refresh();
        } catch (error) {
          if (error instanceof Error) message.error(error.message);
        }
      },
    });
  }

  return (
    <Card>
      <div className="section-title">
        <Typography.Title level={4} style={{ margin: 0 }}>管理员账号</Typography.Title>
        <Button type="primary" onClick={() => setCreateOpen(true)}>新建管理员</Button>
      </div>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={users}
        pagination={false}
        columns={[
          { title: "账号", dataIndex: "username" },
          { title: "显示名", dataIndex: "display_name" },
          {
            title: "角色",
            dataIndex: "role_code",
            render: (code: string, row: AdminUser) => (
              <Tooltip title={roles.find((r) => r.code === code)?.permissions.join(", ") ?? ""}>
                <Tag>{code}</Tag>{row.role_name}
              </Tooltip>
            ),
          },
          {
            title: "状态",
            dataIndex: "status",
            render: (s: string) => <Tag color={s === "ACTIVE" ? "green" : "red"}>{s}</Tag>,
          },
          { title: "上次登录", dataIndex: "last_login_at" },
          { title: "登录 IP", dataIndex: "last_login_ip" },
          {
            title: "操作",
            key: "actions",
            render: (_: unknown, row: AdminUser) => (
              <Space>
                <a onClick={() => {
                  setEditing(row);
                  editForm.setFieldsValue({
                    displayName: row.display_name,
                    roleCode: row.role_code,
                    status: row.status,
                  });
                }}>编辑</a>
                <a onClick={() => toggleStatus(row)}>
                  {row.status === "ACTIVE" ? "禁用" : "启用"}
                </a>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title="新建管理员"
        open={createOpen}
        onOk={onCreate}
        onCancel={() => setCreateOpen(false)}
        okText="创建"
        destroyOnClose
      >
        <Form form={createForm} layout="vertical">
          <Form.Item name="username" label="账号" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label="初始密码" rules={[{ required: true, min: 8 }]}>
            <Input.Password />
          </Form.Item>
          <Form.Item name="displayName" label="显示名"><Input /></Form.Item>
          <Form.Item name="roleCode" label="角色" rules={[{ required: true }]}>
            <Select options={roles.map((r) => ({ value: r.code, label: `${r.code} - ${r.name}` }))} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="编辑管理员"
        open={!!editing}
        onOk={onEdit}
        onCancel={() => setEditing(null)}
        okText="保存"
        destroyOnClose
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="displayName" label="显示名"><Input /></Form.Item>
          <Form.Item name="roleCode" label="角色">
            <Select options={roles.map((r) => ({ value: r.code, label: `${r.code} - ${r.name}` }))} />
          </Form.Item>
          <Form.Item name="status" label="状态">
            <Select options={[{ value: "ACTIVE" }, { value: "DISABLED" }]} />
          </Form.Item>
          <Form.Item name="password" label="重置密码（留空不变）" rules={[{ min: 8 }]}>
            <Input.Password />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
};

export default AdminUsersPage;
