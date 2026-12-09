/** @odoo-module **/

import { Component, onWillUnmount, useState, xml } from "@odoo/owl";
import { ConfirmDialog } from "../components/confirm_dialog";
import { ApiError } from "../services/api_client";
import { isResultTruncated, validateCustomerName } from "../utils/order_formatters";

export const CUSTOMER_SEARCH_LIMIT = 50;

export class CustomersPage extends Component {
    static components = { ConfirmDialog };

    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <h2 class="lf-section-heading">Manajemen Pelanggan</h2>
                        <p class="lf-muted-text">
                            Cari pelanggan toko berdasarkan nama atau nomor telepon/WhatsApp, tambahkan pelanggan baru, atau langsung buat transaksi.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <button type="button"
                                class="lf-btn lf-btn-primary"
                                t-on-click="toggleCreateForm">
                            <t t-if="state.createOpen">Tutup Form</t>
                            <t t-else="">+ Pelanggan Baru</t>
                        </button>
                    </div>
                </div>

                <form class="lf-customer-search-row" t-on-submit.prevent="submitSearch">
                    <div class="lf-filter-search">
                        <label class="lf-sr-only" for="lf-cust-search">Cari pelanggan</label>
                        <input id="lf-cust-search"
                               type="search"
                               class="lf-input"
                               placeholder="Ketik nama atau nomor HP pelanggan (wajib diisi untuk cari)..."
                               t-model="state.query"
                               t-on-input="onSearchInput"/>
                    </div>
                    <button type="submit"
                            class="lf-btn lf-btn-secondary"
                            t-att-disabled="state.searching or !canSearch">
                        <t t-if="state.searching">Mencari...</t>
                        <t t-else="">Cari Pelanggan</t>
                    </button>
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
                        <div>
                            <span t-esc="state.actionError"/>
                            <t t-if="state.duplicateCustomer">
                                <div style="margin-top: 6px;">
                                    <button type="button"
                                            class="lf-btn lf-btn-secondary lf-btn-sm"
                                            t-on-click="() => props.onCreateOrderForCustomer(state.duplicateCustomer)">
                                        Buat Order untuk <t t-esc="state.duplicateCustomer.name"/>
                                    </button>
                                </div>
                            </t>
                        </div>
                        <button type="button" class="lf-btn-link" t-on-click="clearBanners">Tutup</button>
                    </div>
                </div>
            </t>

            <t t-if="state.createOpen">
                <section class="lf-card">
                    <div class="lf-section-head">
                        <div>
                            <h3 class="lf-section-title">Tambah Pelanggan Baru</h3>
                            <p class="lf-section-sub">
                                Nama hanya huruf/spasi tanpa angka; nomor telepon wajib format Indonesia yang valid.
                            </p>
                        </div>
                    </div>

                    <form class="lf-subform" t-on-submit.prevent="submitCreateCustomer">
                        <div class="lf-form-row">
                            <div class="lf-field">
                                <label class="lf-label" for="lf-cust-name">Nama Pelanggan *</label>
                                <input id="lf-cust-name"
                                       type="text"
                                       class="lf-input"
                                       placeholder="Misal: Budi Santoso"
                                       t-model="state.createForm.name"
                                       t-att-disabled="state.creating"
                                       required="required"/>
                                <t t-if="createNameError">
                                    <div class="lf-field-error" role="alert" t-esc="createNameError"/>
                                </t>
                            </div>
                            <div class="lf-field">
                                <label class="lf-label" for="lf-cust-phone">Nomor Telepon / WhatsApp *</label>
                                <input id="lf-cust-phone"
                                       type="text"
                                       class="lf-input"
                                       placeholder="081234567890"
                                       t-model="state.createForm.phone"
                                       t-att-disabled="state.creating"
                                       required="required"/>
                            </div>
                        </div>

