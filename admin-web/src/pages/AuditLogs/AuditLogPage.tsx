import { useEffect, useState } from "react";
import { Card, Input, Space, Table, Tag, Typography } from "antd";
import { auditApi, type AuditLog } from "../../api/services";

const AuditLogPage = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState("");
  const [resource, setResource] = useState("");

  async function refresh() {
    setLoading(true);
    try {
      const result = await auditApi.list({
        action: action || undefined,
        resourceType: resource || undefined,
        limit: 200,
      });
      setLogs(result.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [action, resource]);

  return (
    <Card>
      <div className="section-title">
        <Typography.Title level={4} style={{ margin: 0 }}>审计日志</Typography.Title>
        <Space>
          <Input.Search
            placeholder="按 action 过滤，例如 campaign.publish"
            allowClear
            onSearch={setAction}
            style={{ width: 260 }}
          />
          <Input.Search
            placeholder="按 resource_type 过滤"
            allowClear
            onSearch={setResource}
            style={{ width: 200 }}
          />
        </Space>
      </div>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={logs}
        pagination={{ pageSize: 50 }}
        columns={[
          { title: "时间", dataIndex: "created_at", width: 180 },
          { title: "管理员", dataIndex: "admin_username" },
          {
            title: "结果",
            dataIndex: "success",
            render: (s: boolean) => <Tag color={s ? "green" : "red"}>{s ? "成功" : "失败"}</Tag>,
          },
          { title: "Action", dataIndex: "action" },
          {
            title: "Resource",
            render: (_: unknown, row: AuditLog) =>
              row.resource_type ? `${row.resource_type}/${row.resource_id ?? "-"}` : "-",
          },
          { title: "IP", dataIndex: "ip_address" },
          { title: "Failure", dataIndex: "failure_reason" },
        ]}
        expandable={{
          rowExpandable: (row) => row.before_snapshot != null || row.after_snapshot != null,
          expandedRowRender: (row) => (
            <Space direction="vertical" size={4}>
              {row.before_snapshot != null && (
                <Typography.Text type="secondary">
                  Before: <code>{JSON.stringify(row.before_snapshot)}</code>
                </Typography.Text>
              )}
              {row.after_snapshot != null && (
                <Typography.Text type="secondary">
                  After: <code>{JSON.stringify(row.after_snapshot)}</code>
                </Typography.Text>
              )}
            </Space>
          ),
        }}
      />
    </Card>
  );
};

export default AuditLogPage;
