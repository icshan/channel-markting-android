import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Table,
  Tag,
  Typography,
  App as AntApp,
  Select,
  DatePicker,
} from "antd";
import dayjs from "dayjs";
import { userApi, type EndUser, type PointsLedgerEntry } from "../../api/services";
import { authStore } from "../../auth/authStore";

const UserDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const { message, modal } = AntApp.useApp();
  const [user, setUser] = useState<EndUser | null>(null);
  const [points, setPoints] = useState<PointsLedgerEntry[]>([]);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [form] = Form.useForm();

  async function refresh() {
    if (!id) return;
    const [u, p] = await Promise.all([userApi.detail(id), userApi.points(id, { limit: 200 })]);
    setUser(u);
    setPoints(p);
  }

  useEffect(() => { void refresh(); }, [id]);

  async function toggleStatus() {
    if (!id || !user) return;
    const next = user.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    modal.confirm({
      title: `确认将用户置为 ${next}?`,
      onOk: async () => {
        try {
          await userApi.setStatus(id, next);
          message.success("已更新");
          await refresh();
        } catch (error) {
          if (error instanceof Error) message.error(error.message);
        }
      },
    });
  }

  async function suspendDialog() {
    if (!id) return;
    let until: string | null = null;
    modal.confirm({
      title: "暂停领取",
      content: (
        <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
          <DatePicker
            showTime
            placeholder="留空表示立即解除"
            style={{ width: "100%" }}
            onChange={(value) => { until = value ? value.toISOString() : null; }}
          />
        </Space>
      ),
      onOk: async () => {
        try {
          await userApi.suspend(id, until);
          message.success("已更新");
          await refresh();
        } catch (error) {
          if (error instanceof Error) message.error(error.message);
        }
      },
    });
  }

  async function onAdjust() {
    if (!id) return;
    try {
      const values = await form.validateFields();
      await userApi.adjustPoints(id, values);
      message.success("已记账");
      setAdjustOpen(false);
      form.resetFields();
      await refresh();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    }
  }

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Card>
        <div className="section-title">
          <Typography.Title level={4} style={{ margin: 0 }}>{user?.username}</Typography.Title>
          <Space>
            {authStore.has("user:manage") && user && (
              <Button onClick={toggleStatus}>
                {user.status === "ACTIVE" ? "禁用" : "启用"}
              </Button>
            )}
            {authStore.has("user:manage") && (
              <Button onClick={suspendDialog}>暂停领取</Button>
            )}
            {authStore.has("points:adjust") && (
              <Button type="primary" onClick={() => setAdjustOpen(true)}>积分调整</Button>
            )}
          </Space>
        </div>
        {user && (
          <Descriptions column={3} bordered size="small">
            <Descriptions.Item label="状态"><Tag>{user.status}</Tag></Descriptions.Item>
            <Descriptions.Item label="积分余额">{user.points_balance}</Descriptions.Item>
            <Descriptions.Item label="暂停至">
              {user.claim_suspended_until ? dayjs(user.claim_suspended_until).format("YYYY-MM-DD HH:mm") : "-"}
            </Descriptions.Item>
            <Descriptions.Item label="注册时间">{user.created_at}</Descriptions.Item>
            <Descriptions.Item label="更新时间">{user.updated_at}</Descriptions.Item>
          </Descriptions>
        )}
      </Card>

      <Card title="积分流水">
        <Table
          rowKey="id"
          dataSource={points}
          pagination={{ pageSize: 50 }}
          columns={[
            { title: "时间", dataIndex: "created_at" },
            {
              title: "类型",
              dataIndex: "entry_type",
              render: (t: string) => <Tag>{t}</Tag>,
            },
            {
              title: "变动",
              dataIndex: "amount",
              render: (n: number) => (
                <span style={{ color: n >= 0 ? "#0f766e" : "#b91c1c" }}>{n >= 0 ? `+${n}` : n}</span>
              ),
            },
            { title: "余额", dataIndex: "balance_after" },
            { title: "说明", dataIndex: "description" },
          ]}
        />
      </Card>

      <Modal
        title="积分调整"
        open={adjustOpen}
        onOk={onAdjust}
        onCancel={() => setAdjustOpen(false)}
        okText="提交"
        destroyOnClose
      >
        <Form form={form} layout="vertical" initialValues={{ entryType: "MANUAL_ADJUSTMENT" }}>
          <Form.Item
            name="amount"
            label="变动数（正数加，负数扣）"
            rules={[{ required: true, message: "请输入金额" }]}
          >
            <InputNumber style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="entryType" label="类型">
            <Select options={[{ value: "MANUAL_ADJUSTMENT" }, { value: "REVERSAL" }]} />
          </Form.Item>
          <Form.Item name="description" label="说明" rules={[{ required: true }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};

export default UserDetailPage;
