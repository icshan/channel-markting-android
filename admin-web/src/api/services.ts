import { api, type AdminProfile, type LoginResponse } from "./client";

// Domain types shared across pages.

export type Campaign = {
  id: string;
  name: string;
  description: string;
  language: "ZH" | "EN";
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";
  batch_size: number;
  points_per_success: number;
  claim_ttl_seconds: number;
  daily_send_limit: number;
  interval_min_seconds: number;
  interval_max_seconds: number;
  rest_after_count: number;
  rest_seconds: number;
  total_numbers?: number;
  available_numbers?: number;
  completed_numbers?: number;
  active_tasks?: number;
  success_count?: number;
  created_at: string;
  updated_at: string;
};

export type ContentVersion = {
  id: string;
  campaign_id: string;
  name: string;
  image_url: string;
  caption: string;
  link_url: string;
  allocation_weight: number;
  status: "ACTIVE" | "INACTIVE";
  created_at: string;
};

export type CampaignNumberStats = {
  total: number;
  available: number;
  reserved: number;
  completed: number;
  invalid: number;
};

export type NumberImport = {
  id: string;
  campaign_id: string;
  name: string;
  source: string;
  total_count: number;
  accepted_count: number;
  duplicate_count: number;
  failed_count: number;
  error_samples: Array<{ phone: string; error: string }>;
  created_at: string;
};

export type CampaignNumber = {
  id: string;
  phone_e164: string;
  country_code: string;
  status: "AVAILABLE" | "RESERVED" | "COMPLETED" | "INVALID";
  invalid_reason: string | null;
  consent_source: string;
  consented_at: string;
  created_at: string;
  updated_at: string;
};

