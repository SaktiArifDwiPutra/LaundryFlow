/** @odoo-module **/

import { Component, xml } from "@odoo/owl";

export class DashboardPlaceholder extends Component {
    static template = xml`
        <div class="lf-page">
            <section class="lf-card lf-welcome-card">
                <div class="lf-badge">Phase 1 Active</div>
                <h2 class="lf-card-title">
                    Selamat datang, <t t-esc="props.user.name || props.user.username"/>
                </h2>
                <p class="lf-card-text">
                    Anda berhasil terhubung ke sesi staf operasional LaundryFlow pada toko
                    <strong t-esc="tenantDisplay"/>.
                </p>

                <div class="lf-info-grid">
                    <div class="lf-info-item">
                        <span class="lf-info-label">Pengguna</span>
                        <span class="lf-info-value" t-esc="props.user.username"/>
                    </div>
                    <div class="lf-info-item">
                        <span class="lf-info-label">Tenant / Database</span>
                        <span class="lf-info-value" t-esc="props.user.db || '-'"/>
                    </div>
                    <div class="lf-info-item">
                        <span class="lf-info-label">Peran Akses</span>
                        <span class="lf-info-value" t-esc="roleLabel"/>
                    </div>
                </div>
            </section>

            <section class="lf-card">
                <h3 class="lf-section-title">Status Pengembangan</h3>
                <p class="lf-card-text">
                    Fondasi aplikasi web OWL (autentikasi berbasis cookie, isolasi multi-tenant,
                    perlindungan CSRF, dan kerangka navigasi responsif) telah aktif.
                    Modul operasional seperti pesanan, pelanggan, pembayaran kasir, inventaris,
                    promosi, dan laporan pemasukan akan ditambahkan pada fase berikutnya.
                </p>
            </section>
        </div>
    `;

    static props = {
        user: { type: Object },
    };

    get tenantDisplay() {
        const u = this.props.user || {};
        return u.store_label || u.company_name || u.db || "-";
    }

    get roleLabel() {
        const u = this.props.user || {};
        if (u.is_admin) return "Administrator";
        if (u.is_internal) return "Staff Operasional";
        return "-";
    }
}

