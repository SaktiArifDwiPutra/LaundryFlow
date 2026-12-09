/** @odoo-module **/

export class ApiError extends Error {
    constructor(message, { status = 0, code = "API_ERROR", data = null } = {}) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
        this.data = data;
    }
}

export class ApiClient {
    constructor({ csrfToken = "", activeDb = "", onUnauthorized = null } = {}) {
        this.csrfToken = csrfToken || "";
        this.activeDb = activeDb || "";
        this.onUnauthorized = onUnauthorized;
    }

    setCsrfToken(token) {
        if (typeof token === "string" && token.trim()) {
            this.csrfToken = token.trim();
        }
    }

    setActiveDb(db) {
        this.activeDb = typeof db === "string" ? db.trim() : "";
    }

    async request(path, { method = "GET", body = null, skipUnauthorizedHook = false } = {}) {
        const upperMethod = method.toUpperCase();
        const headers = {
            Accept: "application/json",
            "X-Requested-With": "XMLHttpRequest",
        };

        if (this.activeDb) {
            headers["X-Tenant-Db"] = this.activeDb;
            headers["X-Odoo-Database"] = this.activeDb;
        }

        if (upperMethod !== "GET" && upperMethod !== "HEAD" && upperMethod !== "OPTIONS") {
            if (this.csrfToken) {
                headers["X-CSRF-Token"] = this.csrfToken;
            }
        }

        const fetchOptions = {
            method: upperMethod,
            credentials: "same-origin",
            headers,
        };

        if (body !== null && upperMethod !== "GET" && upperMethod !== "HEAD") {
            headers["Content-Type"] = "application/json";
            fetchOptions.body = JSON.stringify(body);
        }

        let response;
        try {
            response = await fetch(path, fetchOptions);
        } catch {
            throw new ApiError(
                "Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda dan coba lagi.",
                { status: 0, code: "NETWORK_ERROR" }
            );
        }

        let json = null;
        try {
            const text = await response.text();
            json = text ? JSON.parse(text) : null;
        } catch {
            json = null;
        }

        if (response.ok && json && json.success !== false) {
            return json;
        }

        const serverMessage =
            json && typeof json.message === "string" && json.message.trim()
                ? json.message.trim()
                : "";

        if (response.status === 401) {
            if (!skipUnauthorizedHook && typeof this.onUnauthorized === "function") {
                this.onUnauthorized(serverMessage || "Sesi berakhir. Silakan masuk kembali.");
            }
            throw new ApiError(
                serverMessage || "Autentikasi diperlukan atau sesi telah berakhir.",
                { status: 401, code: "UNAUTHORIZED" }
            );
        }

        if (response.status === 403) {
            throw new ApiError(
                serverMessage || "Akses ditolak. Anda tidak memiliki izin untuk operasi ini.",
                { status: 403, code: "FORBIDDEN" }
            );
        }

        if (response.status === 404) {
            throw new ApiError(
                serverMessage || "Layanan atau data yang diminta tidak ditemukan.",
                { status: 404, code: "NOT_FOUND" }
            );
        }

        if (response.status >= 500) {
            throw new ApiError(
                "Terjadi kesalahan pada server. Silakan coba beberapa saat lagi.",
                { status: response.status, code: "SERVER_ERROR" }
            );
        }

        if (response.ok && !json) {
            throw new ApiError("Respons server tidak valid.", {
                status: response.status,
                code: "INVALID_JSON",
            });
        }

        throw new ApiError(
            serverMessage || `Permintaan gagal (HTTP ${response.status}).`,
            {
                status: response.status,
                code: response.status === 409 ? "CONFLICT" : "REQUEST_FAILED",
                data: (json && json.data) || null,
            }
        );
    }

    get(path, options = {}) {
        return this.request(path, { ...options, method: "GET" });
    }

    post(path, body = {}, options = {}) {
        return this.request(path, { ...options, method: "POST", body });
    }

    patch(path, body = {}, options = {}) {
        return this.request(path, { ...options, method: "PATCH", body });
    }

    put(path, body = {}, options = {}) {
        return this.request(path, { ...options, method: "PUT", body });
    }

    delete(path, options = {}) {
        return this.request(path, { ...options, method: "DELETE" });
    }
}

