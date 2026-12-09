/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, useState, xml } from "@odoo/owl";
import { PRICING_TYPE_LABELS, formatCurrency, resolveProductPricingType } from "../utils/order_formatters";

export class ServicesPage extends Component {
    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <h2 class="lf-section-heading">Katalog Layanan &amp; Tarif</h2>
                        <p class="lf-muted-text">
                            Daftar layanan laundry aktif beserta satuan, kategori, dan tarif resmi dari katalog Odoo.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-att-disabled="state.loading"
                                t-on-click="loadProducts">
                            <t t-if="state.loading">Memuat...</t>
                            <t t-else="">Muat Ulang</t>
                        </button>
                    </div>
                </div>

                <form class="lf-services-filter-bar" t-on-submit.prevent="applySearchNow">
                    <div class="lf-filter-search">
                        <label class="lf-sr-only" for="lf-srv-search">Cari layanan</label>
                        <input id="lf-srv-search"
                               type="search"
                               class="lf-input"
                               placeholder="Cari nama layanan atau kode SKU..."
                               t-model="state.filters.q"
                               t-on-input="onSearchInput"/>
                    </div>
                    <div class="lf-filter-select">
                        <label class="lf-sr-only" for="lf-srv-pricing">Tipe Tarif</label>
                        <select id="lf-srv-pricing"
                                class="lf-input"
                                t-model="state.filters.pricingType"
                                t-on-change="onPricingFilterChange">
                            <option value="all">Semua Tipe Tarif</option>
                            <option value="weight">Per Kg (Berat)</option>
                            <option value="unit">Per Pcs (Satuan)</option>
                            <option value="set">Per Set</option>
                            <option value="area">Per M² (Luas / Karpet)</option>
                        </select>
                    </div>
                </form>
            </section>

            <t t-if="state.actionSuccess">
                <div class="lf-alert lf-alert-success" role="status">
                    <div class="lf-alert-content">
                        <span t-esc="state.actionSuccess"/>
                        <button type="button" class="lf-btn-link" t-on-click="clearBanners">Tutup</button>
                    </div>
                </div>
            </t>

            <t t-if="state.actionError">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.actionError"/>
                        <button type="button" class="lf-btn-link" t-on-click="clearBanners">Tutup</button>
                    </div>
                </div>
            </t>

            <t t-if="state.editingProduct">
                <section class="lf-card">
                    <div class="lf-section-head">
                        <div>
                            <h3 class="lf-section-title">
                                Ubah Layanan: <t t-esc="state.editingProduct.name"/>
                            </h3>
                            <p class="lf-section-sub">
                                Perubahan harga akan berlaku untuk transaksi baru tanpa mengubah snapshot order lama.
                            </p>
                        </div>
                        <button type="button"
                                class="lf-btn lf-btn-ghost lf-btn-sm"
                                t-att-disabled="state.saving"
                                t-on-click="cancelEdit">
                            Batal
                        </button>
                    </div>

                    <form class="lf-subform" t-on-submit.prevent="submitEdit">
                        <div class="lf-form-row">
                            <div class="lf-field">
                                <label class="lf-label" for="lf-edit-srv-name">Nama Layanan *</label>
                                <input id="lf-edit-srv-name"
                                       type="text"
                                       class="lf-input"
                                       t-model="state.editForm.name"
                                       t-att-disabled="state.saving"
                                       required="required"/>
                            </div>
                            <div class="lf-field">
                                <label class="lf-label" for="lf-edit-srv-price">
                                    Harga per <t t-esc="state.editingProduct.uom || 'satuan'"/> (Rp) *
                                </label>
                                <input id="lf-edit-srv-price"
                                       type="number"
                                       min="1"
                                       step="500"
                                       class="lf-input"
                                       t-model="state.editForm.price"
                                       t-att-disabled="state.saving"
                                       required="required"/>
                            </div>
                        </div>

