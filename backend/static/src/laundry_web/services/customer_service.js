/** @odoo-module **/

import { ApiError } from "./api_client";

export class CustomerService {
    constructor(apiClient) {
        this.api = apiClient;
    }

    async searchCustomers({ q, limit = 20 } = {}) {
        const cleanQ = (q || "").trim();
        if (!cleanQ) {
            return [];
        }
        const params = new URLSearchParams();
        params.set("q", cleanQ);
        params.set("limit", String(limit));

        try {
            const res = await this.api.get(`/api/laundry/customers/search?${params.toString()}`);
            return Array.isArray(res && res.data) ? res.data : [];
        } catch (err) {
            // Backend returns HTTP 404 when search yields zero matching customers.
            if (err instanceof ApiError && err.status === 404) {
                return [];
            }
            throw err;
        }
    }

    async createCustomer({ name, phone, street = "", city = "", email = "", mobile = "" }) {
        const payload = {
            name: (name || "").trim(),
            phone: (phone || "").trim(),
        };
        if (street && street.trim()) payload.street = street.trim();
        if (city && city.trim()) payload.city = city.trim();
        if (email && email.trim()) payload.email = email.trim();
        if (mobile && mobile.trim()) payload.mobile = mobile.trim();

        return this.api.post("/api/laundry/customers", payload);
    }

    async deleteCustomer(customerId) {
        return this.api.delete(`/api/laundry/customers/delete/${customerId}`);
    }
}

