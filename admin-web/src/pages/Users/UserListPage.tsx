import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Input, Select, Space, Table, Tag, Typography } from "antd";
import { userApi, type EndUser } from "../../api/services";

const UserListPage = () => {
  const [users, setUsers] = useState<EndUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const result = await userApi.list({
        search: search || undefined,
        status,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      setUsers(result.items);
      setTotal(result.total);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [page, search, status]);

  return (
    <Card>
      <div className="section-title">
        <Typography.Title level={4} style={{ margin: 0 }}>用户管理</Typography.Title>
        <Space>
          <Input.Search
            placeholder="按用户名搜索"
            allowClear
            onSearch={(value) => { setSearch(value); setPage(1); }}
            style={{ width: 220 }}
          />
          <Select
            allowClear
            placeholder="全部状态"
            value={status}
            style={{ width: 140 }}
            options={[{ value: "ACTIVE" }, { value: "DISABLED" }]}
            onChange={(value) => { setStatus(value); setPage(1); }}
          />
        </Space>
      </div>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={users}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: "用户名",
            dataIndex: "username",
            render: (name: string, row: EndUser) => <Link to={`/users/${row.id}`}>{name}</Link>,
          },
          {
            title: "状态",
            dataIndex: "status",
            render: (s: string) => <Tag color={s === "ACTIVE" ? "green" : "red"}>{s}</Tag>,
          },
          { title: "积分", dataIndex: "points_balance" },
          { title: "任务数", dataIndex: "task_count" },
          { title: "成功条数", dataIndex: "success_count" },
          { title: "暂停领取至", dataIndex: "claim_suspended_until" },
          { title: "注册时间", dataIndex: "created_at" },
        ]}
      />
    </Card>
  );
};

export default UserListPage;