export type AdminTask = {
  id: string;
  campaign_id: string;
  campaign_name: string;
  user_id: string;
  user_username: string;
  status: string;
  total_count: number;
  success_count: number;
  failed_count: number;
  invalid_count: number;
  expires_at: string;
  pause_reason: string | null;
  automation_state: string | null;
  last_heartbeat_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskItem = {
  id: string;
  task_batch_id: string;
  sequence_no: number;
  status: string;
  attempt_count: number;
  failure_code: string | null;
  phone_e164: string;
  country_code: string;
  image_url: string;
  caption: string;
  link_url: string;
  sent_at: string | null;
};

export type EndUser = {
  id: string;
  username: string;
  status: "ACTIVE" | "DISABLED";
  points_balance: number;
  claim_suspended_until: string | null;
  created_at: string;
  updated_at: string;
  task_count?: number;
  success_count?: number;
};

export type PointsLedgerEntry = {
  id: string;
  entry_type: "SEND_REWARD" | "MANUAL_ADJUSTMENT" | "REVERSAL" | "PENALTY";
  amount: number;
  balance_after: number;
  task_item_id: string | null;
  description: string;
  created_at: string;
};

export type AdminUser = {
  id: string;
  username: string;
  display_name: string;
  status: "ACTIVE" | "DISABLED";
  role_id: string;
  role_code: string;
  role_name: string;
  last_login_at: string | null;
  last_login_ip: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminRole = {
  id: string;
  code: string;
  name: string;
  description: string;
  permissions: string[];
};

export type AuditLog = {
  id: string;
  admin_user_id: string | null;
  admin_username: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  before_snapshot: unknown;
  after_snapshot: unknown;
  ip_address: string | null;
  user_agent: string | null;
  success: boolean;
  failure_reason: string | null;
  created_at: string;
};

export type Paginated<T> = { items: T[]; total: number };

// ---------- Auth ----------
export const authApi = {
  login: (username: string, password: string) =>
    api.post<LoginResponse>("/admin/auth/login", { username, password }),
  me: () => api.get<AdminProfile>("/admin/auth/me"),
  logout: () => api.post<void>("/admin/auth/logout"),
};

// ---------- Campaigns ----------
export const campaignApi = {
  list: () => api.get<Campaign[]>("/admin/campaigns"),
  detail: (id: string) => api.get<Campaign>(`/admin/campaigns/${id}`),
  create: (input: Partial<Campaign>) => api.post<Campaign>("/admin/campaigns", input),
  update: (id: string, input: Partial<Campaign>) =>
    api.patch<Campaign>(`/admin/campaigns/${id}`, input),
  publish: (id: string) => api.post<Campaign>(`/admin/campaigns/${id}/publish`),
  pause: (id: string) => api.post<Campaign>(`/admin/campaigns/${id}/pause`),
  end: (id: string) => api.post<Campaign>(`/admin/campaigns/${id}/end`),
};

// ---------- Content versions ----------
export const contentApi = {
  list: (campaignId: string) =>
    api.get<ContentVersion[]>(`/admin/campaigns/${campaignId}/content-versions`),
  create: (campaignId: string, input: Partial<ContentVersion>) =>
    api.post<ContentVersion>(`/admin/campaigns/${campaignId}/content-versions`, input),
  update: (versionId: string, input: Partial<ContentVersion>) =>
    api.patch<ContentVersion>(`/admin/content-versions/${versionId}`, input),
};

// ---------- Numbers ----------
export const numberApi = {
  list: (
    campaignId: string,
    query: { status?: string; search?: string; limit?: number; offset?: number },
  ) =>
    api.get<Paginated<CampaignNumber>>(`/admin/campaigns/${campaignId}/numbers`, {
      params: query,
    }),
  imports: (campaignId: string) =>
    api.get<{ stats: CampaignNumberStats; imports: NumberImport[] }>(
      `/admin/campaigns/${campaignId}/number-imports`,
    ),
  import: (
    campaignId: string,
    input: {
      name?: string;
      source?: string;
      numbers: Array<{ phone: string; consentSource?: string; consentedAt?: string }>;
    },
  ) =>
    api.post<{
      accepted: number;
      duplicate: number;
      failed: number;
      total: number;
      importBatch: NumberImport;
    }>(`/admin/campaigns/${campaignId}/numbers/import`, input),
};

// ---------- Tasks ----------
export const taskApi = {
  list: (query: {
    campaignId?: string;
    userId?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }) => api.get<Paginated<AdminTask>>("/admin/tasks", { params: query }),
  detail: (id: string) =>
    api.get<{ task: AdminTask; items: TaskItem[] }>(`/admin/tasks/${id}`),
  stop: (id: string, reason: string) =>
    api.post<AdminTask>(`/admin/tasks/${id}/stop`, { reason }),
};

// ---------- Users ----------
export const userApi = {
  list: (query: { search?: string; status?: string; limit?: number; offset?: number }) =>
    api.get<Paginated<EndUser>>("/admin/users", { params: query }),
  detail: (id: string) => api.get<EndUser>(`/admin/users/${id}`),
  setStatus: (id: string, status: "ACTIVE" | "DISABLED") =>
    api.post<EndUser>(`/admin/users/${id}/status`, { status }),
  suspend: (id: string, until: string | null) =>
    api.post<EndUser>(`/admin/users/${id}/suspend`, { until }),
  points: (id: string, query: { limit?: number; offset?: number }) =>
    api.get<PointsLedgerEntry[]>(`/admin/users/${id}/points`, { params: query }),
  adjustPoints: (
    id: string,
    input: { amount: number; description: string; entryType?: "MANUAL_ADJUSTMENT" | "REVERSAL" },
  ) => api.post<PointsLedgerEntry>(`/admin/users/${id}/points/adjust`, input),
};

// ---------- Settings ----------
export type PublicSettings = {
  globalStopSending: boolean;
  apkUpdate: {
    latestVersionCode: number;
    latestVersionName: string;
    downloadUrl: string;
    releaseNotes: string;
    forceUpdate: boolean;
    minSupportedVersionCode: number;
  };
};

export const settingsApi = {
  get: () => api.get<PublicSettings>("/admin/settings"),
  update: (input: Partial<PublicSettings>) =>
    api.post<PublicSettings>("/admin/settings", input),
};

// ---------- Admin users ----------
export const adminUserApi = {
  list: () => api.get<AdminUser[]>("/admin/admin-users"),
  roles: () => api.get<AdminRole[]>("/admin/admin-roles"),
  create: (input: {
    username: string;
    password: string;
    displayName?: string;
    roleCode: string;
  }) => api.post<AdminUser>("/admin/admin-users", input),
  update: (
    id: string,
    input: {
      displayName?: string;
      roleCode?: string;
      status?: "ACTIVE" | "DISABLED";
      password?: string;
    },
  ) => api.patch<AdminUser>(`/admin/admin-users/${id}`, input),
};

// ---------- Audit logs ----------
export const auditApi = {
  list: (query: {
    limit?: number;
    cursor?: string;
    adminUserId?: string;
    resourceType?: string;
    resourceId?: string;
    action?: string;
  }) =>
    api.get<{ items: AuditLog[]; nextCursor: string | null }>("/admin/audit-logs", {
      params: query,
    }),
};
