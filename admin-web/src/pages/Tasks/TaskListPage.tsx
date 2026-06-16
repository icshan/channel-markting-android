import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Select, Space, Table, Tag, Typography } from "antd";
import { taskApi, type AdminTask } from "../../api/services";

const STATUS_COLORS: Record<string, string> = {
  CLAIMED: "blue",
  RUNNING: "processing",
  PAUSED: "orange",
  COMPLETED: "green",
  EXPIRED: "default",
  STOPPED: "red",
  ABANDONED: "default",
};

const TaskListPage = () => {
  const [tasks, setTasks] = useState<AdminTask[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [status, setStatus] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const result = await taskApi.list({
        status,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      setTasks(result.items);
      setTotal(result.total);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [page, status]);

  return (
    <Card>
      <div className="section-title">
        <Typography.Title level={4} style={{ margin: 0 }}>任务管理</Typography.Title>
        <Space>
          <Select
            allowClear
            placeholder="全部状态"
            style={{ width: 160 }}
            value={status}
            onChange={(value) => { setStatus(value); setPage(1); }}
            options={[
              "CLAIMED",
              "RUNNING",
              "PAUSED",
              "COMPLETED",
              "EXPIRED",
              "STOPPED",
              "ABANDONED",
            ].map((value) => ({ value, label: value }))}
          />
          <Button onClick={() => refresh()}>刷新</Button>
        </Space>
      </div>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={tasks}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: "任务",
            dataIndex: "id",
            render: (id: string) => <Link to={`/tasks/${id}`}>{id.slice(0, 8)}…</Link>,
          },
          { title: "活动", dataIndex: "campaign_name" },
          { title: "用户", dataIndex: "user_username" },
          {
            title: "状态",
            dataIndex: "status",
            render: (s: string) => <Tag color={STATUS_COLORS[s] ?? "default"}>{s}</Tag>,
          },
          {
            title: "进度",
            render: (_: unknown, row: AdminTask) =>
              `${row.success_count}/${row.total_count} (失败 ${row.failed_count}, 无效 ${row.invalid_count})`,
          },
          { title: "心跳", dataIndex: "last_heartbeat_at" },
          { title: "过期时间", dataIndex: "expires_at" },
          { title: "创建时间", dataIndex: "created_at" },
        ]}
      />
    </Card>
  );
};

export default TaskListPage;
