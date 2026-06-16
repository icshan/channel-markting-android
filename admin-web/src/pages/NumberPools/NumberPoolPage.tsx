import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  App as AntApp,
} from "antd";
import { numberApi, type CampaignNumber, type CampaignNumberStats, type NumberImport } from "../../api/services";
import { authStore } from "../../auth/authStore";

/**
 * Number pool: import report + filterable number list.
 *
 * Each import generates a batch with accepted/duplicate/failed stats stored on
 * the server; this page renders the latest batch list and lets operators run
 * a new import (textarea, one E.164 phone per line).
 */
const NumberPoolPage = () => {
  const { id } = useParams<{ id: string }>();
  const { message } = AntApp.useApp();
  const [stats, setStats] = useState<CampaignNumberStats | null>(null);
  const [imports, setImports] = useState<NumberImport[]>([]);
  const [numbers, setNumbers] = useState<CampaignNumber[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [filterStatus, setFilterStatus] = useState<string | undefined>();
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [form] = Form.useForm();

  async function refresh() {
    if (!id) return;
    setLoading(true);
    try {
      const [importsResult, numbersResult] = await Promise.all([
        numberApi.imports(id),
        numberApi.list(id, {
          status: filterStatus,
          search: search || undefined,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
      ]);
      setStats(importsResult.stats);
      setImports(importsResult.imports);
      setNumbers(numbersResult.items);
      setTotal(numbersResult.total);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [id, page, filterStatus, search]);

  async function onImport() {
    if (!id) return;
    try {
      const values = (await form.validateFields()) as { name?: string; numbers: string };
      const lines = values.numbers
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (!lines.length) {
        message.warning("请输入至少一个号码");
        return;
      }
      const result = await numberApi.import(id, {
        name: values.name,
        source: "admin-web",
        numbers: lines.map((phone) => ({ phone, consentSource: "admin-web" })),
      });
      message.success(`导入完成：成功 ${result.accepted}，重复 ${result.duplicate}，失败 ${result.failed}`);
      setImportOpen(false);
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
          <Typography.Title level={4} style={{ margin: 0 }}>号码池</Typography.Title>
          {authStore.has("number:import") && (
            <Button type="primary" onClick={() => setImportOpen(true)}>导入号码</Button>
          )}
        </div>
        {stats && (
          <Row gutter={16}>
            <Col span={4}><Statistic title="总数" value={stats.total} /></Col>
            <Col span={4}><Statistic title="可用" value={stats.available} valueStyle={{ color: "#0f766e" }} /></Col>
            <Col span={4}><Statistic title="预占" value={stats.reserved} /></Col>
            <Col span={4}><Statistic title="已完成" value={stats.completed} /></Col>
            <Col span={4}><Statistic title="无效" value={stats.invalid} valueStyle={{ color: "#b91c1c" }} /></Col>
          </Row>
        )}
      </Card>

      <Card title="导入历史" size="small">
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={imports}
          columns={[
            { title: "批次名", dataIndex: "name" },
            { title: "来源", dataIndex: "source" },
            { title: "总数", dataIndex: "total_count" },
            { title: "成功", dataIndex: "accepted_count" },
            { title: "重复", dataIndex: "duplicate_count" },
            { title: "失败", dataIndex: "failed_count" },
            {
              title: "失败样本",
              dataIndex: "error_samples",
              render: (samples: Array<{ phone: string; error: string }>) =>
                samples?.length
                  ? `${samples[0].phone}: ${samples[0].error}` + (samples.length > 1 ? ` (+${samples.length - 1})` : "")
                  : "-",
            },
            { title: "时间", dataIndex: "created_at" },
          ]}
        />
      </Card>

      <Card>
        <Space style={{ marginBottom: 12 }}>
          <Input.Search
            placeholder="搜索号码"
            allowClear
            onSearch={(value) => { setSearch(value); setPage(1); }}
            style={{ width: 240 }}
          />
          <Button onClick={() => { setFilterStatus(undefined); setPage(1); }}>全部</Button>
          {(["AVAILABLE", "RESERVED", "COMPLETED", "INVALID"] as const).map((s) => (
            <Button
              key={s}
              type={filterStatus === s ? "primary" : "default"}
              onClick={() => { setFilterStatus(s); setPage(1); }}
            >
              {s}
            </Button>
          ))}
        </Space>
        <Table
          rowKey="id"
          loading={loading}
          dataSource={numbers}
          pagination={{
            current: page,
            pageSize,
            total,
            onChange: setPage,
            showSizeChanger: false,
          }}
          columns={[
            { title: "号码", dataIndex: "phone_e164" },
            { title: "国家", dataIndex: "country_code" },
            {
              title: "状态",
              dataIndex: "status",
              render: (s: string) => <Tag>{s}</Tag>,
            },
            { title: "无效原因", dataIndex: "invalid_reason" },
            { title: "授权来源", dataIndex: "consent_source" },
            { title: "导入时间", dataIndex: "created_at" },
          ]}
        />
      </Card>

      <Modal
        title="导入号码"
        open={importOpen}
        onOk={onImport}
        onCancel={() => setImportOpen(false)}
        okText="导入"
        width={520}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="批次名" rules={[{ required: true }]}>
            <Input placeholder="例如：2026-06-11 第一批" />
          </Form.Item>
          <Form.Item
            name="numbers"
            label="号码列表（每行一个 E.164 格式，如 +8613800000000）"
            rules={[{ required: true }]}
          >
            <Input.TextArea rows={10} placeholder="+8613800000000" />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};

export default NumberPoolPage;
