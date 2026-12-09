/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, useState, xml } from "@odoo/owl";
import { StatusBadge } from "../components/status_badge";
import { formatCurrency } from "../utils/order_formatters";

export class SettingsPage extends Component {
    static components = { StatusBadge };

    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <h2 class="lf-section-heading">Pengaturan &amp; Informasi Sesi</h2>
                        <p class="lf-muted-text">
                            Lihat profil staf aktif, tenant database, dan status konfigurasi kecepatan layanan dari server Odoo.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-att-disabled="state.loading"
                                t-on-click="loadSettingsData">
                            <t t-if="state.loading">Memuat...</t>
                            <t t-else="">Muat Ulang</t>
                        </button>
                        <a class="lf-btn lf-btn-primary"
                           t-att-href="odooBackendUrl"
                           target="_blank"
                           rel="noopener noreferrer">
                            Buka Odoo Backend
                        </a>
                    </div>
                </div>
            </section>

            <div class="lf-inline-note" role="status">
                Halaman ini menampilkan konfigurasi operasional secara baca-saja. Perubahan parameter sistem (aktivasi
                Same Day, ambang kedaluwarsa batch, jadwal laporan owner, serta kredensial WhatsApp WAPI) dikelola oleh
                Admin melalui menu <strong>Konfigurasi → Pengaturan</strong> di Odoo Backend.
            </div>

            <t t-if="state.error">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.error"/>
                        <button type="button" class="lf-btn-link" t-on-click="loadSettingsData">Coba Lagi</button>
                    </div>
                </div>
            </t>

            <div class="lf-detail-two-col">
                <section class="lf-card">
                    <div class="lf-section-head">
                        <div>
                            <h3 class="lf-section-title">Sesi &amp; Akun Aktif</h3>
                            <p class="lf-section-sub">Identitas pengguna &amp; isolasi tenant saat ini</p>
                        </div>
                        <StatusBadge label="roleBadgeLabel" tone="props.user and props.user.is_admin ? 'indigo' : 'teal'"/>
                    </div>

                    <dl class="lf-kv-grid">
                        <div class="lf-kv-item">
                            <dt>Nama Pengguna</dt>
                            <dd t-esc="(props.user and props.user.name) || '-'"/>
                        </div>
                        <div class="lf-kv-item">
                            <dt>Username Login</dt>
                            <dd t-esc="(props.user and props.user.username) || '-'"/>
                        </div>
                        <div class="lf-kv-item">
                            <dt>Perusahaan / Outlet</dt>
                            <dd t-esc="(props.user and props.user.company_name) || props.tenantLabel || '-'"/>
                        </div>
                        <div class="lf-kv-item">
                            <dt>Tenant Database</dt>
                            <dd t-esc="(props.user and (props.user.db || props.user.tenant)) || '-'"/>
                        </div>
                        <div class="lf-kv-item">
                            <dt>User ID</dt>
                            <dd t-esc="(props.user and props.user.uid) || '-'"/>
                        </div>
                        <div class="lf-kv-item">
                            <dt>Hak Akses Modul Web</dt>
                            <dd t-esc="rolesSummary"/>
                        </div>
                    </dl>
                </section>

                <section class="lf-card">
                    <div class="lf-section-head">
                        <div>
                            <h3 class="lf-section-title">Konfigurasi Kecepatan Layanan</h3>
                            <p class="lf-section-sub">
                                Sumber live: <code class="lf-code-inline">GET /api/laundry/service-speeds</code>
                            </p>
                        </div>
                    </div>

