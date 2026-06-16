import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Button,
  Card,
  Descriptions,
  Input,
  Space,
  Table,
  Tag,
  Typography,
  App as AntApp,
} from "antd";
import { taskApi, type AdminTask, type TaskItem } from "../../api/services";
import { authStore } from "../../auth/authStore";

const TaskDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const { message, modal } = AntApp.useApp();
  const [task, setTask] = useState<AdminTask | null>(null);
  const [items, setItems] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(false);

  async function refresh() {
    if (!id) return;
    setLoading(true);
    try {
      const result = await taskApi.detail(id);
      setTask(result.task);
      setItems(result.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [id]);

  function onStop() {
    if (!id) return;
    let reason = "ADMIN_STOP";
    modal.confirm({
      title: "停止任务并释放剩余号码？",
      content: (
        <div style={{ marginTop: 8 }}>
          <Input
            placeholder="原因（可选）"
            defaultValue={reason}
            onChange={(event) => { reason = event.target.value || "ADMIN_STOP"; }}
          />
        </div>
      ),
      onOk: async () => {
        try {
          await taskApi.stop(id, reason);
          message.success("已停止");
          await refresh();
        } catch (error) {
          if (error instanceof Error) message.error(error.message);
        }
      },
    });
  }

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Card loading={loading}>
        <div className="section-title">
          <Typography.Title level={4} style={{ margin: 0 }}>任务详情</Typography.Title>
          {authStore.has("task:stop") && task &&
            !["COMPLETED", "STOPPED", "EXPIRED", "ABANDONED"].includes(task.status) && (
              <Button danger onClick={onStop}>停止任务</Button>
            )}
        </div>
        {task && (
          <Descriptions column={2} bordered size="small">
            <Descriptions.Item label="ID">{task.id}</Descriptions.Item>
            <Descriptions.Item label="状态"><Tag>{task.status}</Tag></Descriptions.Item>
            <Descriptions.Item label="活动">{task.campaign_name}</Descriptions.Item>
            <Descriptions.Item label="用户">{task.user_username}</Descriptions.Item>
            <Descriptions.Item label="进度">
              成功 {task.success_count} / 失败 {task.failed_count} / 无效 {task.invalid_count} / 总数 {task.total_count}
            </Descriptions.Item>
            <Descriptions.Item label="自动化状态">{task.automation_state ?? "-"}</Descriptions.Item>
            <Descriptions.Item label="心跳">{task.last_heartbeat_at ?? "-"}</Descriptions.Item>
            <Descriptions.Item label="过期时间">{task.expires_at}</Descriptions.Item>
            <Descriptions.Item label="暂停原因">{task.pause_reason ?? "-"}</Descriptions.Item>
          </Descriptions>
        )}
      </Card>

      <Card title="任务条目" size="small">
        <Table
          rowKey="id"
          dataSource={items}
          pagination={{ pageSize: 50 }}
          columns={[
            { title: "#", dataIndex: "sequence_no", width: 60 },
            { title: "号码", dataIndex: "phone_e164" },
            {
              title: "状态",
              dataIndex: "status",
              render: (s: string) => <Tag>{s}</Tag>,
            },
            { title: "尝试次数", dataIndex: "attempt_count" },
            { title: "失败码", dataIndex: "failure_code" },
            { title: "发送时间", dataIndex: "sent_at" },
          ]}
        />
      </Card>
    </Space>
  );
};

export default TaskDetailPage;
