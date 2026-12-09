/** @odoo-module **/

import { Component, xml } from "@odoo/owl";

export class AppHeader extends Component {
    static template = xml`
        <header class="lf-header">
            <div class="lf-header-left">
                <button type="button"
                        class="lf-icon-btn lf-mobile-only"
                        aria-label="Buka navigasi"
                        t-on-click="() => props.onOpenMobile()">
                    ☰
                </button>
                <div>
                    <h1 class="lf-page-title" t-esc="props.pageTitle"/>
                    <div class="lf-page-breadcrumb" t-esc="props.tenantLabel"/>
                </div>
            </div>

            <div class="lf-header-right">
                <div class="lf-user-chip">
                    <div class="lf-user-avatar" t-esc="initials"/>
                    <div class="lf-user-meta">
                        <div class="lf-user-name" t-esc="props.user.name || props.user.username"/>
                        <div class="lf-user-role" t-esc="props.user.is_admin ? 'Administrator' : 'Staff Operasional'"/>
                    </div>
                </div>
                <button type="button"
                        class="lf-btn lf-btn-ghost"
                        t-att-disabled="props.loggingOut"
                        t-on-click="() => props.onLogout()">
                    <t t-if="props.loggingOut">Keluar...</t>
                    <t t-else="">Logout</t>
                </button>
            </div>
        </header>
    `;

    static props = {
        pageTitle: { type: String },
        tenantLabel: { type: String },
        user: { type: Object },
        loggingOut: { type: Boolean, optional: true },
        onOpenMobile: { type: Function },
        onLogout: { type: Function },
    };

    get initials() {
        const name = (this.props.user && (this.props.user.name || this.props.user.username)) || "LF";
        const parts = String(name).trim().split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return String(name).slice(0, 2).toUpperCase();
    }
}

