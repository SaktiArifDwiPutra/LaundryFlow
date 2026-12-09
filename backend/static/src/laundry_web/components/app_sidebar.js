/** @odoo-module **/

import { Component, xml } from "@odoo/owl";

export const NAV_ITEMS = [
    { key: "dashboard", label: "Dashboard", icon: "grid" },
    { key: "pos", label: "Kasir / Order Baru", icon: "plus" },
    { key: "orders", label: "Orders", icon: "receipt" },
    { key: "customers", label: "Customers", icon: "users" },
    { key: "services", label: "Services", icon: "tag" },
    { key: "inventory", label: "Inventory", icon: "box" },
    { key: "promotions", label: "Promotions", icon: "megaphone" },
    { key: "reports", label: "Reports", icon: "chart" },
    { key: "settings", label: "Settings", icon: "sliders" },
];

export const ACTIVE_MODULES = new Set([
    "dashboard",
    "pos",
    "orders",
    "customers",
    "services",
    "inventory",
    "reports",
    "settings",
]);

export class AppSidebar extends Component {
    static template = xml`
        <aside class="lf-sidebar" t-att-class="{ 'is-open': props.mobileOpen }">
            <div class="lf-sidebar-brand">
                <div class="lf-brand-mark">LF</div>
                <div class="lf-brand-text">
                    <div class="lf-brand-name">LaundryFlow</div>
                    <div class="lf-brand-sub">Staff Operations</div>
                </div>
                <button type="button"
                        class="lf-icon-btn lf-mobile-only"
                        aria-label="Tutup menu"
                        t-on-click="() => props.onCloseMobile()">
                    ✕
                </button>
            </div>

            <nav class="lf-nav" aria-label="Navigasi utama">
                <t t-foreach="navItems" t-as="item" t-key="item.key">
                    <button type="button"
                            class="lf-nav-item"
                            t-att-class="{ 'is-active': isRouteActive(item.key) }"
                            t-on-click="() => this.onSelect(item.key)">
                        <span class="lf-nav-dot" aria-hidden="true"></span>
                        <span class="lf-nav-label" t-esc="item.label"/>
                        <t t-if="!isModuleActive(item.key)">
                            <span class="lf-nav-pill">Soon</span>
                        </t>
                    </button>
                </t>
            </nav>

            <div class="lf-sidebar-footer">
                <div class="lf-tenant-box">
                    <div class="lf-tenant-label">Active Store</div>
                    <div class="lf-tenant-value" t-esc="props.tenantLabel || '-'"/>
                </div>
            </div>
        </aside>
    `;

    static props = {
        activeRoute: { type: String },
        tenantLabel: { type: String, optional: true },
        mobileOpen: { type: Boolean },
        onNavigate: { type: Function },
        onCloseMobile: { type: Function },
    };

    get navItems() {
        return NAV_ITEMS;
    }

    isModuleActive(key) {
        return ACTIVE_MODULES.has(key);
    }

    isRouteActive(key) {
        if (this.props.activeRoute === key) return true;
        if (key === "orders" && this.props.activeRoute === "order-detail") return true;
        return false;
    }

    onSelect(routeKey) {
        this.props.onNavigate(routeKey);
        this.props.onCloseMobile();
    }
}