                        <div class="lf-form-row">
                            <div class="lf-field">
                                <label class="lf-label" for="lf-cust-email">Email (Opsional)</label>
                                <input id="lf-cust-email"
                                       type="email"
                                       class="lf-input"
                                       placeholder="pelanggan@contoh.com"
                                       t-model="state.createForm.email"
                                       t-att-disabled="state.creating"/>
                            </div>
                            <div class="lf-field">
                                <label class="lf-label" for="lf-cust-city">Kota (Opsional)</label>
                                <input id="lf-cust-city"
                                       type="text"
                                       class="lf-input"
                                       placeholder="Jakarta Selatan"
                                       t-model="state.createForm.city"
                                       t-att-disabled="state.creating"/>
                            </div>
                        </div>

                        <div class="lf-field">
                            <label class="lf-label" for="lf-cust-street">Alamat Lengkap (Opsional)</label>
                            <textarea id="lf-cust-street"
                                      rows="2"
                                      class="lf-input"
                                      placeholder="Jl. Mawar No. 10"
                                      t-model="state.createForm.street"
                                      t-att-disabled="state.creating"></textarea>
                        </div>

                        <div class="lf-form-actions">
                            <button type="button"
                                    class="lf-btn lf-btn-secondary lf-btn-sm"
                                    t-att-disabled="state.creating"
                                    t-on-click="toggleCreateForm">
                                Batal
                            </button>
                            <button type="submit"
                                    class="lf-btn lf-btn-primary lf-btn-sm"
                                    t-att-disabled="state.creating">
                                <t t-if="state.creating">Menyimpan...</t>
                                <t t-else="">Simpan Pelanggan</t>
                            </button>
                        </div>
                    </form>
                </section>
            </t>

            <t t-if="state.searchError">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.searchError"/>
                        <button type="button" class="lf-btn-link" t-on-click="submitSearch">Coba Lagi</button>
                    </div>
                </div>
            </t>

            <section class="lf-card">
                <div class="lf-section-head">
                    <div>
                        <h3 class="lf-section-title" t-esc="resultsHeading"/>
                        <p class="lf-section-sub" t-esc="resultsSubheading"/>
                    </div>
                    <t t-if="state.hasSearched">
                        <span class="lf-muted-badge" t-esc="state.customers.length + ' hasil'"/>
                    </t>
                </div>

                <t t-if="isSearchTruncated">
                    <div class="lf-inline-note" role="status" style="margin-bottom: 12px;">
                        Menampilkan 50 pelanggan teratas sesuai batas maksimum API. Hasil lain yang cocok mungkin belum ditampilkan — perjelas nama atau nomor telepon untuk hasil lebih spesifik.
                    </div>
                </t>

                <t t-if="state.searching">
                    <div class="lf-skeleton lf-skeleton-md"></div>
                    <div class="lf-skeleton lf-skeleton-block"></div>
                </t>

                <t t-elif="!state.hasSearched">
                    <div class="lf-empty-state">
                        <div class="lf-empty-title">Cari Data Pelanggan</div>
                        <p class="lf-empty-text">
                            Endpoint pencarian pelanggan memerlukan kata kunci nama atau nomor telepon. Masukkan kata kunci di atas atau tambahkan pelanggan baru.
                        </p>
                    </div>
                </t>

                <t t-elif="state.customers.length === 0">
                    <div class="lf-empty-state">
                        <div class="lf-empty-title">Pelanggan tidak ditemukan</div>
                        <p class="lf-empty-text">
                            Tidak ada pelanggan aktif yang cocok dengan "<t t-esc="state.lastQuery"/>". Anda dapat menambahkan pelanggan baru langsung dari tombol di atas.
                        </p>
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-on-click="openCreateFromSearch">
                            + Tambah "<t t-esc="state.lastQuery"/>"
                        </button>
                    </div>
                </t>

