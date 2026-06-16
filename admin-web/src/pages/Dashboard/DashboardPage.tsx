import { useEffect, useState } from "react";
import { Card, Col, Row, Statistic, Typography, Space } from "antd";
import { campaignApi, taskApi, type Campaign } from "../../api/services";

/**
 * Lightweight overview: counts of campaigns by status + total active tasks.
 */
const DashboardPage = () => {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeTaskCount, setActiveTaskCount] = useState<number>(0);

  useEffect(() => {
    void (async () => {
      try {
        const [list, runningTasks] = await Promise.all([
          campaignApi.list(),
          taskApi.list({ status: "RUNNING", limit: 1, offset: 0 }),
        ]);
        setCampaigns(list);
        setActiveTaskCount(runningTasks.total);
      } catch {
        // surfaced via the underlying API client; intentionally swallowed here.
      }
    })();
  }, []);

  const total = campaigns.length;
  const active = campaigns.filter((c) => c.status === "ACTIVE").length;
  const draft = campaigns.filter((c) => c.status === "DRAFT").length;
  const paused = campaigns.filter((c) => c.status === "PAUSED").length;

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        概览
      </Typography.Title>
      <Row gutter={16}>
        <Col span={6}><Card><Statistic title="活动总数" value={total} /></Card></Col>
        <Col span={6}><Card><Statistic title="进行中" value={active} valueStyle={{ color: "#0f766e" }} /></Card></Col>
        <Col span={6}><Card><Statistic title="草稿" value={draft} /></Card></Col>
        <Col span={6}><Card><Statistic title="已暂停" value={paused} /></Card></Col>
      </Row>
      <Row gutter={16}>
        <Col span={6}>
          <Card>
            <Statistic title="正在执行的任务" value={activeTaskCount} valueStyle={{ color: "#0f766e" }} />
          </Card>
        </Col>
      </Row>
    </Space>
  );
};

export default DashboardPage;
