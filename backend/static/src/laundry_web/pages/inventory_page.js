/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, useState, xml } from "@odoo/owl";
import { StatusBadge } from "../components/status_badge";
import {
    computeInventoryStats,
    formatCurrency,
    formatDateOnly,
    hasActiveExpiringSoonBatch,
} from "../utils/order_formatters";

export class InventoryPage extends Component {
    static components = { StatusBadge };

    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <h2 class="lf-section-heading">Monitoring Inventory &amp; Batch</h2>
                        <p class="lf-muted-text">
                            Pantau stok aktual bahan operasional laundry, batas minimum stok, supplier, dan kedaluwarsa batch/lot.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-att-disabled="state.loading"
                                t-on-click="loadInventory">
                            <t t-if="state.loading">Memuat...</t>
                            <t t-else="">Muat Ulang</t>
                        </button>
                    </div>
                </div>

                <div class="lf-services-filter-bar">
                    <div class="lf-filter-search">
                        <label class="lf-sr-only" for="lf-inv-search">Cari bahan laundry</label>
                        <input id="lf-inv-search"
                               type="search"
                               class="lf-input"
                               placeholder="Cari nama bahan, SKU, kategori, atau supplier..."
                               t-model="state.filters.q"/>
                    </div>
                    <div class="lf-filter-select">
                        <label class="lf-sr-only" for="lf-inv-status">Filter Kondisi</label>
                        <select id="lf-inv-status"
                                class="lf-input"
                                t-model="state.filters.condition">
                            <option value="all">Semua Kondisi</option>
                            <option value="low_stock">Stok Menipis (&lt;= Min)</option>
                            <option value="expired">Ada Batch Kedaluwarsa</option>
                            <option value="expiring_soon">Ada Batch Segera Expired</option>
                            <option value="healthy">Stok Aman</option>
                        </select>
                    </div>
                </div>
            </section>

            <t t-if="state.error">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.error"/>
                        <button type="button" class="lf-btn-link" t-on-click="loadInventory">Coba Lagi</button>
                    </div>
                </div>
            </t>

            <div class="lf-kpi-grid">
                <div class="lf-kpi-card lf-kpi-blue">
                    <div class="lf-kpi-label">Jenis Bahan Laundry</div>
                    <div class="lf-kpi-value" t-esc="inventoryStats.totalItems"/>
                    <div class="lf-kpi-sub" t-esc="inventoryStats.totalBatches + ' batch/lot tercatat'"/>
                </div>
                <div class="lf-kpi-card lf-kpi-orange">
                    <div class="lf-kpi-label">Stok Menipis</div>
                    <div class="lf-kpi-value" t-esc="inventoryStats.lowStockCount"/>
                    <div class="lf-kpi-sub">Perlu restock segera</div>
                </div>
                <div class="lf-kpi-card lf-kpi-indigo">
                    <div class="lf-kpi-label">Alert Kedaluwarsa</div>
                    <div class="lf-kpi-value" t-esc="inventoryStats.expiredItemCount + inventoryStats.expiringSoonItemCount"/>
                    <div class="lf-kpi-sub">
                        <t t-esc="inventoryStats.expiredItemCount"/> expired ·
                        <t t-esc="inventoryStats.expiringSoonItemCount"/> segera expired
                    </div>
                </div>
                <div class="lf-kpi-card lf-kpi-teal">
                    <div class="lf-kpi-label">Estimasi Nilai Stok</div>
                    <div class="lf-kpi-value lf-kpi-currency" t-esc="formatCurrency(inventoryStats.totalStockValue)"/>
                    <div class="lf-kpi-sub">Berdasarkan harga beli (cost)</div>
                </div>
            </div>

            <div class="lf-inline-note" role="status">
                Mode monitoring baca-saja via API <code class="lf-code-inline">/api/laundry/inventory</code>.
                Penyesuaian kuantitas stok dan input penerimaan batch baru dikelola melalui modul Odoo Inventory.
            </div>

