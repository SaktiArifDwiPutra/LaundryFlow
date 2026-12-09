/** @odoo-module **/

import { ORDER_STATUS_ORDER, isOrderToday } from "../utils/order_formatters";

const IN_PROGRESS_STATES = new Set(["received", "washing", "drying", "ironing"]);
const READY_STATES = new Set(["ready", "out_for_delivery"]);

export class OrderService {
    constructor(apiClient) {
        this.api = apiClient;
    }

    async fetchOrders({ q = "", state = "", serviceSpeed = "", limit = 20, offset = 0 } = {}) {
        const params = new URLSearchParams();
        if (q && q.trim()) params.set("q", q.trim());
        if (state && state !== "all" && !String(state).startsWith("group:")) {
            params.set("state", state);
        }
        if (serviceSpeed && serviceSpeed !== "all") params.set("service_speed", serviceSpeed);
        params.set("limit", String(limit));
        params.set("offset", String(offset));

        const res = await this.api.get(`/api/laundry/orders?${params.toString()}`);
        const orders = Array.isArray(res && res.data) ? res.data : [];
        return {
            orders,
            count: typeof res.count === "number" ? res.count : orders.length,
            limit,
            offset,
        };
    }

    async fetchDashboardSummary() {
        // Backend GET /api/laundry/orders supports max limit=100 ordered by order_date desc.
        const res = await this.fetchOrders({ limit: 100, offset: 0 });
        const orders = res.orders;

        const statusCounts = {};
        for (const st of ORDER_STATUS_ORDER) {
            statusCounts[st] = 0;
        }
        statusCounts.cancelled = 0;

        let totalToday = 0;
        let todayCancelled = 0;
        let inProgress = 0;
        let readyForCollection = 0;
        let completedToday = 0;
        let outstandingAmount = 0;
        let outstandingCount = 0;

        for (const order of orders) {
            const st = order.state || "";
            if (Object.prototype.hasOwnProperty.call(statusCounts, st)) {
                statusCounts[st] += 1;
            } else {
                statusCounts[st] = (statusCounts[st] || 0) + 1;
            }

            const today = isOrderToday(order.order_date);
            if (today) {
                if (st === "cancelled") {
                    todayCancelled += 1;
                } else {
                    totalToday += 1;
                }
                if (st === "completed") {
                    completedToday += 1;
                }
            }

            if (IN_PROGRESS_STATES.has(st)) {
                inProgress += 1;
            }
            if (READY_STATES.has(st)) {
                readyForCollection += 1;
            }
            if (st !== "cancelled") {
                const due = Number(order.amount_due || 0);
                if (due > 0 && order.payment_status !== "paid") {
                    outstandingAmount += due;
                    outstandingCount += 1;
                }
            }
        }

        return {
            summary: {
                totalToday,
                todayCancelled,
                inProgress,
                readyForCollection,
                completedToday,
                outstandingAmount,
                outstandingCount,
                sampleSize: orders.length,
                reachedBackendPageLimit: orders.length >= 100,
            },
            statusCounts,
            recentOrders: orders.slice(0, 8),
        };
    }

    async fetchOrderDetail(orderId) {
        const res = await this.api.get(`/api/laundry/orders/${orderId}`);
        return (res && res.data) || null;
    }

    async fetchOrderInvoice(orderId) {
        const res = await this.api.get(`/api/laundry/orders/${orderId}/invoice`);
        return (res && res.data) || null;
    }

    async fetchServiceSpeeds() {
        const res = await this.api.get("/api/laundry/service-speeds");
        return Array.isArray(res && res.data) ? res.data : [];
    }

    async createOrder(payload) {
        return this.api.post("/api/laundry/orders", payload);
    }

    async updateOrderStatus(orderId, targetStatus) {
        const res = await this.api.patch(`/api/laundry/orders/${orderId}/status`, {
            to: targetStatus,
        });
        return res;
    }

    async recordPayment(orderId, { payment_method, amount_paid, reference, notes }) {
        const payload = { payment_method };
        if (amount_paid !== null && amount_paid !== undefined && amount_paid !== "") {
            payload.amount_paid = Number(amount_paid);
        }
        if (reference && reference.trim()) {
            payload.reference = reference.trim();
        }
        if (notes && notes.trim()) {
            payload.notes = notes.trim();
        }
        return this.api.post(`/api/laundry/orders/${orderId}/payment`, payload);
    }

    async updateDelivery(orderId, { delivery_type, delivery_address, delivery_fee, notes }) {
        const payload = {};
        if (delivery_type) payload.delivery_type = delivery_type;
        if (delivery_address !== undefined) payload.delivery_address = delivery_address;
        if (delivery_fee !== undefined && delivery_fee !== "") {
            payload.delivery_fee = Number(delivery_fee);
        }
        if (notes !== undefined) payload.notes = notes;
        return this.api.patch(`/api/laundry/orders/${orderId}/delivery`, payload);
    }

    async fetchWhatsappStatus(orderId) {
        const res = await this.api.get(`/api/laundry/orders/${orderId}/whatsapp-status`);
        return (res && res.data) || null;
    }

    async previewWhatsapp(orderId, { template = "invoice", custom_message = "", phone = "" } = {}) {
        const params = new URLSearchParams();
        if (template) params.set("template", template);
        if (custom_message && custom_message.trim()) {
            params.set("custom_message", custom_message.trim());
        }
        if (phone && phone.trim()) {
            params.set("phone", phone.trim());
        }
        const res = await this.api.get(
            `/api/laundry/orders/${orderId}/whatsapp-preview?${params.toString()}`
        );
        return (res && res.data) || null;
    }

    async sendWhatsapp(orderId, { template = "invoice", custom_message = "", phone = "", send_immediate = true } = {}) {
        const payload = { template, send_immediate };
        if (custom_message && custom_message.trim()) {
            payload.custom_message = custom_message.trim();
        }
        if (phone && phone.trim()) {
            payload.phone = phone.trim();
        }
        return this.api.post(`/api/laundry/orders/${orderId}/send-whatsapp`, payload);
    }
}

