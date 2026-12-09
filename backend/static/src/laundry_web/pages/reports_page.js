/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, useState, xml } from "@odoo/owl";
import { StatusBadge } from "../components/status_badge";
import {
    PAYMENT_METHOD_LABELS,
    computeOrderReportAnalytics,
    filterOrdersForReport,
    formatCurrency,
    formatDateTime,
    formatOrdersCsv,
    getTodayLocalIsoDate,
} from "../utils/order_formatters";

export const REPORT_ORDER_FETCH_LIMIT = 100;

export class ReportsPage extends Component {
    static components = { StatusBadge };

    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <h2 class="lf-section-heading">Laporan &amp; Analitik Transaksi</h2>
                        <p class="lf-muted-text">
                            Ringkasan omzet, penerimaan kasir per metode pembayaran, piutang, dan ekspor CSV dari transaksi pesanan.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-att-disabled="filteredOrders.length === 0"
                                t-on-click="exportCsv">
                            Unduh CSV
                        </button>
                        <button type="button"
                                class="lf-btn lf-btn-primary"
                                t-att-disabled="state.loading"
                                t-on-click="loadReportOrders">
                            <t t-if="state.loading">Memuat...</t>
                            <t t-else="">Muat Ulang</t>
                        </button>
                    </div>
                </div>

                <div class="lf-report-filter-bar">
                    <div class="lf-field">
                        <label class="lf-label" for="lf-rep-range">Periode Analitik</label>
                        <select id="lf-rep-range"
                                class="lf-input"
                                t-model="state.filters.range">
                            <option value="today">Hari Ini</option>
                            <option value="7d">7 Hari Terakhir</option>
                            <option value="30d">30 Hari Terakhir</option>
                            <option value="all">Semua Pesanan Termuat</option>
                            <option value="custom">Rentang Tanggal Custom</option>
                        </select>
                    </div>
                    <t t-if="state.filters.range === 'custom'">
                        <div class="lf-field">
                            <label class="lf-label" for="lf-rep-from">Dari Tanggal</label>
                            <input id="lf-rep-from"
                                   type="date"
                                   class="lf-input"
                                   t-model="state.filters.dateFrom"/>
                        </div>
                        <div class="lf-field">
                            <label class="lf-label" for="lf-rep-to">Sampai Tanggal</label>
                            <input id="lf-rep-to"
                                   type="date"
                                   class="lf-input"
                                   t-model="state.filters.dateTo"/>
                        </div>
                    </t>
                </div>

                <t t-if="isCustomRangeInvalid">
                    <div class="lf-inline-note" role="alert" style="margin-top: 10px;">
                        Tanggal mulai lebih besar daripada tanggal akhir. Sesuaikan rentang tanggal agar transaksi dapat ditampilkan.
                    </div>
                </t>
            </section>

            <t t-if="state.error">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.error"/>
                        <button type="button" class="lf-btn-link" t-on-click="loadReportOrders">Coba Lagi</button>
                    </div>
                </div>
            </t>

            <div class="lf-inline-note" role="status">
                <t t-if="isSampleTruncated">
                    Menampilkan analitik dari <strong>100 pesanan terbaru</strong> (batas maksimum per halaman endpoint
                    <code class="lf-code-inline">GET /api/laundry/orders</code>). Pesanan yang lebih lama belum tercakup.
                </t>
                <t t-else="">
                    Analitik dihitung langsung dari <strong><t t-esc="state.orders.length"/> pesanan</strong> pada tenant aktif.
                </t>
                Pengiriman otomatis Laporan Pemasukan Owner via Email/WhatsApp dikelola dari menu Konfigurasi di Odoo Backend.
            </div>

            <t t-if="state.loading and !state.loadedOnce">
                <div class="lf-kpi-grid">
                    <t t-foreach="[1, 2, 3, 4]" t-as="sk" t-key="sk">
                        <div class="lf-kpi-card lf-skeleton-card">
                            <div class="lf-skeleton lf-skeleton-sm"></div>
                            <div class="lf-skeleton lf-skeleton-lg"></div>
                            <div class="lf-skeleton lf-skeleton-xs"></div>
                        </div>
                    </t>
                </div>
                <section class="lf-card">
                    <div class="lf-skeleton lf-skeleton-block"></div>
                </section>
            </t>

            <t t-else="">
                <div class="lf-kpi-grid">
                    <div class="lf-kpi-card lf-kpi-blue">
                        <div class="lf-kpi-label">Total Omzet Aktif</div>
                        <div class="lf-kpi-value lf-kpi-currency" t-esc="formatCurrency(analytics.totalRevenue)"/>
                        <div class="lf-kpi-sub">
                            <t t-esc="analytics.activeOrdersCount"/> order aktif ·
                            <t t-esc="analytics.cancelledOrdersCount"/> dibatalkan
                        </div>
                    </div>