                <t t-else="">
                    <div class="lf-table-wrap">
                        <table class="lf-table">
                            <thead>
                                <tr>
                                    <th>Nama Pelanggan</th>
                                    <th>Telepon / WhatsApp</th>
                                    <th>Email</th>
                                    <th>Alamat</th>
                                    <th class="lf-text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                <t t-foreach="state.customers" t-as="cust" t-key="cust.id">
                                    <tr>
                                        <td>
                                            <div class="lf-cell-primary" t-esc="cust.name"/>
                                            <div class="lf-cell-sub" t-esc="'ID #' + cust.id"/>
                                        </td>
                                        <td t-esc="cust.phone || '-'"/>
                                        <td t-esc="cust.email || '-'"/>
                                        <td>
                                            <div t-esc="formatAddress(cust)"/>
                                        </td>
                                        <td class="lf-text-right">
                                            <div class="lf-row-actions">
                                                <button type="button"
                                                        class="lf-btn lf-btn-primary lf-btn-sm"
                                                        t-on-click="() => props.onCreateOrderForCustomer(cust)">
                                                    Buat Order
                                                </button>
                                                <button type="button"
                                                        class="lf-btn lf-btn-danger-outline lf-btn-sm"
                                                        t-on-click="() => this.promptDeleteCustomer(cust)">
                                                    Hapus
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                </t>
                            </tbody>
                        </table>
                    </div>
                </t>
            </section>

