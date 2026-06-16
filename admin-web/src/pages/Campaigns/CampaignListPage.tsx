import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  App as AntApp,
} from "antd";
import { campaignApi, type Campaign } from "../../api/services";
import { authStore } from "../../auth/authStore";

/**
 * Campaign list with quick filters, lifecycle controls, and a "create" modal.
 */
const STATUS_COLOR: Record<Campaign["status"], string> = {
  DRAFT: "default",
  ACTIVE: "green",
  PAUSED: "orange",
  ENDED: "red",
};

const CampaignListPage = () => {
  const { message, modal } = AntApp.useApp();
  const [list, setList] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();

  async function refresh() {
    setLoading(true);
    try {
      setList(await campaignApi.list());
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function onCreate() {
    try {
      const values = await form.validateFields();
      await campaignApi.create(values);
      message.success("创建成功");
      setCreateOpen(false);
      form.resetFields();
      await refresh();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    }
  }

  async function transition(id: string, action: "publish" | "pause" | "end") {
    const labels = { publish: "发布", pause: "暂停", end: "结束" } as const;
    modal.confirm({
      title: `确认${labels[action]}活动？`,
      onOk: async () => {
        try {
          await campaignApi[action](id);
          message.success("操作成功");
          await refresh();
        } catch (error) {
          if (error instanceof Error) message.error(error.message);
        }
      },
    });
  }

  const columns = [
    {
      title: "名称",
      dataIndex: "name",
      render: (name: string, row: Campaign) => <Link to={`/campaigns/${row.id}`}>{name}</Link>,
    },
    {
      title: "状态",
      dataIndex: "status",
      render: (status: Campaign["status"]) => <Tag color={STATUS_COLOR[status]}>{status}</Tag>,
    },
    { title: "语言", dataIndex: "language" },
    { title: "批量大小", dataIndex: "batch_size" },
    { title: "积分/条", dataIndex: "points_per_success" },
    { title: "可用号码", dataIndex: "available_numbers" },
    { title: "进行中任务", dataIndex: "active_tasks" },
    {
      title: "操作",
      key: "actions",
      render: (_: unknown, row: Campaign) => (
        <Space>
          <Link to={`/campaigns/${row.id}`}>详情</Link>
          {authStore.has("campaign:publish") && row.status === "DRAFT" && (
            <a onClick={() => transition(row.id, "publish")}>发布</a>
          )}
          {authStore.has("campaign:pause") && row.status === "ACTIVE" && (
            <a onClick={() => transition(row.id, "pause")}>暂停</a>
          )}
          {authStore.has("campaign:publish") && row.status === "PAUSED" && (
            <a onClick={() => transition(row.id, "publish")}>恢复</a>
          )}
          {authStore.has("campaign:pause") && row.status !== "ENDED" && (
            <a onClick={() => transition(row.id, "end")}>结束</a>
          )}
        </Space>
      ),
    },
  ];

  return (
    <Card>
      <div className="section-title">
        <Typography.Title level={4} style={{ margin: 0 }}>活动管理</Typography.Title>
        {authStore.has("campaign:create") && (
          <Button type="primary" onClick={() => setCreateOpen(true)}>新建活动</Button>
        )}
      </div>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={list}
        columns={columns}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="新建活动"
        open={createOpen}
        onOk={onCreate}
        onCancel={() => setCreateOpen(false)}
        okText="创建"
        destroyOnClose
        width={640}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            language: "ZH",
            status: "DRAFT",
            batchSize: 20,
            pointsPerSuccess: 1,
            claimTtlSeconds: 3600,
            dailySendLimit: 200,
            intervalMinSeconds: 20,
            intervalMaxSeconds: 60,
            restAfterCount: 0,
            restSeconds: 0,
          }}
        >
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Space size="large">
            <Form.Item name="language" label="语言">
              <Select options={[{ value: "ZH" }, { value: "EN" }]} style={{ width: 100 }} />
            </Form.Item>
            <Form.Item name="batchSize" label="批量大小">
              <InputNumber min={1} max={500} />
            </Form.Item>
            <Form.Item name="pointsPerSuccess" label="积分/条">
              <InputNumber min={0} max={100000} />
            </Form.Item>
            <Form.Item name="dailySendLimit" label="每日额度">
              <InputNumber min={1} max={10000} />
            </Form.Item>
            <Form.Item name="claimTtlSeconds" label="领取 TTL(秒)">
              <InputNumber min={60} max={86400} />
            </Form.Item>
          </Space>
          <Space size="large">
            <Form.Item name="intervalMinSeconds" label="发送间隔下限(秒)">
              <InputNumber min={0} max={3600} />
            </Form.Item>
            <Form.Item name="intervalMaxSeconds" label="发送间隔上限(秒)">
              <InputNumber min={0} max={3600} />
            </Form.Item>
            <Form.Item name="restAfterCount" label="休息触发条数">
              <InputNumber min={0} max={10000} />
            </Form.Item>
            <Form.Item name="restSeconds" label="休息时长(秒)">
              <InputNumber min={0} max={86400} />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </Card>
  );
};

export default CampaignListPage;
