import { makeAutoObservable, runInAction } from "mobx";
import { api, type AdminProfile } from "../api/client";
import { authApi } from "../api/services";

/**
 * Auth store.
 *
 * Holds the current admin profile and provides login / logout / refresh helpers.
 * Permission checks live here so any component can call `auth.has("campaign:create")`.
 */
class AuthStore {
  profile: AdminProfile | null = null;
  loading = false;
  initialized = false;
  error: string | null = null;

  constructor() {
    makeAutoObservable(this);
    api.setUnauthorizedHandler(() => {
      runInAction(() => {
        this.profile = null;
        this.initialized = true;
      });
    });
  }

  get isAuthenticated(): boolean {
    return !!this.profile;
  }

  has(permission: string): boolean {
    if (!this.profile) return false;
    if (this.profile.permissions.includes("*")) return true;
    return this.profile.permissions.includes(permission);
  }

  hasAny(...permissions: string[]): boolean {
    return permissions.some((p) => this.has(p));
  }

  async bootstrap(): Promise<void> {
    if (this.initialized) return;
    if (!api.getToken()) {
      runInAction(() => { this.initialized = true; });
      return;
    }
    runInAction(() => { this.loading = true; });
    try {
      const profile = await authApi.me();
      runInAction(() => { this.profile = profile; });
    } catch {
      api.clearToken();
    } finally {
      runInAction(() => {
        this.loading = false;
        this.initialized = true;
      });
    }
  }

  async login(username: string, password: string): Promise<void> {
    runInAction(() => {
      this.loading = true;
      this.error = null;
    });
    try {
      const result = await authApi.login(username, password);
      api.setToken(result.token);
      runInAction(() => { this.profile = result.admin; });
    } catch (error) {
      runInAction(() => {
        this.error = error instanceof Error ? error.message : "Login failed";
      });
      throw error;
    } finally {
      runInAction(() => { this.loading = false; });
    }
  }

  async logout(): Promise<void> {
    try {
      await authApi.logout();
    } catch {
      // ignore network errors during logout, the token is cleared anyway.
    }
    api.clearToken();
    runInAction(() => { this.profile = null; });
  }
}

export const authStore = new AuthStore();
