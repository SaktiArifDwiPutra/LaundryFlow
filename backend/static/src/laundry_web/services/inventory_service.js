/** @odoo-module **/

export class InventoryService {
    constructor(apiClient) {
        this.api = apiClient;
    }

    async fetchInventoryList() {
        const res = await this.api.get("/api/laundry/inventory");
        return Array.isArray(res && res.data) ? res.data : [];
    }

    async fetchInventoryDetail(productId) {
        const id = Number(productId);
        if (!Number.isFinite(id) || id <= 0) {
            throw new Error("ID bahan laundry tidak valid.");
        }
        const res = await this.api.get(`/api/laundry/inventory/${id}`);
        return (res && res.data) || null;
    }
}