                    <div class="lf-kpi-card lf-kpi-green">
                        <div class="lf-kpi-label">Pemasukan Diterima</div>
                        <div class="lf-kpi-value lf-kpi-currency" t-esc="formatCurrency(analytics.totalPaidAmount)"/>
                        <div class="lf-kpi-sub">
                            <t t-esc="analytics.paidOrdersCount"/> lunas ·
                            <t t-esc="analytics.partialOrdersCount"/> bayar sebagian
                        </div>
                    </div>

                    <div class="lf-kpi-card lf-kpi-orange">
                        <div class="lf-kpi-label">Sisa Piutang / Belum Lunas</div>
                        <div class="lf-kpi-value lf-kpi-currency" t-esc="formatCurrency(analytics.totalUnpaidAmount)"/>
                        <div class="lf-kpi-sub">
                            <t t-esc="analytics.unpaidOrdersCount"/> belum bayar
                        </div>
                    </div>

                    <div class="lf-kpi-card lf-kpi-teal">
                        <div class="lf-kpi-label">Rata-rata Nilai Order</div>
                        <div class="lf-kpi-value lf-kpi-currency" t-esc="formatCurrency(averageOrderValue)"/>
                        <div class="lf-kpi-sub">Dari pesanan non-batal pada periode dipilih</div>
                    </div>
                </div>

                <div class="lf-detail-two-col">
                    <section class="lf-card">
                        <div class="lf-section-head">
                            <div>
                                <h3 class="lf-section-title">Pemasukan per Metode Pembayaran</h3>
                                <p class="lf-section-sub">Berdasarkan nominal diterima pada order aktif periode terpilih</p>
                            </div>
                        </div>

                        <div class="lf-breakdown-list">
                            <t t-foreach="paymentMethodRows" t-as="row" t-key="row.key">
                                <div class="lf-breakdown-item">
                                    <div class="lf-stage-top">
                                        <span class="lf-stage-name" t-esc="row.label"/>
                                        <span class="lf-stage-count" t-esc="formatCurrency(row.amount)"/>
                                    </div>
                                    <div class="lf-stage-bar-track">
                                        <div class="lf-stage-bar-fill"
                                             t-att-class="'lf-tone-' + row.tone"
                                             t-att-style="'width: ' + row.percent + '%'"/>
                                    </div>
                                </div>
                            </t>
                        </div>
                    </section>

                    <section class="lf-card">
                        <div class="lf-section-head">
                            <div>
                                <h3 class="lf-section-title">Komposisi Layanan &amp; Pengantaran</h3>
                                <p class="lf-section-sub">Volume dan nilai omzet berdasarkan kecepatan &amp; metode ambil</p>
                            </div>
                        </div>

                        <dl class="lf-kv-grid">
                            <div class="lf-kv-item">
                                <dt>Kecepatan Reguler</dt>
                                <dd>
                                    <t t-esc="analytics.bySpeed.regular.count"/> order
                                    (<t t-esc="formatCurrency(analytics.bySpeed.regular.amount)"/>)
                                </dd>
                            </div>
                            <div class="lf-kv-item">
                                <dt>Same Day Service</dt>
                                <dd>
                                    <t t-esc="analytics.bySpeed.same_day.count"/> order
                                    (<t t-esc="formatCurrency(analytics.bySpeed.same_day.amount)"/>)
                                </dd>
                            </div>
                            <div class="lf-kv-item">
                                <dt>Ambil di Tempat (Pickup)</dt>
                                <dd>
                                    <t t-esc="analytics.byDelivery.pickup.count"/> order
                                    (<t t-esc="formatCurrency(analytics.byDelivery.pickup.amount)"/>)
                                </dd>
                            </div>
                            <div class="lf-kv-item">
                                <dt>Antar Kurir (Delivery)</dt>
                                <dd>
                                    <t t-esc="analytics.byDelivery.delivery.count"/> order
                                    (<t t-esc="formatCurrency(analytics.byDelivery.delivery.amount)"/>)
                                </dd>
                            </div>
                        </dl>
                    </section>
                </div>

                <section class="lf-card">
                    <div class="lf-section-head">
                        <div>
                            <h3 class="lf-section-title">Rincian Transaksi Periode Terpilih</h3>
                            <p class="lf-section-sub">Klik baris pesanan untuk membuka detail pembayaran &amp; status</p>
                        </div>
                        <span class="lf-muted-badge" t-esc="filteredOrders.length + ' transaksi'"/>
                    </div>

