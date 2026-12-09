/** @odoo-module **/

import { Component, xml } from "@odoo/owl";

export class ModulePlaceholder extends Component {
    static template = xml`
        <div class="lf-page">
            <section class="lf-card lf-empty-card">
                <div class="lf-badge lf-badge-neutral">Memerlukan Endpoint Backend</div>
                <h2 class="lf-card-title" t-esc="props.title"/>
                <p class="lf-card-text">
                    Modul <strong t-esc="props.title"/> belum diaktifkan di antarmuka web karena model Odoo terkait belum
                    mengekspos endpoint REST API khusus untuk web &amp; mobile. Gunakan menu Odoo Backend atau hubungi
                    pengembang backend untuk menambahkan endpoint API-nya.
                </p>
                <button type="button"
                        class="lf-btn lf-btn-secondary"
                        t-on-click="() => props.onBackToDashboard()">
                    Kembali ke Dashboard
                </button>
            </section>
        </div>
    `;

    static props = {
        title: { type: String },
        onBackToDashboard: { type: Function },
    };
}

