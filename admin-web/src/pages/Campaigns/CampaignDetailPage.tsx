import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Button,
  Card,
  Descriptions,
  Form,
  Image,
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
import {
  campaignApi,
  contentApi,
  type Campaign,
  type ContentVersion,
} from "../../api/services";
import { authStore } from "../../auth/authStore";

/**
 * Detail page combining campaign info + content version management.
 * Number pool management is split into NumberPoolPage to keep this page focused.
 */
const CampaignDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const { message } = AntApp.useApp();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [versions, setVersions] = useState<ContentVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();

  async function refresh() {
    if (!id) return;
    setLoading(true);
    try {
      const [c, v] = await Promise.all([campaignApi.detail(id), contentApi.list(id)]);
      setCampaign(c);
      setVersions(v);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [id]);

  async function onCreate() {
    if (!id) return;
    try {
      const values = await form.validateFields();
      await contentApi.create(id, values);
      message.success("已创建");
      setCreateOpen(false);
      form.resetFields();
      await refresh();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    }
  }

  async function toggleStatus(version: ContentVersion) {
    try {
      await contentApi.update(version.id, {
        status: version.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      });
      await refresh();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    }
  }

  const versionColumns = useMemo(
    () => [
      { title: "版本", dataIndex: "name" },
      {
        title: "图片",
        dataIndex: "image_url",
        render: (url: string) => <Image src={url} width={48} height={48} />,
      },
      { title: "文案", dataIndex: "caption", ellipsis: true },
      { title: "权重", dataIndex: "allocation_weight" },
      {
        title: "状态",
        dataIndex: "status",
        render: (s: string) => <Tag color={s === "ACTIVE" ? "green" : "default"}>{s}</Tag>,
      },
      {
        title: "操作",
        key: "actions",
        render: (_: unknown, row: ContentVersion) =>
          authStore.has("content:update") ? (
            <a onClick={() => toggleStatus(row)}>
              {row.status === "ACTIVE" ? "禁用" : "启用"}
            </a>
          ) : null,
      },
    ],
    [],
  );

  if (!campaign && !loading) return null;

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Card loading={loading}>
        <div className="section-title">
          <Typography.Title level={4} style={{ margin: 0 }}>
            {campaign?.name}
          </Typography.Title>
          <Space>
            <Link to={`/campaigns/${id}/numbers`}>
              <Button>号码池</Button>
            </Link>
          </Space>
        </div>
        {campaign && (
          <Descriptions column={3} bordered size="small">
            <Descriptions.Item label="状态"><Tag>{campaign.status}</Tag></Descriptions.Item>
            <Descriptions.Item label="语言">{campaign.language}</Descriptions.Item>
            <Descriptions.Item label="批量大小">{campaign.batch_size}</Descriptions.Item>
            <Descriptions.Item label="积分/条">{campaign.points_per_success}</Descriptions.Item>
            <Descriptions.Item label="每日额度">{campaign.daily_send_limit}</Descriptions.Item>
            <Descriptions.Item label="领取 TTL">{campaign.claim_ttl_seconds}s</Descriptions.Item>
            <Descriptions.Item label="发送间隔">
              {campaign.interval_min_seconds}s ~ {campaign.interval_max_seconds}s
            </Descriptions.Item>
            <Descriptions.Item label="休息规则">
              每 {campaign.rest_after_count} 条休息 {campaign.rest_seconds}s
            </Descriptions.Item>
            <Descriptions.Item label="描述" span={3}>{campaign.description}</Descriptions.Item>
          </Descriptions>
        )}
      </Card>

      <Card>
        <div className="section-title">
          <Typography.Title level={5} style={{ margin: 0 }}>内容版本</Typography.Title>
          {authStore.has("content:create") && (
            <Button type="primary" onClick={() => setCreateOpen(true)}>新建内容版本</Button>
          )}
        </div>
        <Table
          rowKey="id"
          dataSource={versions}
          columns={versionColumns}
          pagination={false}
        />
      </Card>

      <Modal
        title="新建内容版本"
        open={createOpen}
        onOk={onCreate}
        onCancel={() => setCreateOpen(false)}
        okText="创建"
        destroyOnClose
      >
        <Form form={form} layout="vertical" initialValues={{ allocationWeight: 1, status: "ACTIVE" }}>
          <Form.Item name="name" label="版本名" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="imageUrl" label="图片 URL" rules={[{ required: true, type: "url" }]}>
            <Input />
          </Form.Item>
          <Form.Item name="linkUrl" label="链接 URL" rules={[{ required: true, type: "url" }]}>
            <Input />
          </Form.Item>
          <Form.Item name="caption" label="文案" rules={[{ required: true }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="allocationWeight" label="分配权重">
            <InputNumber min={1} max={10000} />
          </Form.Item>
          <Form.Item name="status" label="状态">
            <Select options={[{ value: "ACTIVE" }, { value: "INACTIVE" }]} style={{ width: 140 }} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};

export default CampaignDetailPage;
