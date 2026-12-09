/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, onWillUpdateProps, useState, xml } from "@odoo/owl";
import { StatusBadge } from "../components/status_badge";
import {
    ORDER_STATUS_GROUPS,
    ORDER_STATUS_GROUP_LABELS,
    ORDER_STATUS_META,
    ORDER_STATUS_ORDER,
    SERVICE_SPEED_LABELS,
    formatCurrency,
    formatDateTime,
} from "../utils/order_formatters";

const PAGE_SIZE = 20;

export class OrdersPage extends Component {
    static components = { StatusBadge };

    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <h2 class="lf-section-heading">Manajemen Pesanan</h2>
                        <p class="lf-muted-text">
                            Cari transaksi berdasarkan nomor order atau nama pelanggan, filter status, dan kelola pengerjaan.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <t t-if="hasActiveFilters">
                            <button type="button"
                                    class="lf-btn lf-btn-ghost"
                                    t-att-disabled="state.loading"
                                    t-on-click="resetFilters">
                                Reset Filter
                            </button>
                        </t>
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-att-disabled="state.loading"
                                t-on-click="loadOrders">
                            <t t-if="state.loading">Memuat...</t>
                            <t t-else="">Muat Ulang</t>
                        </button>
                        <t t-if="props.onCreateOrder">
                            <button type="button"
                                    class="lf-btn lf-btn-primary"
                                    t-on-click="() => props.onCreateOrder()">
                                + Order Baru
                            </button>
                        </t>
                    </div>
                </div>

                <form class="lf-filter-bar" t-on-submit.prevent="applySearchNow">
                    <div class="lf-filter-search">
                        <label class="lf-sr-only" for="lf-order-search">Cari pesanan</label>
                        <input id="lf-order-search"
                               type="search"
                               class="lf-input"
                               placeholder="Cari no. order, nama pelanggan, atau no. WA..."
                               t-model="state.filters.q"
                               t-on-input="onSearchInput"/>
                    </div>

                    <div class="lf-filter-select">
                        <label class="lf-sr-only" for="lf-filter-state">Status Pesanan</label>
                        <select id="lf-filter-state"
                                class="lf-input"
                                t-model="state.filters.state"
                                t-on-change="onStatusFilterChange">
                            <option value="all">Semua Status Order</option>
                            <t t-foreach="statusOptions" t-as="st" t-key="st.key">
                                <option t-att-value="st.key" t-esc="st.label"/>
                            </t>
                        </select>
                    </div>

                    <div class="lf-filter-select">
                        <label class="lf-sr-only" for="lf-filter-speed">Kecepatan Layanan</label>
                        <select id="lf-filter-speed"
                                class="lf-input"
                                t-model="state.filters.serviceSpeed"
                                t-on-change="onSpeedFilterChange">
                            <option value="all">Semua Kecepatan</option>
                            <option value="regular">Reguler</option>
                            <option value="same_day">Same Day</option>
                        </select>
                    </div>

                    <div class="lf-filter-select">
                        <label class="lf-sr-only" for="lf-filter-payment">Status Pembayaran</label>
                        <select id="lf-filter-payment"
                                class="lf-input"
                                t-model="state.filters.paymentStatus"
                                t-on-change="onPaymentFilterChange">
                            <option value="all">Semua Pembayaran</option>
                            <option value="unpaid">Belum Lunas</option>
                            <option value="partial">Bayar Sebagian</option>
                            <option value="paid">Lunas</option>
                        </select>
                    </div>
                </form>

                <t t-if="clientFilterNotice">
                    <div class="lf-inline-note" t-esc="clientFilterNotice"/>
                </t>
            </section>

            <t t-if="state.error">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.error"/>
                        <button type="button" class="lf-btn-link" t-on-click="loadOrders">
                            Coba Lagi
                        </button>
                    </div>
                </div>
            </t>

            <section class="lf-card">
                <t t-if="state.loading and !state.loadedOnce">
                    <div class="lf-skeleton lf-skeleton-md"></div>
                    <div class="lf-skeleton lf-skeleton-block"></div>
                </t>

                <t t-elif="filteredOrders.length === 0">
                    <div class="lf-empty-state">
                        <div class="lf-empty-title">Tidak ada pesanan ditemukan</div>
                        <p class="lf-empty-text">
                            <t t-if="hasActiveFilters">
                                Coba ubah kata kunci pencarian atau reset filter untuk melihat pesanan lainnya.
                            </t>
                            <t t-else="">
                                Belum ada transaksi pesanan pada toko ini.
                            </t>
                        </p>
                        <t t-if="hasActiveFilters">
                            <button type="button"
                                    class="lf-btn lf-btn-secondary"
                                    t-on-click="resetFilters">
                                Tampilkan Semua Pesanan
                            </button>
                        </t>
                    </div>
                </t>