                    <t t-if="state.loading and state.speeds.length === 0">
                        <div class="lf-skeleton lf-skeleton-md"></div>
                        <div class="lf-skeleton lf-skeleton-block"></div>
                    </t>
                    <t t-elif="state.speeds.length === 0">
                        <div class="lf-empty-state">
                            <div class="lf-empty-title">Data kecepatan tidak tersedia</div>
                            <p class="lf-empty-text">Klik Muat Ulang untuk mengambil opsi pengerjaan terbaru.</p>
                        </div>
                    </t>
                    <t t-else="">
                        <div class="lf-speed-config-list">
                            <t t-foreach="state.speeds" t-as="sp" t-key="sp.code">
                                <div class="lf-speed-config-row">
                                    <div>
                                        <div class="lf-cell-primary" t-esc="sp.name"/>
                                        <div class="lf-cell-sub" t-esc="sp.description || '-'"/>
                                    </div>
                                    <div class="lf-speed-config-right">
                                        <StatusBadge label="sp.available ? 'Aktif' : 'Nonaktif'"
                                                     tone="sp.available ? 'success' : 'neutral'"
                                                     compact="true"/>
                                        <div class="lf-cell-sub">
                                            Biaya tambahan:
                                            <strong t-esc="sp.fee > 0 ? formatCurrency(sp.fee) : 'Gratis (Rp 0)'"/>
                                        </div>
                                    </div>
                                </div>
                            </t>
                        </div>
                    </t>
                </section>
            </div>

            <section class="lf-card">
                <div class="lf-section-head">
                    <div>
                        <h3 class="lf-section-title">Referensi Administrasi Odoo Backend</h3>
                        <p class="lf-section-sub">
                            Pengaturan dan modul operasional berikut dikelola melalui antarmuka Odoo Backend (<code class="lf-code-inline">/web</code>)
                        </p>
                    </div>
                </div>

                <div class="lf-table-wrap">
                    <table class="lf-table">
                        <thead>
                            <tr>
                                <th>Pengaturan / Fitur</th>
                                <th>Lokasi Menu di Odoo Backend</th>
                                <th>Status REST API Web</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td class="lf-cell-primary">Aktivasi &amp; Tarif Same Day Service</td>
                                <td>Konfigurasi → Pengaturan → Service Speed</td>
                                <td><StatusBadge label="'Baca-saja (/service-speeds)'" tone="'info'" compact="true"/></td>
                            </tr>
                            <tr>
                                <td class="lf-cell-primary">Batas Hari Kedaluwarsa Bahan Laundry</td>
                                <td>Konfigurasi → Pengaturan → Inventory &amp; Kedaluwarsa</td>
                                <td><StatusBadge label="'Terlihat di status batch'" tone="'teal'" compact="true"/></td>
                            </tr>
                            <tr>
                                <td class="lf-cell-primary">Jadwal Laporan Pemasukan Owner (Email/WA)</td>
                                <td>Konfigurasi → Pengaturan &amp; Laporan Pemasukan</td>
                                <td><StatusBadge label="'Belum ada endpoint REST'" tone="'neutral'" compact="true"/></td>
                            </tr>
                            <tr>
                                <td class="lf-cell-primary">Promosi &amp; Broadcast WhatsApp Terjadwal</td>
                                <td>LaundryFlow → Promosi &amp; News</td>
                                <td><StatusBadge label="'Belum ada endpoint REST'" tone="'neutral'" compact="true"/></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    `;

    static props = {
        user: { type: Object },
        tenantLabel: { type: String, optional: true },
        orderService: { type: Object },
    };

    setup() {
        this.state = useState({
            loading: true,
            error: "",
            speeds: [],
        });

        this._loadSeq = 0;
        this._destroyed = false;

        onWillStart(async () => {
            await this.loadSettingsData();
        });

        onWillUnmount(() => {
            this._destroyed = true;
        });
    }

    get roleBadgeLabel() {
        return this.props.user && this.props.user.is_admin ? "Admin / Manager" : "Staf Internal";
    }

    get odooBackendUrl() {
        const db = (this.props.user && (this.props.user.db || this.props.user.tenant)) || "";
        return db ? `/web?db=${encodeURIComponent(db)}` : "/web";
    }

    get rolesSummary() {
        const roles = this.props.user && Array.isArray(this.props.user.roles) ? this.props.user.roles : [];
        if (roles.length === 0) return this.roleBadgeLabel;
        return roles.join(", ");
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }

    async loadSettingsData() {
        const seq = ++this._loadSeq;
        this.state.loading = true;
        this.state.error = "";
        try {
            const speeds = await this.props.orderService.fetchServiceSpeeds();
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.speeds = speeds;
        } catch (err) {
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.error = (err && err.message) || "Gagal memuat konfigurasi kecepatan layanan.";
        } finally {
            if (!this._destroyed && seq === this._loadSeq) {
                this.state.loading = false;
            }
        }
    }
}