            <t t-if="state.loading and !state.loadedOnce">
                <section class="lf-card">
                    <div class="lf-skeleton lf-skeleton-md"></div>
                    <div class="lf-skeleton lf-skeleton-block"></div>
                </section>
            </t>

            <t t-else="">
                <div class="lf-inv-layout">
                    <section class="lf-card">
                        <div class="lf-section-head">
                            <div>
                                <h3 class="lf-section-title">Daftar Bahan Operasional</h3>
                                <p class="lf-section-sub">Klik baris bahan untuk memeriksa rincian batch &amp; tanggal kedaluwarsa</p>
                            </div>
                            <span class="lf-muted-badge" t-esc="filteredItems.length + ' item'"/>
                        </div>

                        <t t-if="filteredItems.length === 0">
                            <div class="lf-empty-state">
                                <div class="lf-empty-title">Tidak ada bahan laundry cocok</div>
                                <p class="lf-empty-text">
                                    Belum ada bahan dalam kategori Bahan Laundry atau tidak sesuai dengan filter pencarian.
                                </p>
                            </div>
                        </t>

                        <t t-else="">
                            <div class="lf-table-wrap">
                                <table class="lf-table">
                                    <thead>
                                        <tr>
                                            <th>Bahan</th>
                                            <th>Stok Aktual</th>
                                            <th>Min. Stok</th>
                                            <th>Kondisi</th>
                                            <th class="lf-text-right">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <t t-foreach="filteredItems" t-as="item" t-key="item.id">
                                            <tr t-att-class="{ 'lf-row-clickable': true, 'lf-row-selected': state.selectedItem and state.selectedItem.id === item.id }"
                                                t-on-click="() => this.selectItem(item)">
                                                <td>
                                                    <div class="lf-cell-primary" t-esc="item.name"/>
                                                    <div class="lf-cell-sub">
                                                        <t t-if="item.sku">SKU: <t t-esc="item.sku"/> · </t>
                                                        <t t-esc="item.supplier || 'Supplier belum diatur'"/>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span class="lf-cell-primary" t-esc="formatQty(item.quantity_on_hand, item.uom)"/>
                                                </td>
                                                <td>
                                                    <span class="lf-cell-sub" t-esc="formatQty(item.min_stock_qty, item.uom)"/>
                                                </td>
                                                <td>
                                                    <div class="lf-badge-stack">
                                                        <t t-if="item.is_low_stock">
                                                            <StatusBadge label="'Stok Menipis'" tone="'warning'" compact="true"/>
                                                        </t>
                                                        <t t-if="item.has_expired_batches">
                                                            <StatusBadge label="'Batch Expired'" tone="'danger'" compact="true"/>
                                                        </t>
                                                        <t t-elif="hasExpiringSoon(item)">
                                                            <StatusBadge label="'Segera Expired'" tone="'orange'" compact="true"/>
                                                        </t>
                                                        <t t-if="!item.is_low_stock and !item.has_expired_batches and !hasExpiringSoon(item)">
                                                            <StatusBadge label="'Aman'" tone="'success'" compact="true"/>
                                                        </t>
                                                    </div>
                                                </td>
                                                <td class="lf-text-right">
                                                    <button type="button"
                                                            class="lf-btn-link"
                                                            t-on-click.stop="() => this.selectItem(item)">
                                                        Detail Batch
                                                    </button>
                                                </td>
                                            </tr>
                                        </t>
                                    </tbody>
                                </table>
                            </div>
                        </t>
                    </section>

                    <section class="lf-card">
                        <t t-if="!state.selectedItem">
                            <div class="lf-empty-state">
                                <div class="lf-empty-title">Pilih Bahan Laundry</div>
                                <p class="lf-empty-text">
                                    Klik salah satu bahan di tabel untuk melihat informasi supplier, harga beli, dan daftar batch kedaluwarsa.
                                </p>
                            </div>
                        </t>

