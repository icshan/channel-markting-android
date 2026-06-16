import { observer } from "mobx-react-lite";
import { Form, Input, Button, App as AntApp, Typography } from "antd";
import { authStore } from "../../auth/authStore";

/**
 * Username + password login. Token is stored in localStorage and refreshed on
 * every page reload via /admin/auth/me.
 */
const LoginPage = observer(() => {
  const { message } = AntApp.useApp();

  async function onFinish(values: { username: string; password: string }) {
    try {
      await authStore.login(values.username, values.password);
      message.success("登录成功");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "登录失败");
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <Typography.Title level={3} style={{ marginTop: 0 }}>
          后台登录
        </Typography.Title>
        <Typography.Paragraph type="secondary">
          Channel Marketing 企业后台
        </Typography.Paragraph>
        <Form layout="vertical" onFinish={onFinish} autoComplete="off">
          <Form.Item
            name="username"
            label="账号"
            rules={[{ required: true, message: "请输入管理员账号" }]}
          >
            <Input size="large" placeholder="admin" autoFocus />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[{ required: true, message: "请输入密码" }]}
          >
            <Input.Password size="large" placeholder="********" />
          </Form.Item>
          <Form.Item>
            <Button
              type="primary"
              size="large"
              htmlType="submit"
              loading={authStore.loading}
              block
            >
              登录
            </Button>
          </Form.Item>
        </Form>
      </div>
    </div>
  );
});

export default LoginPage;