                        <div class="lf-field">
                            <label class="lf-label" for="lf-edit-srv-desc">Deskripsi Layanan (Opsional)</label>
                            <textarea id="lf-edit-srv-desc"
                                      rows="2"
                                      class="lf-input"
                                      t-model="state.editForm.description"
                                      t-att-disabled="state.saving"></textarea>
                        </div>

                        <div class="lf-form-actions">
                            <button type="submit"
                                    class="lf-btn lf-btn-primary lf-btn-sm"
                                    t-att-disabled="state.saving">
                                <t t-if="state.saving">Menyimpan...</t>
                                <t t-else="">Simpan Perubahan</t>
                            </button>
                        </div>
                    </form>
                </section>
            </t>

            <t t-if="state.error">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.error"/>
                        <button type="button" class="lf-btn-link" t-on-click="loadProducts">Coba Lagi</button>
                    </div>
                </div>
            </t>

            <section class="lf-card">
                <div class="lf-section-head">
                    <div>
                        <h3 class="lf-section-title">Layanan Tersedia</h3>
                        <p class="lf-section-sub">
                            <t t-if="!canManageProducts">Mode lihat saja (perubahan harga dibatasi untuk Admin / Manager)</t>
                            <t t-else="">Klik Ubah untuk memperbarui tarif atau nama layanan</t>
                        </p>
                    </div>
                    <span class="lf-muted-badge" t-esc="filteredProducts.length + ' layanan'"/>
                </div>

                <t t-if="state.products.length >= 100">
                    <div class="lf-inline-note" style="margin-bottom: 12px;">
                        Catatan: Endpoint katalog saat ini membatasi maksimum 100 layanan per permintaan.
                    </div>
                </t>

                <t t-if="state.loading and !state.loadedOnce">
                    <div class="lf-skeleton lf-skeleton-md"></div>
                    <div class="lf-skeleton lf-skeleton-block"></div>
                </t>

                <t t-elif="filteredProducts.length === 0">
                    <div class="lf-empty-state">
                        <div class="lf-empty-title">Tidak ada layanan ditemukan</div>
                        <p class="lf-empty-text">
                            Tidak ada layanan aktif yang sesuai dengan filter saat ini.
                        </p>
                    </div>
                </t>

