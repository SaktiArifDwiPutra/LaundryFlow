/** @odoo-module **/

import { ApiClient, ApiError } from "./api_client";

export function readBootConfig() {
    try {
        const root = document.getElementById("laundryflow-root");
        const rawAttr = root && root.getAttribute("data-boot");
        const el = document.getElementById("laundryflow-boot");
        const raw = rawAttr || (el && el.textContent) || "";
        if (!raw) {
            return { basePath: "/laundry", currentDb: "", csrfToken: "" };
        }
        const parsed = JSON.parse(raw);
        return {
            basePath: typeof parsed.basePath === "string" ? parsed.basePath : "/laundry",
            currentDb: typeof parsed.currentDb === "string" ? parsed.currentDb : "",
            csrfToken: typeof parsed.csrfToken === "string" ? parsed.csrfToken : "",
        };
    } catch {
        return { basePath: "/laundry", currentDb: "", csrfToken: "" };
    }
}

export class AuthService {
    constructor(apiClient) {
        this.api = apiClient;
    }

    async fetchTenants() {
        const res = await this.api.get("/api/laundry/auth/tenants", {
            skipUnauthorizedHook: true,
        });
        const data = (res && res.data) || {};
        return {
            listDbEnabled: Boolean(res.list_db_enabled),
            tenants: Array.isArray(data.tenants) ? data.tenants : [],
            currentDb: typeof data.current_db === "string" ? data.current_db : "",
        };
    }

    async restoreSession() {
        try {
            const res = await this.api.get("/api/laundry/auth/me", {
                skipUnauthorizedHook: true,
            });
            const user = res && res.data ? res.data : null;
            if (!user) return null;
            if (user.csrf_token) {
                this.api.setCsrfToken(user.csrf_token);
            }
            if (user.db) {
                this.api.setActiveDb(user.db);
            }
            return user;
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                return null;
            }
            throw err;
        }
    }

    async login({ db, login, password }) {
        if (db) {
            this.api.setActiveDb(db);
        }
        const res = await this.api.post(
            "/api/laundry/auth/login",
            { db, login, password },
            { skipUnauthorizedHook: true }
        );
        const data = (res && res.data) || {};
        if (data.csrf_token) {
            this.api.setCsrfToken(data.csrf_token);
        }
        if (data.db) {
            this.api.setActiveDb(data.db);
        }

        // Enforce staff-only access on the web operational application.
        if (data.is_portal || data.is_internal === false) {
            try {
                await this.logout();
            } catch {
                // Ignore cleanup error before surfacing access denial.
            }
            throw new ApiError(
                "Akses ditolak: Akun portal/pelanggan tidak diizinkan mengakses aplikasi operasional staf.",
                { status: 403, code: "FORBIDDEN" }
            );
        }

        // Always refresh /auth/me when csrf_token wasn't returned or role metadata is absent,
        // ensuring we hold the post-rotation CSRF token bound to the HttpOnly cookie.
        if (!data.csrf_token || typeof data.is_internal !== "boolean") {
            const restored = await this.restoreSession();
            if (restored) {
                return restored;
            }
        }
        return data;
    }

    async logout() {
        try {
            await this.api.post(
                "/api/laundry/auth/logout",
                {},
                { skipUnauthorizedHook: true }
            );
        } finally {
            this.api.setActiveDb("");
        }
    }
}

export function createAuthContext(onUnauthorized) {
    const boot = readBootConfig();
    const api = new ApiClient({
        csrfToken: boot.csrfToken,
        activeDb: boot.currentDb,
        onUnauthorized,
    });
    const auth = new AuthService(api);
    return { boot, api, auth };
}

