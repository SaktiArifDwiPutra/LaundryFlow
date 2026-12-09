/** @odoo-module **/

import { Component, onWillStart, useState, xml } from "@odoo/owl";

export class LoginPage extends Component {
    static template = xml`
        <div class="lf-login-shell">
            <div class="lf-login-card">
                <div class="lf-login-header">
                    <div class="lf-brand-mark lf-brand-mark-lg">LF</div>
                    <div>
                        <h1 class="lf-login-title">LaundryFlow Web</h1>
                        <p class="lf-login-subtitle">Masuk ke portal operasional staf laundry</p>
                    </div>
                </div>

                <t t-if="props.notice">
                    <div class="lf-alert lf-alert-warning" role="status">
                        <span t-esc="props.notice"/>
                    </div>
                </t>

                <t t-if="state.tenantError">
                    <div class="lf-alert lf-alert-error" role="alert">
                        <div class="lf-alert-content">
                            <span t-esc="state.tenantError"/>
                            <button type="button" class="lf-btn-link" t-on-click="loadTenants">
                                Muat ulang toko
                            </button>
                        </div>
                    </div>
                </t>

                <t t-if="state.error">
                    <div class="lf-alert lf-alert-error" role="alert">
                        <span t-esc="state.error"/>
                    </div>
                </t>

                <form class="lf-form" t-on-submit.prevent="onSubmit">
                    <div class="lf-field">
                        <label class="lf-label" for="lf-tenant">Toko / Tenant</label>
                        <t t-if="state.loadingTenants">
                            <div class="lf-input lf-input-muted">Memuat daftar toko...</div>
                        </t>
                        <t t-elif="state.tenants.length > 0">
                            <select id="lf-tenant"
                                    class="lf-input"
                                    t-model="state.selectedDb"
                                    t-on-change="onTenantChange"
                                    t-att-disabled="state.submitting"
                                    required="required">
                                <option value="">Pilih toko / database...</option>
                                <t t-foreach="state.tenants" t-as="tenant" t-key="tenant.db">
                                    <option t-att-value="tenant.db" t-esc="tenant.label + ' (' + tenant.db + ')'"/>
                                </t>
                            </select>
                        </t>
                        <t t-elif="state.currentDb">
                            <input id="lf-tenant"
                                   type="text"
                                   class="lf-input"
                                   t-att-value="state.currentDb"
                                   readonly="readonly"/>
                        </t>
                        <t t-else="">
                            <input id="lf-tenant"
                                   type="text"
                                   class="lf-input"
                                   placeholder="Masukkan nama database toko"
                                   t-model="state.selectedDb"
                                   t-on-change="onTenantChange"
                                   t-att-disabled="state.submitting"
                                   required="required"/>
                        </t>
                    </div>

                    <div class="lf-field">
                        <label class="lf-label" for="lf-username">Username / Email</label>
                        <input id="lf-username"
                               type="text"
                               class="lf-input"
                               autocomplete="username"
                               placeholder="Masukkan username staf"
                               t-model="state.username"
                               t-att-disabled="state.submitting"
                               required="required"/>
                    </div>

                    <div class="lf-field">
                        <label class="lf-label" for="lf-password">Password</label>
                        <input id="lf-password"
                               type="password"
                               class="lf-input"
                               autocomplete="current-password"
                               placeholder="Masukkan password"
                               t-model="state.password"
                               t-att-disabled="state.submitting"
                               required="required"/>
                    </div>

                    <button type="submit"
                            class="lf-btn lf-btn-primary lf-btn-block"
                            t-att-disabled="state.submitting or state.loadingTenants">
                        <t t-if="state.submitting">Memverifikasi...</t>
                        <t t-else="">Masuk ke LaundryFlow</t>
                    </button>
                </form>

                <div class="lf-login-footer">
                    <span>Sesi dilindungi cookie HttpOnly &amp; validasi CSRF</span>
                </div>
            </div>
        </div>
    `;

    static props = {
        auth: { type: Object },
        initialDb: { type: String, optional: true },
        notice: { type: String, optional: true },
        onTenantChange: { type: Function, optional: true },
        onLoginSuccess: { type: Function },
    };

    setup() {
        this.state = useState({
            tenants: [],
            currentDb: this.props.initialDb || "",
            selectedDb: this.props.initialDb || "",
            username: "",
            password: "",
            loadingTenants: true,
            tenantError: "",
            submitting: false,
            error: "",
        });

        onWillStart(async () => {
            await this.loadTenants();
        });
    }

    onTenantChange(ev) {
        const db = ((ev && ev.target && ev.target.value) || this.state.selectedDb || "").trim();
        this.state.selectedDb = db;
        if (this.props.onTenantChange) {
            this.props.onTenantChange(db);
        }
    }

    async loadTenants() {
        this.state.loadingTenants = true;
        this.state.tenantError = "";
        try {
            const res = await this.props.auth.fetchTenants();
            this.state.tenants = res.tenants;
            if (res.currentDb) {
                this.state.currentDb = res.currentDb;
            }
            const urlDb = (new URLSearchParams(window.location.search).get("db") || "").trim();
            if (urlDb) {
                this.state.selectedDb = urlDb;
            } else if (!this.state.selectedDb) {
                if (res.currentDb) {
                    this.state.selectedDb = res.currentDb;
                } else if (res.tenants.length === 1) {
                    this.state.selectedDb = res.tenants[0].db;
                }
            }
            if (this.state.selectedDb && this.props.onTenantChange) {
                this.props.onTenantChange(this.state.selectedDb);
            }
        } catch (err) {
            this.state.tenantError = err.message || "Gagal memuat daftar toko.";
        } finally {
            this.state.loadingTenants = false;
        }
    }

    async onSubmit() {
        if (this.state.submitting) return;
        const db = (this.state.selectedDb || this.state.currentDb || "").trim();
        const login = this.state.username.trim();
        const password = this.state.password;

        if (!db) {
            this.state.error = "Pilih toko / database terlebih dahulu.";
            return;
        }
        if (!login || !password) {
            this.state.error = "Username dan password wajib diisi.";
            return;
        }

        this.state.submitting = true;
        this.state.error = "";
        try {
            const user = await this.props.auth.login({ db, login, password });
            this.state.password = "";
            this.props.onLoginSuccess(user);
        } catch (err) {
            this.state.error = err.message || "Login gagal. Periksa kembali kredensial Anda.";
        } finally {
            this.state.submitting = false;
        }
    }
}