                    <t t-if="filteredOrders.length === 0">
                        <div class="lf-empty-state">
                            <div class="lf-empty-title">Tidak ada transaksi pada periode ini</div>
                            <p class="lf-empty-text">
                                Coba ubah periode ke "30 Hari Terakhir" atau "Semua Pesanan Termuat".
                            </p>
                        </div>
                    </t>

                    <t t-else="">
                        <div class="lf-table-wrap">
                            <table class="lf-table">
                                <thead>
                                    <tr>
                                        <th>No. Order</th>
                                        <th>Tanggal</th>
                                        <th>Pelanggan</th>
                                        <th>Status</th>
                                        <th>Pembayaran</th>
                                        <th>Metode</th>
                                        <th class="lf-text-right">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <t t-foreach="filteredOrders" t-as="order" t-key="order.id">
                                        <tr class="lf-row-clickable" t-on-click="() => props.onOpenOrder(order.id)">
                                            <td class="lf-cell-primary" t-esc="order.name"/>
                                            <td class="lf-cell-sub" t-esc="formatDateTime(order.order_date)"/>
                                            <td t-esc="order.partner_name || '-'"/>
                                            <td>
                                                <StatusBadge type="'order'" value="order.state" compact="true"/>
                                            </td>
                                            <td>
                                                <StatusBadge type="'payment'" value="order.payment_status" compact="true"/>
                                            </td>
                                            <td class="lf-cell-sub" t-esc="formatMethod(order.payment_method)"/>
                                            <td class="lf-text-right lf-cell-primary" t-esc="formatCurrency(order.total_amount)"/>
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
        orderService: { type: Object },
        onOpenOrder: { type: Function },
    };

    setup() {
        const today = getTodayLocalIsoDate();
        this.state = useState({
            loading: true,
            loadedOnce: false,
            error: "",
            orders: [],
            filters: {
                range: "30d",
                dateFrom: today,
                dateTo: today,
            },
        });

        this._loadSeq = 0;
        this._destroyed = false;

        onWillStart(async () => {
            await this.loadReportOrders();
        });

        onWillUnmount(() => {
            this._destroyed = true;
        });
    }

    get isSampleTruncated() {
        return !this.state.error && this.state.orders.length >= REPORT_ORDER_FETCH_LIMIT;
    }

    get isCustomRangeInvalid() {
        const f = this.state.filters;
        return (
            f.range === "custom" &&
            Boolean(f.dateFrom) &&
            Boolean(f.dateTo) &&
            f.dateFrom > f.dateTo
        );
    }

    get filteredOrders() {
        return filterOrdersForReport(this.state.orders, this.state.filters);
    }

    get analytics() {
        return computeOrderReportAnalytics(this.filteredOrders);
    }

    get averageOrderValue() {
        const a = this.analytics;
        if (!a.activeOrdersCount) return 0;
        return a.totalRevenue / a.activeOrdersCount;
    }

    get paymentMethodRows() {
        const a = this.analytics;
        const total = a.totalPaidAmount || 0;
        const specs = [
            { key: "cash", label: PAYMENT_METHOD_LABELS.cash, tone: "success" },
            { key: "qris", label: PAYMENT_METHOD_LABELS.qris, tone: "indigo" },
            { key: "transfer", label: PAYMENT_METHOD_LABELS.transfer, tone: "teal" },
            { key: "other", label: "Metode Lain / Tidak Tercatat", tone: "neutral" },
        ];
        return specs
            .filter((s) => s.key !== "other" || a.byMethod.other > 0)
            .map((s) => {
                const amount = a.byMethod[s.key] || 0;
                const percent = total > 0 ? Math.min(100, Math.round((amount / total) * 100)) : 0;
                return { ...s, amount, percent };
            });
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }

    formatDateTime(val) {
        return formatDateTime(val);
    }

    formatMethod(method) {
        if (!method) return "-";
        return PAYMENT_METHOD_LABELS[method] || method;
    }

    async loadReportOrders() {
        const seq = ++this._loadSeq;
        this.state.loading = true;
        this.state.error = "";
        try {
            const res = await this.props.orderService.fetchOrders({
                limit: REPORT_ORDER_FETCH_LIMIT,
                offset: 0,
            });
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.orders = res.orders || [];
            this.state.loadedOnce = true;
        } catch (err) {
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.error = (err && err.message) || "Gagal memuat data transaksi laporan.";
        } finally {
            if (!this._destroyed && seq === this._loadSeq) {
                this.state.loading = false;
            }
        }
    }

    exportCsv() {
        const rows = this.filteredOrders;
        if (!rows.length) return;
        const csv = formatOrdersCsv(rows);
        const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        const stamp = getTodayLocalIsoDate();
        link.href = url;
        link.download = `laundryflow-report-${this.state.filters.range}-${stamp}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }
}