                <t t-else="">
                    <div class="lf-table-wrap">
                        <table class="lf-table">
                            <thead>
                                <tr>
                                    <th>Layanan</th>
                                    <th>Kategori</th>
                                    <th>Tipe Tarif</th>
                                    <th>Satuan</th>
                                    <th class="lf-text-right">Tarif</th>
                                    <t t-if="canManageProducts">
                                        <th class="lf-text-right">Aksi</th>
                                    </t>
                                </tr>
                            </thead>
                            <tbody>
                                <t t-foreach="filteredProducts" t-as="prod" t-key="prod.id">
                                    <tr>
                                        <td>
                                            <div class="lf-cell-primary" t-esc="prod.name"/>
                                            <t t-if="prod.sku">
                                                <div class="lf-cell-sub" t-esc="'SKU: ' + prod.sku"/>
                                            </t>
                                            <t t-if="prod.description">
                                                <div class="lf-cell-sub" t-esc="prod.description"/>
                                            </t>
                                        </td>
                                        <td t-esc="prod.category || '-'"/>
                                        <td>
                                            <span class="lf-speed-pill" t-esc="formatPricingType(resolvePricingType(prod))"/>
                                        </td>
                                        <td t-esc="prod.uom || '-'"/>
                                        <td class="lf-text-right lf-cell-amount" t-esc="formatCurrency(prod.unit_price)"/>
                                        <t t-if="canManageProducts">
                                            <td class="lf-text-right">
                                                <button type="button"
                                                        class="lf-btn lf-btn-secondary lf-btn-sm"
                                                        t-on-click="() => this.startEdit(prod)">
                                                    Ubah
                                                </button>
                                            </td>
                                        </t>
                                    </tr>
                                </t>
                            </tbody>
                        </table>
                    </div>
                </t>
            </section>
        </div>
    `;

    static props = {
        user: { type: Object },
        productService: { type: Object },
    };

    setup() {
        this.state = useState({
            loading: true,
            loadedOnce: false,
            error: "",
            actionSuccess: "",
            actionError: "",
            products: [],
            editingProduct: null,
            saving: false,
            filters: {
                q: "",
                pricingType: "all",
            },
            editForm: {
                name: "",
                price: "",
                description: "",
            },
        });
        this._searchTimer = null;
        this._loadSeq = 0;
        this._destroyed = false;

        onWillStart(async () => {
            await this.loadProducts();
        });

        onWillUnmount(() => {
            this._destroyed = true;
            if (this._searchTimer) {
                clearTimeout(this._searchTimer);
            }
        });
    }

    get canManageProducts() {
        const u = this.props.user || {};
        if (u.is_admin) return true;
        const roles = Array.isArray(u.roles) ? u.roles : [];
        return roles.includes("sale_manager") || roles.includes("stock_manager");
    }

    clearBanners() {
        this.state.actionSuccess = "";
        this.state.actionError = "";
    }

    get filteredProducts() {
        const pt = this.state.filters.pricingType;
        if (!pt || pt === "all") {
            return this.state.products;
        }
        return this.state.products.filter((prod) => resolveProductPricingType(prod) === pt);
    }

    resolvePricingType(prod) {
        return resolveProductPricingType(prod);
    }

    async loadProducts() {
        const seq = ++this._loadSeq;
        this.state.loading = true;
        this.state.error = "";
        try {
            // Omit incomplete server pricing_type UoM filter; apply canonical UoM filter client-side.
            const res = await this.props.productService.fetchProducts({
                q: this.state.filters.q,
                pricingType: "all",
                limit: 100,
            });
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.products = res.products;
            this.state.loadedOnce = true;
        } catch (err) {
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.error = (err && err.message) || "Gagal memuat katalog layanan.";
        } finally {
            if (!this._destroyed && seq === this._loadSeq) {
                this.state.loading = false;
            }
        }
    }

    onSearchInput() {
        if (this._searchTimer) clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => {
            this.loadProducts();
        }, 300);
    }

    applySearchNow() {
        if (this._searchTimer) clearTimeout(this._searchTimer);
        this.loadProducts();
    }

    onPricingFilterChange() {
        // Filtering uses canonical client-side UoM mapping on loaded products.
    }

    startEdit(prod) {
        this.clearBanners();
        this.state.editingProduct = prod;
        this.state.editForm = {
            name: prod.name || "",
            price: String(Number(prod.unit_price || 0)),
            description: prod.description || "",
        };
    }

    cancelEdit() {
        if (this.state.saving) return;
        this.state.editingProduct = null;
    }

    async submitEdit() {
        if (!this.state.editingProduct || this.state.saving) return;
        this.clearBanners();

        const name = (this.state.editForm.name || "").trim();
        const price = Number(this.state.editForm.price || 0);
        if (!name) {
            this.state.actionError = "Nama layanan wajib diisi.";
            return;
        }
        if (!Number.isFinite(price) || price <= 0) {
            this.state.actionError = "Harga layanan harus lebih besar dari Rp 0.";
            return;
        }

        this.state.saving = true;
        try {
            const res = await this.props.productService.updateProduct(this.state.editingProduct.id, {
                name,
                price,
                description: this.state.editForm.description,
            });
            if (this._destroyed) return;
            this.state.editingProduct = null;
            this.state.actionSuccess = (res && res.message) || "Layanan berhasil diperbarui.";
            await this.loadProducts();
        } catch (err) {
            if (!this._destroyed) {
                this.state.actionError = (err && err.message) || "Gagal memperbarui layanan.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.saving = false;
            }
        }
    }

    formatPricingType(pt) {
        return PRICING_TYPE_LABELS[pt] || pt || "-";
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }
}

