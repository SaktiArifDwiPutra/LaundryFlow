/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, useState, xml } from "@odoo/owl";
import { StatusBadge } from "../components/status_badge";
import {
    ORDER_STATUS_ORDER,
    SERVICE_SPEED_LABELS,
    formatCurrency,
    formatDateTime,
    getOrderStatusMeta,
} from "../utils/order_formatters";

export class DashboardPage extends Component {
    static components = { StatusBadge };

    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <div class="lf-eyebrow" t-esc="todayFormatted"/>
                        <h2 class="lf-section-heading">
                            Ringkasan Operasional, <t t-esc="userDisplayName"/>
                        </h2>
                        <p class="lf-muted-text">
                            Pantau antrean cucian harian, status pengerjaan, dan tagihan kasir pada
                            <strong t-esc="tenantDisplay"/>.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-att-disabled="state.loading"
                                t-on-click="loadDashboard">
                            <t t-if="state.loading">Memuat...</t>
                            <t t-else="">Muat Ulang</t>
                        </button>
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-on-click="() => props.onNavigateOrders({})">
                            Lihat Pesanan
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
            </section>

            <t t-if="state.error">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.error"/>
                        <button type="button" class="lf-btn-link" t-on-click="loadDashboard">
                            Coba Lagi
                        </button>
                    </div>
                </div>
            </t>

            <t t-if="state.loading and !state.loadedOnce">
                <div class="lf-kpi-grid">
                    <t t-foreach="[1, 2, 3, 4, 5]" t-as="sk" t-key="sk">
                        <div class="lf-kpi-card lf-skeleton-card">
                            <div class="lf-skeleton lf-skeleton-sm"></div>
                            <div class="lf-skeleton lf-skeleton-lg"></div>
                            <div class="lf-skeleton lf-skeleton-xs"></div>
                        </div>
                    </t>
                </div>
                <section class="lf-card">
                    <div class="lf-skeleton lf-skeleton-md"></div>
                    <div class="lf-skeleton lf-skeleton-block"></div>
                </section>
            </t>

            <t t-else="">
                <div class="lf-kpi-grid">
                    <div class="lf-kpi-card lf-kpi-blue">
                        <div class="lf-kpi-label">Pesanan Hari Ini</div>
                        <div class="lf-kpi-value" t-esc="state.summary.totalToday"/>
                        <div class="lf-kpi-sub" t-esc="todaySubtext"/>
                    </div>

                    <button type="button"
                            class="lf-kpi-card lf-kpi-indigo lf-kpi-interactive"
                            t-on-click="() => props.onNavigateOrders({ state: 'group:in_progress' })">
                        <div class="lf-kpi-label">Sedang Diproses</div>
                        <div class="lf-kpi-value" t-esc="state.summary.inProgress"/>
                        <div class="lf-kpi-sub">Diterima, cuci, kering, setrika</div>
                    </button>

                    <button type="button"
                            class="lf-kpi-card lf-kpi-teal lf-kpi-interactive"
                            t-on-click="() => props.onNavigateOrders({ state: 'group:ready_all' })">
                        <div class="lf-kpi-label">Siap Diambil / Diantar</div>
                        <div class="lf-kpi-value" t-esc="state.summary.readyForCollection"/>
                        <div class="lf-kpi-sub">Ready &amp; dalam pengiriman</div>
                    </button>

                    <button type="button"
                            class="lf-kpi-card lf-kpi-green lf-kpi-interactive"
                            t-on-click="() => props.onNavigateOrders({ state: 'completed' })">
                        <div class="lf-kpi-label">Selesai Hari Ini</div>
                        <div class="lf-kpi-value" t-esc="state.summary.completedToday"/>
                        <div class="lf-kpi-sub">Transaksi tuntas hari ini</div>
                    </button>

                    <div class="lf-kpi-card lf-kpi-orange">
                        <div class="lf-kpi-label">Tagihan Belum Lunas</div>
                        <div class="lf-kpi-value lf-kpi-currency" t-esc="formatCurrency(state.summary.outstandingAmount)"/>
                        <div class="lf-kpi-sub" t-esc="outstandingSubtext"/>
                    </div>
                </div>

                <t t-if="state.summary.reachedBackendPageLimit">
                    <div class="lf-inline-note">
                        Catatan: Ringkasan dashboard dihitung dari 100 pesanan terbaru sesuai batas maksimum per halaman pada API saat ini.
                    </div>
                </t>

                <section class="lf-card">
                    <div class="lf-section-head">
                        <div>
                            <h3 class="lf-section-title">Distribusi Status Pesanan</h3>
                            <p class="lf-section-sub">Klik status untuk memfilter daftar pesanan</p>
                        </div>
                        <span class="lf-muted-badge" t-esc="sampleLabel"/>
                    </div>

                    <div class="lf-status-overview-grid">
                        <t t-foreach="overviewStages" t-as="stage" t-key="stage.key">
                            <button type="button"
                                    class="lf-stage-card"
                                    t-on-click="() => props.onNavigateOrders({ state: stage.key })">
                                <div class="lf-stage-top">
                                    <span class="lf-stage-name" t-esc="stage.label"/>
                                    <span class="lf-stage-count" t-esc="stage.count"/>
                                </div>
                                <div class="lf-stage-bar-track">
                                    <div class="lf-stage-bar-fill"
                                         t-att-class="'lf-tone-' + stage.tone"
                                         t-att-style="'width: ' + stage.percent + '%'"/>
                                </div>
                            </button>
                        </t>
                    </div>
                </section>