                        <t t-else="">
                            <div class="lf-section-head">
                                <div>
                                    <div class="lf-eyebrow" t-esc="state.selectedItem.category || 'Bahan Laundry'"/>
                                    <h3 class="lf-section-title" t-esc="state.selectedItem.name"/>
                                </div>
                                <span class="lf-muted-badge"
                                      t-esc="((state.selectedItem.batches || []).length) + ' batch'"/>
                            </div>

                            <t t-if="state.detailWarning">
                                <div class="lf-inline-note" role="alert" style="margin-bottom: 12px;">
                                    <t t-esc="state.detailWarning"/>
                                </div>
                            </t>

                            <t t-if="state.loadingDetail">
                                <div class="lf-cell-sub" style="margin-bottom: 10px;">Menyegarkan detail batch...</div>
                            </t>

                            <dl class="lf-kv-grid">
                                <div class="lf-kv-item">
                                    <dt>SKU / Kode</dt>
                                    <dd t-esc="state.selectedItem.sku || '-'"/>
                                </div>
                                <div class="lf-kv-item">
                                    <dt>Supplier Utama</dt>
                                    <dd t-esc="state.selectedItem.supplier || '-'"/>
                                </div>
                                <div class="lf-kv-item">
                                    <dt>Stok On-Hand</dt>
                                    <dd t-esc="formatQty(state.selectedItem.quantity_on_hand, state.selectedItem.uom)"/>
                                </div>
                                <div class="lf-kv-item">
                                    <dt>Minimum Stok</dt>
                                    <dd t-esc="formatQty(state.selectedItem.min_stock_qty, state.selectedItem.uom)"/>
                                </div>
                                <div class="lf-kv-item">
                                    <dt>Harga Beli (Cost)</dt>
                                    <dd t-esc="formatCurrency(state.selectedItem.purchase_price)"/>
                                </div>
                                <div class="lf-kv-item">
                                    <dt>Harga Jual Ref.</dt>
                                    <dd t-esc="formatCurrency(state.selectedItem.sale_price)"/>
                                </div>
                            </dl>

                            <div class="lf-subsection-divider">
                                <h4 class="lf-subsection-title">Rincian Batch / Lot</h4>

                                <t t-if="!state.selectedItem.batches or state.selectedItem.batches.length === 0">
                                    <div class="lf-empty-state">
                                        <div class="lf-empty-title">Belum Ada Batch Tercatat</div>
                                        <p class="lf-empty-text">
                                            Produk bahan ini belum memiliki nomor lot/batch di Odoo Stock.
                                        </p>
                                    </div>
                                </t>

