export function adminPageHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Channel Marketing Admin</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; background: #f6f7f9; color: #1f2933; }
    main { max-width: 980px; margin: 0 auto; padding: 24px; }
    section { background: white; border-radius: 12px; padding: 18px; margin: 14px 0; box-shadow: 0 1px 4px rgba(15, 23, 42, .08); }
    label { display: block; font-size: 13px; color: #52606d; margin-top: 10px; }
    input, textarea, select { width: 100%; box-sizing: border-box; padding: 10px; border: 1px solid #cbd2d9; border-radius: 8px; margin-top: 4px; }
    textarea { min-height: 90px; }
    button { margin-top: 12px; padding: 10px 14px; border: 0; border-radius: 8px; background: #0f766e; color: white; cursor: pointer; }
    button.secondary { background: #334e68; }
    pre { white-space: pre-wrap; background: #102a43; color: #d9e2ec; padding: 14px; border-radius: 8px; min-height: 80px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .topbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .hidden { display: none; }
    .login { max-width: 420px; margin: 12vh auto; }
    .danger { background: #b42318; }
  </style>
</head>
<body>
<main>
  <section id="loginView" class="login">
    <h1>后台登录</h1>
    <p>请输入后台访问 Token。</p>
    <label>Admin Token</label>
    <input id="loginToken" type="password" placeholder="x-admin-token" />
    <button onclick="login()">登录</button>
    <pre id="loginOutput"></pre>
  </section>

  <div id="adminView" class="hidden">
  <div class="topbar">
    <h1>Channel Marketing Admin</h1>
    <button class="danger" onclick="logout()">退出登录</button>
  </div>

  <section>
    <h2>创建活动</h2>
    <div class="grid">
      <label>名称<input id="campaignName" value="Admin Campaign" /></label>
      <label>语言<select id="language"><option>ZH</option><option>EN</option></select></label>
      <label>状态<select id="status"><option>DRAFT</option><option>ACTIVE</option><option>PAUSED</option></select></label>
      <label>每批号码数<input id="batchSize" type="number" value="20" /></label>
      <label>每条积分<input id="pointsPerSuccess" type="number" value="1" /></label>
      <label>每日额度<input id="dailySendLimit" type="number" value="200" /></label>
    </div>
    <label>描述<textarea id="description">Created from admin page.</textarea></label>
    <button onclick="createCampaign()">创建活动</button>
  </section>

  <section>
    <h2>内容版本</h2>
    <label>活动 ID<input id="contentCampaignId" /></label>
    <div class="grid">
      <label>版本名<input id="contentName" value="Version A" /></label>
      <label>图片 URL<input id="imageUrl" value="https://example.com/campaign-image.png" /></label>
      <label>链接 URL<input id="linkUrl" value="https://example.com" /></label>
      <label>权重<input id="allocationWeight" type="number" value="1" /></label>
    </div>
    <label>文案<textarea id="caption">Campaign message</textarea></label>
    <button onclick="createContentVersion()">创建内容版本</button>
    <button class="secondary" onclick="listContentVersions()">查看内容版本</button>
  </section>

  <section>
    <h2>号码导入</h2>
    <label>活动 ID<input id="numberCampaignId" /></label>
    <label>导入批次名<input id="importName" value="Manual import" /></label>
    <label>号码，每行一个<textarea id="numbers">+8801356044429</textarea></label>
    <button onclick="importNumbers()">导入号码</button>
    <button class="secondary" onclick="listNumberImports()">查看导入统计</button>
  </section>

  <section>
    <h2>系统设置</h2>
    <label><input id="globalStop" type="checkbox" style="width:auto" /> 全局停发</label>
    <div class="grid">
      <label>最新版本号<input id="latestVersionCode" type="number" value="1" /></label>
      <label>版本名<input id="latestVersionName" value="0.1.0" /></label>
      <label>APK 下载地址<input id="downloadUrl" /></label>
      <label><input id="forceUpdate" type="checkbox" style="width:auto" /> 强制更新</label>
    </div>
    <label>更新说明<textarea id="releaseNotes"></textarea></label>
    <button onclick="updateSettings()">保存设置</button>
    <button class="secondary" onclick="getSettings()">读取设置</button>
  </section>

  <section>
    <h2>结果</h2>
    <pre id="output"></pre>
  </section>
  </div>
</main>
<script>
const TOKEN_KEY = 'channelMarketingAdminToken';
const out = document.getElementById('output');
const loginOut = document.getElementById('loginOutput');
function token() { return localStorage.getItem(TOKEN_KEY) || ''; }
function showLogin(message = '') {
  document.getElementById('loginView').classList.remove('hidden');
  document.getElementById('adminView').classList.add('hidden');
  loginOut.textContent = message;
}
function showAdmin() {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('adminView').classList.remove('hidden');
}
async function login() {
  const value = document.getElementById('loginToken').value;
  localStorage.setItem(TOKEN_KEY, value);
  try {
    const res = await fetch('/admin/session', { headers: { 'x-admin-token': value } });
    if (!res.ok) throw new Error('Token 无效');
    showAdmin();
    out.textContent = '登录成功';
  } catch (error) {
    localStorage.removeItem(TOKEN_KEY);
    showLogin(error.message || '登录失败');
  }
}
function logout() {
  localStorage.removeItem(TOKEN_KEY);
  showLogin('已退出登录');
}
async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'content-type': 'application/json',
      'x-admin-token': token(),
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  out.textContent = JSON.stringify(data, null, 2);
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
function body(data) { return { method: 'POST', body: JSON.stringify(data) }; }
async function createCampaign() {
  const data = await api('/admin/campaigns', body({
    name: campaignName.value,
    description: description.value,
    language: language.value,
    status: status.value,
    batchSize: Number(batchSize.value),
    pointsPerSuccess: Number(pointsPerSuccess.value),
    claimTtlSeconds: 3600,
    dailySendLimit: Number(dailySendLimit.value)
  }));
  contentCampaignId.value = data.data.id;
  numberCampaignId.value = data.data.id;
}
async function createContentVersion() {
  await api('/admin/campaigns/' + contentCampaignId.value + '/content-versions', body({
    name: contentName.value,
    imageUrl: imageUrl.value,
    caption: caption.value,
    linkUrl: linkUrl.value,
    allocationWeight: Number(allocationWeight.value),
    status: 'ACTIVE'
  }));
}
async function listContentVersions() {
  await api('/admin/campaigns/' + contentCampaignId.value + '/content-versions');
}
async function importNumbers() {
  await api('/admin/campaigns/' + numberCampaignId.value + '/numbers/import', body({
    name: importName.value,
    source: 'admin-page',
    numbers: numbers.value.split('\\n').map(phone => phone.trim()).filter(Boolean).map(phone => ({ phone, consentSource: 'admin-page' }))
  }));
}
async function listNumberImports() {
  await api('/admin/campaigns/' + numberCampaignId.value + '/number-imports');
}
async function updateSettings() {
  await api('/admin/settings', body({
    globalStopSending: globalStop.checked,
    apkUpdate: {
      latestVersionCode: Number(latestVersionCode.value),
      latestVersionName: latestVersionName.value,
      downloadUrl: downloadUrl.value,
      releaseNotes: releaseNotes.value,
      forceUpdate: forceUpdate.checked,
      minSupportedVersionCode: 1
    }
  }));
}
async function getSettings() {
  const data = await fetch('/settings').then(r => r.json());
  out.textContent = JSON.stringify(data, null, 2);
}
async function bootstrap() {
  const saved = token();
  if (!saved) return showLogin();
  try {
    const res = await fetch('/admin/session', { headers: { 'x-admin-token': saved } });
    if (!res.ok) throw new Error('登录已失效，请重新登录');
    showAdmin();
  } catch (error) {
    localStorage.removeItem(TOKEN_KEY);
    showLogin(error.message || '请重新登录');
  }
}
bootstrap();
</script>
</body>
</html>`;
}