            <ConfirmDialog open="state.confirmDelete.open"
                           title="'Hapus Pelanggan'"
                           message="deleteConfirmMessage"
                           detail="deleteConfirmDetail"
                           confirmLabel="'Ya, Hapus'"
                           danger="true"
                           submitting="state.deleting"
                           onConfirm="() => this.executeDeleteCustomer()"
                           onCancel="() => this.closeDeleteConfirm()"/>
        </div>
    `;

    static props = {
        customerService: { type: Object },
        onCreateOrderForCustomer: { type: Function },
    };

    setup() {
        this.state = useState({
            query: "",
            lastQuery: "",
            searching: false,
            hasSearched: false,
            searchError: "",
            customers: [],
            createOpen: false,
            creating: false,
            deleting: false,
            actionSuccess: "",
            actionError: "",
            duplicateCustomer: null,
            createForm: {
                name: "",
                phone: "",
                email: "",
                city: "",
                street: "",
            },
            confirmDelete: {
                open: false,
                customer: null,
            },
        });
        this._searchTimer = null;
        this._searchSeq = 0;
        this._destroyed = false;

        onWillUnmount(() => {
            this._destroyed = true;
            if (this._searchTimer) {
                clearTimeout(this._searchTimer);
            }
        });
    }

    get canSearch() {
        return Boolean(this.state.query && this.state.query.trim());
    }

    get resultsHeading() {
        if (!this.state.hasSearched) return "Daftar Pelanggan";
        return `Hasil Pencarian "${this.state.lastQuery}"`;
    }

    get resultsSubheading() {
        if (!this.state.hasSearched) return "Hanya pelanggan toko aktif (akun staf internal dikecualikan)";
        return "Klik Buat Order untuk langsung memulai transaksi kasir";
    }

    get deleteConfirmMessage() {
        const c = this.state.confirmDelete.customer;
        if (!c) return "";
        return `Yakin ingin menghapus pelanggan "${c.name}"? Jika sudah memiliki riwayat transaksi, pelanggan akan diarsipkan secara aman oleh Odoo.`;
    }

    get deleteConfirmDetail() {
        const c = this.state.confirmDelete.customer;
        if (!c) return "";
        return `No. Telepon: ${c.phone || "-"}`;
    }

    get createNameError() {
        const raw = this.state.createForm.name;
        if (!raw || !raw.trim()) return "";
        const check = validateCustomerName(raw);
        return check.valid ? "" : check.message;
    }

    get isSearchTruncated() {
        return (
            this.state.hasSearched &&
            !this.state.searchError &&
            isResultTruncated(this.state.customers, CUSTOMER_SEARCH_LIMIT)
        );
    }

    formatAddress(cust) {
        const parts = [cust.street, cust.city].filter((p) => p && p.trim());
        return parts.join(", ") || "-";
    }

    clearBanners() {
        this.state.actionSuccess = "";
        this.state.actionError = "";
        this.state.duplicateCustomer = null;
    }

    toggleCreateForm() {
        this.state.createOpen = !this.state.createOpen;
        this.clearBanners();
    }

    openCreateFromSearch() {
        const q = (this.state.lastQuery || "").trim();
        this.clearBanners();
        if (/^[0-9+\s()-]+$/.test(q)) {
            this.state.createForm.phone = q;
            this.state.createForm.name = "";
        } else {
            this.state.createForm.name = q;
            this.state.createForm.phone = "";
        }
        this.state.createOpen = true;
    }

    onSearchInput() {
        if (this._searchTimer) clearTimeout(this._searchTimer);
        if (!this.canSearch) {
            this._searchSeq += 1;
            this.state.hasSearched = false;
            this.state.customers = [];
            this.state.searchError = "";
            this.state.searching = false;
            return;
        }
        this._searchTimer = setTimeout(() => {
            this.submitSearch();
        }, 320);
    }

    async submitSearch() {
        if (this._searchTimer) clearTimeout(this._searchTimer);
        const cleanQ = (this.state.query || "").trim();
        if (!cleanQ) return;

        const seq = ++this._searchSeq;
        this.state.searching = true;
        this.state.searchError = "";
        this.state.lastQuery = cleanQ;

        try {
            const list = await this.props.customerService.searchCustomers({
                q: cleanQ,
                limit: CUSTOMER_SEARCH_LIMIT,
            });
            if (this._destroyed || seq !== this._searchSeq) return;
            this.state.customers = list;
            this.state.hasSearched = true;
        } catch (err) {
            if (this._destroyed || seq !== this._searchSeq) return;
            this.state.searchError = (err && err.message) || "Gagal mencari data pelanggan.";
        } finally {
            if (!this._destroyed && seq === this._searchSeq) {
                this.state.searching = false;
            }
        }
    }

    async submitCreateCustomer() {
        if (this.state.creating) return;
        this.clearBanners();

        const name = (this.state.createForm.name || "").trim();
        const phone = (this.state.createForm.phone || "").trim();
        const nameCheck = validateCustomerName(name);
        if (!nameCheck.valid) {
            this.state.actionError = nameCheck.message;
            return;
        }
        if (!phone) {
            this.state.actionError = "Nomor telepon pelanggan wajib diisi.";
            return;
        }

        this.state.creating = true;
        try {
            const res = await this.props.customerService.createCustomer(this.state.createForm);
            if (this._destroyed) return;
            const created = res && res.data ? res.data : null;
            this.state.createOpen = false;
            this.state.createForm = { name: "", phone: "", email: "", city: "", street: "" };
            this.state.actionSuccess = (res && res.message) || "Pelanggan berhasil ditambahkan.";

            if (created) {
                this.state.query = created.name || created.phone;
                this.state.lastQuery = this.state.query;
                this.state.customers = [created];
                this.state.hasSearched = true;
            }
        } catch (err) {
            if (!this._destroyed) {
                this.state.actionError = (err && err.message) || "Gagal menambahkan pelanggan.";
                if (err instanceof ApiError && err.status === 409 && err.data) {
                    this.state.duplicateCustomer = err.data;
                }
            }
        } finally {
            if (!this._destroyed) {
                this.state.creating = false;
            }
        }
    }

    promptDeleteCustomer(cust) {
        this.clearBanners();
        this.state.confirmDelete = {
            open: true,
            customer: cust,
        };
    }

    closeDeleteConfirm() {
        if (this.state.deleting) return;
        this.state.confirmDelete = { open: false, customer: null };
    }

    async executeDeleteCustomer() {
        const cust = this.state.confirmDelete.customer;
        if (!cust || this.state.deleting) return;
        this.state.deleting = true;
        this.clearBanners();
        try {
            const res = await this.props.customerService.deleteCustomer(cust.id);
            if (this._destroyed) return;
            this.state.confirmDelete = { open: false, customer: null };
            this.state.customers = this.state.customers.filter((item) => item.id !== cust.id);
            this.state.actionSuccess = (res && res.message) || "Pelanggan berhasil dihapus.";
        } catch (err) {
            if (!this._destroyed) {
                this.state.confirmDelete = { open: false, customer: null };
                this.state.actionError = (err && err.message) || "Gagal menghapus pelanggan.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.deleting = false;
            }
        }
    }
}