                                <t t-else="">
                                    <div class="lf-table-wrap">
                                        <table class="lf-table">
                                            <thead>
                                                <tr>
                                                    <th>No. Batch</th>
                                                    <th>Tgl Masuk</th>
                                                    <th>Kedaluwarsa</th>
                                                    <th>Qty</th>
                                                    <th>Status</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                <t t-foreach="state.selectedItem.batches" t-as="batch" t-key="batch.lot_id">
                                                    <tr>
                                                        <td>
                                                            <div class="lf-cell-primary" t-esc="batch.batch_number"/>
                                                            <t t-if="batch.supplier">
                                                                <div class="lf-cell-sub" t-esc="batch.supplier"/>
                                                            </t>
                                                        </td>
                                                        <td t-esc="formatDateOnly(batch.received_date)"/>
                                                        <td>
                                                            <div t-esc="formatDateOnly(batch.expiration_date)"/>
                                                            <t t-if="batch.days_to_expiration !== null and batch.days_to_expiration !== undefined and batch.expiration_date">
                                                                <div class="lf-cell-sub" t-esc="formatDaysLeft(batch.days_to_expiration)"/>
                                                            </t>
                                                        </td>
                                                        <td t-esc="formatQty(batch.quantity, state.selectedItem.uom)"/>
                                                        <td>
                                                            <StatusBadge type="'expiration'" value="batch.expiration_status" compact="true"/>
                                                        </td>
                                                    </tr>
                                                </t>
                                            </tbody>
                                        </table>
                                    </div>
                                </t>
                            </div>
                        </t>
                    </section>
                </div>
            </t>
        </div>
    `;

    static props = {
        inventoryService: { type: Object },
    };

    setup() {
        this.state = useState({
            loading: true,
            loadedOnce: false,
            error: "",
            items: [],
            selectedItem: null,
            loadingDetail: false,
            detailWarning: "",
            filters: {
                q: "",
                condition: "all",
            },
        });

        this._listSeq = 0;
        this._detailSeq = 0;
        this._destroyed = false;

        onWillStart(async () => {
            await this.loadInventory();
        });

        onWillUnmount(() => {
            this._destroyed = true;
        });
    }

    get inventoryStats() {
        return computeInventoryStats(this.state.items);
    }

    hasExpiringSoon(item) {
        return hasActiveExpiringSoonBatch(item);
    }

    get filteredItems() {
        const q = (this.state.filters.q || "").trim().toLowerCase();
        const cond = this.state.filters.condition;

        return this.state.items.filter((item) => {
            if (!item) return false;
            if (cond === "low_stock" && !item.is_low_stock) return false;
            if (cond === "expired" && !item.has_expired_batches) return false;
            if (cond === "expiring_soon" && !this.hasExpiringSoon(item)) return false;
            if (cond === "healthy") {
                if (item.is_low_stock || item.has_expired_batches || this.hasExpiringSoon(item)) {
                    return false;
                }
            }
            if (q) {
                const hay = `${item.name || ""} ${item.sku || ""} ${item.category || ""} ${item.supplier || ""}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }

    formatDateOnly(val) {
        return formatDateOnly(val);
    }

    formatQty(val, uom) {
        const num = Number(val || 0);
        const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
        return uom ? `${formatted} ${uom}` : formatted;
    }

    formatDaysLeft(days) {
        const num = Number(days);
        if (!Number.isFinite(num)) return "";
        if (num < 0) return `Lewat ${Math.abs(num)} hari`;
        if (num === 0) return "Kedaluwarsa hari ini";
        return `Sisa ${num} hari`;
    }

    async loadInventory() {
        const seq = ++this._listSeq;
        this._detailSeq += 1;
        this.state.loadingDetail = false;
        this.state.loading = true;
        this.state.error = "";
        try {
            const items = await this.props.inventoryService.fetchInventoryList();
            if (this._destroyed || seq !== this._listSeq) return;
            this.state.items = items;
            this.state.loadedOnce = true;

            if (this.state.selectedItem) {
                const updated = items.find((i) => i.id === this.state.selectedItem.id);
                if (updated) {
                    this.state.selectedItem = updated;
                } else {
                    this.state.selectedItem = items[0] || null;
                }
            } else if (items.length > 0) {
                this.state.selectedItem = items[0];
            }
        } catch (err) {
            if (this._destroyed || seq !== this._listSeq) return;
            this.state.error = (err && err.message) || "Gagal memuat data inventory laundry.";
        } finally {
            if (!this._destroyed && seq === this._listSeq) {
                this.state.loading = false;
            }
        }
    }

    async selectItem(item) {
        if (!item) return;
        this.state.selectedItem = item;
        this.state.detailWarning = "";
        const seq = ++this._detailSeq;
        this.state.loadingDetail = true;
        try {
            const fresh = await this.props.inventoryService.fetchInventoryDetail(item.id);
            if (this._destroyed || seq !== this._detailSeq) return;
            if (fresh) {
                this.state.selectedItem = fresh;
                const idx = this.state.items.findIndex((x) => x.id === fresh.id);
                if (idx >= 0) {
                    this.state.items[idx] = fresh;
                }
            }
        } catch (err) {
            if (this._destroyed || seq !== this._detailSeq) return;
            this.state.detailWarning =
                (err && err.message) || "Gagal menyegarkan detail batch; menampilkan data daftar terakhir.";
        } finally {
            if (!this._destroyed && seq === this._detailSeq) {
                this.state.loadingDetail = false;
            }
        }
    }
}
