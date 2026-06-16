import axios, { type AxiosInstance, type AxiosRequestConfig } from "axios";

/**
 * Centralized API client.
 *
 * Responsibilities:
 *   - Inject the admin bearer token from localStorage on every request.
 *   - Unwrap the standard `{ data }` envelope so callers get a clean payload.
 *   - Surface a normalized error message via thrown Error.
 *   - On 401, clear the token and let the auth store redirect to /login.
 */

const TOKEN_STORAGE_KEY = "channelMarketingAdminToken";

export type AdminProfile = {
  id: string;
  username: string;
  displayName: string;
  roleCode: string;
  roleName: string;
  permissions: string[];
};

export type LoginResponse = {
  token: string;
  expiresAt: string;
  admin: AdminProfile;
};

class ApiClient {
  private readonly axios: AxiosInstance;
  private onUnauthorized: (() => void) | null = null;

  constructor() {
    const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api";
    this.axios = axios.create({
      baseURL,
      timeout: 20_000,
    });

    // Attach bearer token to every request when present.
    this.axios.interceptors.request.use((config) => {
      const token = this.getToken();
      if (token) {
        config.headers = config.headers ?? {};
        (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
      }
      return config;
    });

    // Normalize errors into Error("<message>") and trigger logout on 401.
    this.axios.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        if (axios.isAxiosError(error)) {
          const status = error.response?.status;
          const data = error.response?.data as { error?: string } | undefined;
          if (status === 401) {
            this.clearToken();
            this.onUnauthorized?.();
          }
          const message = data?.error ?? error.message;
          return Promise.reject(new Error(message));
        }
        return Promise.reject(error);
      },
    );
  }

  setUnauthorizedHandler(handler: () => void) {
    this.onUnauthorized = handler;
  }

  getToken(): string | null {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  }

  setToken(token: string) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  }

  clearToken() {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }

  async get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const response = await this.axios.get<{ data: T }>(url, config);
    return response.data.data;
  }

  async post<T, B = unknown>(url: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
    const response = await this.axios.post<{ data: T }>(url, body, config);
    return response.data.data;
  }

  async patch<T, B = unknown>(url: string, body?: B): Promise<T> {
    const response = await this.axios.patch<{ data: T }>(url, body);
    return response.data.data;
  }

  async delete<T>(url: string): Promise<T> {
    const response = await this.axios.delete<{ data: T }>(url);
    return response.data.data;
  }
}

export const api = new ApiClient();
