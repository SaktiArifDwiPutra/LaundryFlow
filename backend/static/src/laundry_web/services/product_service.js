/** @odoo-module **/

export class ProductService {
    constructor(apiClient) {
        this.api = apiClient;
    }

    async fetchProducts({ q = "", pricingType = "", limit = 100 } = {}) {
        const params = new URLSearchParams();
        if (q && q.trim()) params.set("q", q.trim());
        if (pricingType && pricingType !== "all") params.set("pricing_type", pricingType);
        params.set("limit", String(limit));

        const res = await this.api.get(`/api/laundry/products?${params.toString()}`);
        const products = Array.isArray(res && res.data) ? res.data : [];
        return {
            products,
            count: typeof res.count === "number" ? res.count : products.length,
        };
    }

    async updateProduct(productId, { name, price, description, active, sale_ok } = {}) {
        const payload = {};
        if (name !== undefined && name !== null) payload.name = String(name).trim();
        if (price !== undefined && price !== null && price !== "") {
            payload.price = Number(price);
        }
        if (description !== undefined && description !== null) {
            payload.description = String(description).trim();
        }
        if (typeof active === "boolean") payload.active = active;
        if (typeof sale_ok === "boolean") payload.sale_ok = sale_ok;
        return this.api.patch(`/api/laundry/products/${productId}`, payload);
    }
}