                <section class="lf-card">
                    <div class="lf-section-head">
                        <div>
                            <h3 class="lf-section-title">Pesanan Terbaru</h3>
                            <p class="lf-section-sub">Klik baris pesanan untuk melihat detail &amp; aksi operasional</p>
                        </div>
                        <button type="button"
                                class="lf-btn lf-btn-ghost lf-btn-sm"
                                t-on-click="() => props.onNavigateOrders({})">
                            Lihat Semua →
                        </button>
                    </div>

                    <t t-if="state.recentOrders.length === 0">
                        <div class="lf-empty-state">
                            <div class="lf-empty-title">Belum ada data pesanan</div>
                            <p class="lf-empty-text">
                                Pesanan yang masuk dari kasir atau aplikasi mobile akan tampil otomatis di sini.
                            </p>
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
                                        <th class="lf-text-right">Total</th>
                                        <th>Status</th>
                                        <th>Pembayaran</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <t t-foreach="state.recentOrders" t-as="order" t-key="order.id">
                                        <tr class="lf-row-clickable"
                                            t-on-click="() => props.onOpenOrder(order.id)">
                                            <td>
                                                <div class="lf-order-num" t-esc="order.name"/>
                                            </td>
                                            <td>
                                                <div class="lf-cell-primary" t-esc="order.partner_name || '-'"/>
                                                <t t-if="order.partner_phone">
                                                    <div class="lf-cell-sub" t-esc="order.partner_phone"/>
                                                </t>
                                            </td>
                                            <td>
                                                <div class="lf-cell-primary" t-esc="formatServiceSummary(order)"/>
                                                <div class="lf-cell-sub" t-esc="formatDeliveryBadge(order)"/>
                                            </td>
                                            <td t-esc="formatDateTime(order.order_date)"/>
                                            <td class="lf-text-right lf-cell-amount" t-esc="formatCurrency(order.total_amount)"/>
                                            <td>
                                                <StatusBadge type="'order'" value="order.state"/>
                                            </td>
                                            <td>
                                                <StatusBadge type="'payment'" value="order.payment_status"/>
                                            </td>
                                        </tr>
                                    </t>
                                </tbody>
                            </table>
                        </div>
                    </t>
                </section>
            </t>
        </div>
    `;

    static props = {
        user: { type: Object },
        orderService: { type: Object },
        onNavigateOrders: { type: Function },
        onOpenOrder: { type: Function },
        onCreateOrder: { type: Function, optional: true },
    };

    setup() {
        this.state = useState({
            loading: true,
            loadedOnce: false,
            error: "",
            summary: {
                totalToday: 0,
                todayCancelled: 0,
                inProgress: 0,
                readyForCollection: 0,
                completedToday: 0,
                outstandingAmount: 0,
                outstandingCount: 0,
                sampleSize: 0,
                reachedBackendPageLimit: false,
            },
            statusCounts: {},
            recentOrders: [],
        });

        this._destroyed = false;
        this._loadSeq = 0;

        onWillStart(async () => {
            await this.loadDashboard();
        });

        onWillUnmount(() => {
            this._destroyed = true;
        });
    }

    async loadDashboard() {
        const seq = ++this._loadSeq;
        this.state.loading = true;
        this.state.error = "";
        try {
            const data = await this.props.orderService.fetchDashboardSummary();
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.summary = data.summary;
            this.state.statusCounts = data.statusCounts;
            this.state.recentOrders = data.recentOrders;
            this.state.loadedOnce = true;
        } catch (err) {
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.error = (err && err.message) || "Gagal memuat data dashboard.";
        } finally {
            if (!this._destroyed && seq === this._loadSeq) {
                this.state.loading = false;
            }
        }
    }

    get userDisplayName() {
        const u = this.props.user || {};
        return u.name || u.username || "Staf";
    }

    get tenantDisplay() {
        const u = this.props.user || {};
        return u.store_label || u.company_name || u.db || "-";
    }

    get todayFormatted() {
        return new Date().toLocaleDateString("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
        });
    }

    get todaySubtext() {
        if (this.state.summary.todayCancelled > 0) {
            return `${this.state.summary.todayCancelled} dibatalkan hari ini`;
        }
        return "Order aktif tanggal hari ini";
    }

    get outstandingSubtext() {
        const cnt = this.state.summary.outstandingCount || 0;
        if (cnt === 0) return "Semua order terpantau lunas";
        return `${cnt} pesanan belum lunas`;
    }

    get sampleLabel() {
        return `${this.state.summary.sampleSize || 0} pesanan dimuat`;
    }

    get overviewStages() {
        const total = Math.max(1, this.state.summary.sampleSize || 0);
        const allStages = [...ORDER_STATUS_ORDER, "cancelled"];
        return allStages.map((key) => {
            const meta = getOrderStatusMeta(key);
            const count = this.state.statusCounts[key] || 0;
            const percent = count === 0 ? 0 : Math.max(8, Math.round((count / total) * 100));
            return {
                key,
                label: meta.shortLabel,
                tone: meta.tone,
                count,
                percent,
            };
        });
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }

    formatDateTime(val) {
        return formatDateTime(val);
    }

    formatServiceSummary(order) {
        const speed = SERVICE_SPEED_LABELS[order.service_speed] || order.service_speed || "Reguler";
        const count = order.lines_count || 0;
        return count > 0 ? `${speed} · ${count} layanan` : speed;
    }

    formatDeliveryBadge(order) {
        return order.delivery_type === "delivery" ? "Antar Kurir" : "Ambil di Tempat";
    }
}