                <t t-else="">
                    <div class="lf-table-wrap">
                        <table class="lf-table">
                            <thead>
                                <tr>
                                    <th>No. Pesanan</th>
                                    <th>Pelanggan</th>
                                    <th>Layanan</th>
                                    <th>Tanggal Order</th>
                                    <t t-if="hasEstimatedDateColumn">
                                        <th>Estimasi Selesai</th>
                                    </t>
                                    <th class="lf-text-right">Total</th>
                                    <th>Pembayaran</th>
                                    <th>Status Order</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                <t t-foreach="filteredOrders" t-as="order" t-key="order.id">
                                    <tr class="lf-row-clickable"
                                        t-on-click="() => props.onOpenOrder(order.id)">
                                        <td>
                                            <div class="lf-order-num" t-esc="order.name"/>
                                            <div class="lf-cell-sub" t-esc="formatDeliveryLabel(order)"/>
                                        </td>
                                        <td>
                                            <div class="lf-cell-primary" t-esc="order.partner_name || '-'"/>
                                            <t t-if="order.partner_phone">
                                                <div class="lf-cell-sub" t-esc="order.partner_phone"/>
                                            </t>
                                        </td>
                                        <td>
                                            <div class="lf-cell-primary" t-esc="formatSpeedLabel(order)"/>
                                            <div class="lf-cell-sub" t-esc="formatWeightAndLines(order)"/>
                                        </td>
                                        <td t-esc="formatDateTime(order.order_date)"/>
                                        <t t-if="hasEstimatedDateColumn">
                                            <td t-esc="formatDateTime(order.estimated_completion_date)"/>
                                        </t>
                                        <td class="lf-text-right">
                                            <div class="lf-cell-amount" t-esc="formatCurrency(order.total_amount)"/>
                                            <t t-if="hasAmountDue(order)">
                                                <div class="lf-cell-due" t-esc="'Sisa ' + formatCurrency(order.amount_due)"/>
                                            </t>
                                        </td>
                                        <td>
                                            <StatusBadge type="'payment'" value="order.payment_status"/>
                                        </td>
                                        <td>
                                            <StatusBadge type="'order'" value="order.state"/>
                                        </td>
                                        <td class="lf-text-right">
                                            <button type="button"
                                                    class="lf-btn lf-btn-ghost lf-btn-sm"
                                                    t-on-click.stop="() => props.onOpenOrder(order.id)">
                                                Detail
                                            </button>
                                        </td>
                                    </tr>
                                </t>
                            </tbody>
                        </table>
                    </div>
                </t>

