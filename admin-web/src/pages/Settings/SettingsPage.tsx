import { useEffect, useState } from "react";
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Switch,
  Tabs,
  Typography,
  App as AntApp,
} from "antd";
import { settingsApi, type PublicSettings } from "../../api/services";
import { authStore } from "../../auth/authStore";

/**
 * Settings split into the tabs called out in plan §10.
 * We currently expose Send Policy + APK Update; Security and Evidence Signature
 * live in dedicated tabs that show their pending TODOs.
 */
const SettingsPage = () => {
  const { message } = AntApp.useApp();
  const [form] = Form.useForm();
  const [data, setData] = useState<PublicSettings | null>(null);
  const canEdit = authStore.has("settings:update");

  async function refresh() {
    const value = await settingsApi.get();
    setData(value);
    form.setFieldsValue({
      globalStopSending: value.globalStopSending,
      latestVersionCode: value.apkUpdate.latestVersionCode,
      latestVersionName: value.apkUpdate.latestVersionName,
      downloadUrl: value.apkUpdate.downloadUrl,
      releaseNotes: value.apkUpdate.releaseNotes,
      forceUpdate: value.apkUpdate.forceUpdate,
      minSupportedVersionCode: value.apkUpdate.minSupportedVersionCode,
    });
  }

  useEffect(() => { void refresh(); }, []);

  async function onSave() {
    try {
      const values = await form.validateFields();
      await settingsApi.update({
        globalStopSending: values.globalStopSending,
        apkUpdate: {
          latestVersionCode: values.latestVersionCode,
          latestVersionName: values.latestVersionName,
          downloadUrl: values.downloadUrl,
          releaseNotes: values.releaseNotes,
          forceUpdate: values.forceUpdate,
          minSupportedVersionCode: values.minSupportedVersionCode,
        },
      });
      message.success("已保存");
      await refresh();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    }
  }

  return (
    <Card>
      <Typography.Title level={4} style={{ marginTop: 0 }}>系统设置</Typography.Title>
      <Tabs
        items={[
          {
            key: "send",
            label: "发送策略",
            children: (
              <Form form={form} layout="vertical" disabled={!canEdit}>
                <Form.Item name="globalStopSending" label="全局停止发送" valuePropName="checked">
                  <Switch />
                </Form.Item>
                <Button type="primary" onClick={onSave} disabled={!canEdit}>保存</Button>
              </Form>
            ),
          },
          {
            key: "apk",
            label: "APK 更新",
            children: (
              <Form form={form} layout="vertical" disabled={!canEdit}>
                <Form.Item name="latestVersionCode" label="最新版本号"><InputNumber min={1} /></Form.Item>
                <Form.Item name="latestVersionName" label="版本名"><Input style={{ width: 240 }} /></Form.Item>
                <Form.Item name="minSupportedVersionCode" label="最低支持版本号"><InputNumber min={1} /></Form.Item>
                <Form.Item name="downloadUrl" label="下载地址"><Input /></Form.Item>
                <Form.Item name="releaseNotes" label="更新说明"><Input.TextArea rows={3} /></Form.Item>
                <Form.Item name="forceUpdate" label="强制更新" valuePropName="checked"><Switch /></Form.Item>
                <Button type="primary" onClick={onSave} disabled={!canEdit}>保存</Button>
              </Form>
            ),
          },
          {
            key: "security",
            label: "安全策略",
            children: (
              <Typography.Paragraph type="secondary">
                登录失败锁定、IP allowlist 等高级策略将随后续阶段发布。当前已经启用：
                <ul>
                  <li>登录失败连续 {5} 次锁定 15 分钟（由后端 ENV 控制）</li>
                  <li>会话默认 12 小时过期</li>
                </ul>
              </Typography.Paragraph>
            ),
          },
          {
            key: "evidence",
            label: "证据签名",
            children: (
              <Typography.Paragraph type="secondary">
                签名密钥目前由 EVIDENCE_SIGNING_SECRET 环境变量管理。Web 端的密钥轮换 UI
                将在后续阶段实现，并保证不会在前端展示明文。
              </Typography.Paragraph>
            ),
          },
        ]}
      />
      <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
        当前快照：<code>{JSON.stringify(data)}</code>
      </Typography.Paragraph>
    </Card>
  );
};

export default SettingsPage;