                <t t-if="showPagination">
                    <div class="lf-pagination">
                        <div class="lf-pagination-info" t-esc="paginationLabel"/>
                        <div class="lf-pagination-actions">
                            <button type="button"
                                    class="lf-btn lf-btn-secondary lf-btn-sm"
                                    t-att-disabled="!canPrevPage or state.loading"
                                    t-on-click="prevPage">
                                ← Sebelumnya
                            </button>
                            <button type="button"
                                    class="lf-btn lf-btn-secondary lf-btn-sm"
                                    t-att-disabled="!canNextPage or state.loading"
                                    t-on-click="nextPage">
                                Berikutnya →
                            </button>
                        </div>
                    </div>
                </t>
            </section>
        </div>
    `;

    static props = {
        orderService: { type: Object },
        initialStateFilter: { type: String, optional: true },
        onOpenOrder: { type: Function },
        onCreateOrder: { type: Function, optional: true },
    };

    setup() {
        this.state = useState({
            loading: true,
            loadedOnce: false,
            error: "",
            orders: [],
            rawCount: 0,
            offset: 0,
            filters: {
                q: "",
                state: this.props.initialStateFilter || "all",
                serviceSpeed: "all",
                paymentStatus: "all",
            },
        });
        this._searchTimer = null;
        this._requestSeq = 0;
        this._destroyed = false;

        onWillStart(async () => {
            await this.loadOrders();
        });

        onWillUpdateProps(async (nextProps) => {
            const nextInitial = nextProps.initialStateFilter || "all";
            if (nextInitial !== (this.props.initialStateFilter || "all")) {
                this.state.filters.state = nextInitial;
                this.state.offset = 0;
                await this.loadOrders();
            }
        });

        onWillUnmount(() => {
            this._destroyed = true;
            if (this._searchTimer) {
                clearTimeout(this._searchTimer);
            }
        });
    }

    get statusOptions() {
        const list = [
            { key: "group:in_progress", label: ORDER_STATUS_GROUP_LABELS["group:in_progress"] },
            { key: "group:ready_all", label: ORDER_STATUS_GROUP_LABELS["group:ready_all"] },
        ];
        for (const key of ORDER_STATUS_ORDER) {
            list.push({
                key,
                label: ORDER_STATUS_META[key].label,
            });
        }
        list.push({ key: "cancelled", label: ORDER_STATUS_META.cancelled.label });
        return list;
    }

    get hasActiveFilters() {
        const f = this.state.filters;
        return Boolean(
            (f.q && f.q.trim()) ||
            f.state !== "all" ||
            f.serviceSpeed !== "all" ||
            f.paymentStatus !== "all"
        );
    }

    get isGroupStatusFilter() {
        return Boolean(ORDER_STATUS_GROUPS[this.state.filters.state]);
    }

    get clientFilterNotice() {
        const parts = [];
        if (this.isGroupStatusFilter) {
            parts.push(
                `Filter gabungan "${ORDER_STATUS_GROUP_LABELS[this.state.filters.state]}"`
            );
        }
        if (this.state.filters.paymentStatus !== "all") {
            parts.push("filter status pembayaran");
        }
        if (parts.length === 0) return "";
        return (
            `Aktif pada halaman ini (${this.filteredOrders.length} cocok dari ${this.state.orders.length} pesanan): ` +
            parts.join(" + ") +
            ". Gunakan Berikutnya / Sebelumnya untuk memeriksa halaman server lainnya."
        );
    }

    get filteredOrders() {
        const groupStates = ORDER_STATUS_GROUPS[this.state.filters.state];
        const payFilter = this.state.filters.paymentStatus;
        return this.state.orders.filter((o) => {
            if (groupStates && !groupStates.includes(o.state)) {
                return false;
            }
            if (payFilter && payFilter !== "all" && (o.payment_status || "unpaid") !== payFilter) {
                return false;
            }
            return true;
        });
    }

    get hasEstimatedDateColumn() {
        return this.state.orders.some((o) => Boolean(o.estimated_completion_date));
    }

    get showPagination() {
        return this.state.loadedOnce && (this.state.orders.length > 0 || this.state.offset > 0);
    }

    get canPrevPage() {
        return this.state.offset > 0;
    }

    get canNextPage() {
        return this.state.rawCount >= PAGE_SIZE;
    }

    get paginationLabel() {
        const page = Math.floor(this.state.offset / PAGE_SIZE) + 1;
        if (this.state.orders.length === 0) {
            return `Halaman ${page} · 0 pesanan`;
        }
        const start = this.state.offset + 1;
        const end = this.state.offset + this.state.orders.length;
        if (this.filteredOrders.length !== this.state.orders.length) {
            return `Halaman ${page} · ${this.filteredOrders.length} cocok dari ${start}–${end}`;
        }
        return `Halaman ${page} · Menampilkan ${start}–${end}`;
    }

    async loadOrders() {
        const seq = ++this._requestSeq;
        this.state.loading = true;
        this.state.error = "";
        try {
            const res = await this.props.orderService.fetchOrders({
                q: this.state.filters.q,
                state: this.state.filters.state,
                serviceSpeed: this.state.filters.serviceSpeed,
                limit: PAGE_SIZE,
                offset: this.state.offset,
            });
            if (this._destroyed || seq !== this._requestSeq) return;
            this.state.orders = res.orders;
            this.state.rawCount = res.count;
            this.state.loadedOnce = true;
        } catch (err) {
            if (this._destroyed || seq !== this._requestSeq) return;
            this.state.error = (err && err.message) || "Gagal memuat daftar pesanan.";
        } finally {
            if (!this._destroyed && seq === this._requestSeq) {
                this.state.loading = false;
            }
        }
    }

    onSearchInput(ev) {
        this.state.filters.q = ev.target.value;
        this.state.offset = 0;
        if (this._searchTimer) clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => {
            this.loadOrders();
        }, 320);
    }

    applySearchNow() {
        if (this._searchTimer) clearTimeout(this._searchTimer);
        this.state.offset = 0;
        this.loadOrders();
    }

    onStatusFilterChange(ev) {
        this.state.filters.state = ev.target.value;
        this.state.offset = 0;
        this.loadOrders();
    }

    onSpeedFilterChange(ev) {
        this.state.filters.serviceSpeed = ev.target.value;
        this.state.offset = 0;
        this.loadOrders();
    }

    onPaymentFilterChange(ev) {
        this.state.filters.paymentStatus = ev.target.value;
    }

    resetFilters() {
        if (this._searchTimer) clearTimeout(this._searchTimer);
        this.state.filters.q = "";
        this.state.filters.state = "all";
        this.state.filters.serviceSpeed = "all";
        this.state.filters.paymentStatus = "all";
        this.state.offset = 0;
        this.loadOrders();
    }

    prevPage() {
        if (!this.canPrevPage) return;
        this.state.offset = Math.max(0, this.state.offset - PAGE_SIZE);
        this.loadOrders();
    }

    nextPage() {
        if (!this.canNextPage) return;
        this.state.offset += PAGE_SIZE;
        this.loadOrders();
    }

    hasAmountDue(order) {
        return order.state !== "cancelled" && order.payment_status !== "paid" && Number(order.amount_due || 0) > 0;
    }

    formatSpeedLabel(order) {
        return SERVICE_SPEED_LABELS[order.service_speed] || order.service_speed || "Reguler";
    }

    formatWeightAndLines(order) {
        const parts = [];
        if (order.lines_count) parts.push(`${order.lines_count} item`);
        if (Number(order.weight || 0) > 0) parts.push(`${order.weight} kg`);
        return parts.join(" · ") || "-";
    }

    formatDeliveryLabel(order) {
        return order.delivery_type === "delivery" ? "Antar Kurir" : "Ambil di Tempat";
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }

    formatDateTime(val) {
        return formatDateTime(val);
    }
}

