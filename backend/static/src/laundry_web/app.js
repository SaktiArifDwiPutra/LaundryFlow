/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, useState, xml } from "@odoo/owl";

import { AppHeader } from "./components/app_header";
import { AppSidebar, NAV_ITEMS } from "./components/app_sidebar";
import { LoadingScreen } from "./components/loading_screen";
import { CreateOrderPage } from "./pages/create_order_page";
import { CustomersPage } from "./pages/customers_page";
import { DashboardPage } from "./pages/dashboard_page";
import { InventoryPage } from "./pages/inventory_page";
import { LoginPage } from "./pages/login_page";
import { ModulePlaceholder } from "./pages/module_placeholder";
import { OrderDetailPage } from "./pages/order_detail_page";
import { OrdersPage } from "./pages/orders_page";
import { ReportsPage } from "./pages/reports_page";
import { ServicesPage } from "./pages/services_page";
import { SettingsPage } from "./pages/settings_page";
import { ApiError } from "./services/api_client";
import { createAuthContext } from "./services/auth_service";
import { CustomerService } from "./services/customer_service";
import { InventoryService } from "./services/inventory_service";
import { OrderService } from "./services/order_service";
import { ProductService } from "./services/product_service";

const VALID_APP_ROUTES = new Set(NAV_ITEMS.map((item) => item.key));

export class LaundryFlowApp extends Component {
    static components = {
        LoadingScreen,
        LoginPage,
        AppSidebar,
        AppHeader,
        DashboardPage,
        CreateOrderPage,
        OrdersPage,
        OrderDetailPage,
        CustomersPage,
        ServicesPage,
        InventoryPage,
        ReportsPage,
        SettingsPage,
        ModulePlaceholder,
    };

    static template = xml`
        <t t-if="state.bootstrapping">
            <LoadingScreen message="'Memeriksa sesi LaundryFlow...'"/>
        </t>
        <t t-elif="state.startupError">
            <div class="lf-loading-screen">
                <div class="lf-card lf-error-card">
                    <h2 class="lf-card-title">Gagal Memuat Aplikasi</h2>
                    <p class="lf-card-text" t-esc="state.startupError"/>
                    <button type="button" class="lf-btn lf-btn-primary" t-on-click="initSession">
                        Coba Lagi
                    </button>
                </div>
            </div>
        </t>
        <t t-elif="!state.user">
            <LoginPage auth="auth"
                       initialDb="preferredDb"
                       notice="state.authNotice"
                       onTenantChange="(db) => this.handleTenantChange(db)"
                       onLoginSuccess="(u) => this.handleLoginSuccess(u)"/>
        </t>
        <t t-else="">
            <div class="lf-shell">
                <t t-if="state.mobileMenuOpen">
                    <div class="lf-backdrop" t-on-click="closeMobileMenu"/>
                </t>

                <AppSidebar activeRoute="state.route"
                            tenantLabel="tenantDisplay"
                            mobileOpen="state.mobileMenuOpen"
                            onNavigate="(r) => this.navigate(r)"
                            onCloseMobile="() => this.closeMobileMenu()"/>

                <div class="lf-main">
                    <AppHeader pageTitle="currentPageTitle"
                               tenantLabel="tenantDisplay"
                               user="state.user"
                               loggingOut="state.loggingOut"
                               onOpenMobile="() => this.openMobileMenu()"
                               onLogout="() => this.handleLogout()"/>

                    <main class="lf-content">
                        <t t-if="state.actionError">
                            <div class="lf-page-alert">
                                <div class="lf-alert lf-alert-error" role="alert">
                                    <span t-esc="state.actionError"/>
                                </div>
                            </div>
                        </t>

                        <t t-if="state.route === 'dashboard'">
                            <DashboardPage user="state.user"
                                           orderService="orderService"
                                           onNavigateOrders="(opts) => this.openOrders(opts)"
                                           onOpenOrder="(id) => this.openOrderDetail(id)"
                                           onCreateOrder="() => this.openPos()"/>
                        </t>
                        <t t-elif="state.route === 'pos'">
                            <CreateOrderPage customerService="customerService"
                                             productService="productService"
                                             orderService="orderService"
                                             initialCustomer="state.posInitialCustomer"
                                             onOrderCreated="(id, notice) => this.handleOrderCreated(id, notice)"/>
                        </t>
                        <t t-elif="state.route === 'orders'">
                            <OrdersPage orderService="orderService"
                                        initialStateFilter="state.ordersInitialFilter"
                                        onOpenOrder="(id) => this.openOrderDetail(id)"
                                        onCreateOrder="() => this.openPos()"/>
                        </t>
                        <t t-elif="state.route === 'order-detail' and state.selectedOrderId">
                            <OrderDetailPage orderId="state.selectedOrderId"
                                             orderService="orderService"
                                             initialNotice="state.orderDetailNotice"
                                             onBack="() => this.openOrders({})"/>
                        </t>
                        <t t-elif="state.route === 'customers'">
                            <CustomersPage customerService="customerService"
                                           onCreateOrderForCustomer="(c) => this.openPos(c)"/>
                        </t>
                        <t t-elif="state.route === 'services'">
                            <ServicesPage user="state.user"
                                          productService="productService"/>
                        </t>
                        <t t-elif="state.route === 'inventory'">
                            <InventoryPage inventoryService="inventoryService"/>
                        </t>
                        <t t-elif="state.route === 'reports'">
                            <ReportsPage orderService="orderService"
                                         onOpenOrder="(id) => this.openOrderDetail(id)"/>
                        </t>
                        <t t-elif="state.route === 'settings'">
                            <SettingsPage user="state.user"
                                          tenantLabel="tenantDisplay"
                                          orderService="orderService"/>
                        </t>
                        <t t-else="">
                            <ModulePlaceholder title="currentPageTitle"
                                               onBackToDashboard="() => this.navigate('dashboard')"/>
                        </t>
                    </main>
                </div>
            </div>
        </t>
    `;

    setup() {
        const { boot, api, auth } = createAuthContext((message) => {
            this.handleUnauthorized(message);
        });
        this.boot = boot;
        this.api = api;
        this.auth = auth;
        this.orderService = new OrderService(api);
        this.customerService = new CustomerService(api);
        this.productService = new ProductService(api);
        this.inventoryService = new InventoryService(api);

        const initialParsed = this.parseRouteFromPath(window.location.pathname);

        this.state = useState({
            bootstrapping: true,
            startupError: "",
            user: null,
            route: initialParsed.route,
            selectedOrderId: initialParsed.orderId,
            orderDetailNotice: null,
            ordersInitialFilter: "all",
            posInitialCustomer: null,
            selectedDb: this._readUrlDb() || (boot && boot.currentDb) || "",
            authNotice: "",
            actionError: "",
            mobileMenuOpen: false,
            loggingOut: false,
        });

        this._onPopState = () => {
            this.state.orderDetailNotice = null;
            const parsed = this.parseRouteFromPath(window.location.pathname);
            if (!this.state.user) {
                this.state.route = "login";
                this.state.selectedOrderId = null;
            } else if (parsed.route === "login") {
                this.navigate("dashboard", { replace: true });
            } else {
                this.state.route = parsed.route;
                this.state.selectedOrderId = parsed.orderId;
            }
        };
        window.addEventListener("popstate", this._onPopState);
        onWillUnmount(() => {
            window.removeEventListener("popstate", this._onPopState);
        });

        onWillStart(async () => {
            await this.initSession();
        });
    }

    parseRouteFromPath(pathname) {
        const base = (this.boot && this.boot.basePath) || "/laundry";
        let rel = pathname || "";
        if (rel.startsWith(base)) {
            rel = rel.slice(base.length);
        }
        rel = rel.replace(/^\/+|\/+$/g, "").toLowerCase();
        if (!rel) return { route: "dashboard", orderId: null };
        const segments = rel.split("/").filter(Boolean);
        const firstSeg = segments[0];
        if (firstSeg === "login") return { route: "login", orderId: null };
        if (firstSeg === "orders" && segments.length >= 2) {
            const parsedId = Number.parseInt(segments[1], 10);
            if (Number.isFinite(parsedId) && parsedId > 0) {
                return { route: "order-detail", orderId: parsedId };
            }
        }
        if (VALID_APP_ROUTES.has(firstSeg)) return { route: firstSeg, orderId: null };
        return { route: "dashboard", orderId: null };
    }

    _readUrlDb() {
        const params = new URLSearchParams(window.location.search);
        return (params.get("db") || "").trim();
    }

    get preferredDb() {
        return this._readUrlDb() || this.state.selectedDb || (this.boot && this.boot.currentDb) || "";
    }

    handleTenantChange(db) {
        const cleanDb = (db || "").trim();
        this.state.selectedDb = cleanDb;
        if (this.boot) {
            this.boot.currentDb = cleanDb;
        }
        if (!this.state.user && this.state.route === "login") {
            this.syncUrl("login", { replace: true, db: cleanDb });
        }
    }

    syncUrl(route, { replace = false, db = null, orderId = null } = {}) {
        const base = (this.boot && this.boot.basePath) || "/laundry";
        let targetUrl = `${base}/${route}`;
        if (route === "order-detail" && orderId) {
            targetUrl = `${base}/orders/${orderId}`;
        } else if (route === "login") {
            const chosenDb = (db !== null ? db : this.preferredDb).trim();
            if (chosenDb) {
                const params = new URLSearchParams();
                params.set("db", chosenDb);
                targetUrl = `${targetUrl}?${params.toString()}`;
            }
        }
        const currentFull = `${window.location.pathname}${window.location.search}`;
        if (currentFull !== targetUrl) {
            if (replace) {
                window.history.replaceState({ route, orderId }, "", targetUrl);
            } else {
                window.history.pushState({ route, orderId }, "", targetUrl);
            }
        }
    }

    async initSession() {
        this.state.bootstrapping = true;
        this.state.startupError = "";
        try {
            const user = await this.auth.restoreSession();
            if (user) {
                this.state.user = user;
                if (user.db) {
                    this.state.selectedDb = user.db;
                    if (this.boot) {
                        this.boot.currentDb = user.db;
                    }
                }
                const parsed = this.parseRouteFromPath(window.location.pathname);
                const targetRoute = parsed.route === "login" ? "dashboard" : parsed.route;
                const targetOrderId = targetRoute === "order-detail" ? parsed.orderId : null;
                this.state.route = targetRoute;
                this.state.selectedOrderId = targetOrderId;
                this.syncUrl(targetRoute, { replace: true, orderId: targetOrderId });
            } else {
                this.state.user = null;
                this.state.selectedOrderId = null;
                this.state.route = "login";
                this.syncUrl("login", { replace: true });
            }
        } catch (err) {
            if (err instanceof ApiError && err.status === 403) {
                this.state.user = null;
                this.state.selectedOrderId = null;
                this.state.authNotice = err.message;
                this.state.route = "login";
                this.syncUrl("login", { replace: true });
            } else {
                this.state.startupError =
                    (err && err.message) || "Terjadi kesalahan saat memeriksa sesi.";
            }
        } finally {
            this.state.bootstrapping = false;
        }
    }

    handleLoginSuccess(user) {
        this.state.user = user;
        if (user && user.db) {
            this.state.selectedDb = user.db;
            if (this.boot) {
                this.boot.currentDb = user.db;
            }
        }
        this.state.authNotice = "";
        this.state.actionError = "";
        this.navigate("dashboard", { replace: true });
    }

    handleUnauthorized(message) {
        const lastDb = (this.state.user && this.state.user.db) || this.preferredDb;
        this.state.user = null;
        this.state.orderDetailNotice = null;
        this.state.mobileMenuOpen = false;
        this.state.authNotice = message || "Sesi Anda telah berakhir. Silakan login kembali.";
        this.state.route = "login";
        this.syncUrl("login", { replace: true, db: lastDb });
    }

    async handleLogout() {
        if (this.state.loggingOut) return;
        const lastDb = (this.state.user && this.state.user.db) || this.preferredDb;
        this.state.loggingOut = true;
        this.state.actionError = "";
        try {
            await this.auth.logout();
            this.state.user = null;
            this.state.orderDetailNotice = null;
            this.state.mobileMenuOpen = false;
            this.state.authNotice = "";
            this.state.selectedDb = lastDb;
            if (this.boot) {
                this.boot.currentDb = lastDb;
            }
            this.state.route = "login";
            this.syncUrl("login", { replace: true, db: lastDb });
        } catch (err) {
            this.state.actionError = (err && err.message) || "Gagal logout dari server.";
        } finally {
            this.state.loggingOut = false;
        }
    }

    openPos(customer = null) {
        this.state.posInitialCustomer = customer || null;
        this.state.selectedOrderId = null;
        this.state.orderDetailNotice = null;
        this.state.route = "pos";
        this.state.actionError = "";
        this.syncUrl("pos", { replace: false });
    }

    handleOrderCreated(orderId, notice = null) {
        const id = Number(orderId);
        if (!Number.isFinite(id) || id <= 0) {
            this.openOrders({});
            return;
        }
        this.state.posInitialCustomer = null;
        this.state.orderDetailNotice = notice || null;
        this.state.selectedOrderId = id;
        this.state.route = "order-detail";
        this.state.actionError = "";
        this.syncUrl("order-detail", { replace: true, orderId: id });
    }

    openOrders(options = {}) {
        const nextFilter = (options && options.state) || "all";
        this.state.ordersInitialFilter = nextFilter;
        this.state.selectedOrderId = null;
        this.state.orderDetailNotice = null;
        this.state.route = "orders";
        this.state.actionError = "";
        this.syncUrl("orders", { replace: false });
    }

    openOrderDetail(orderId) {
        const id = Number(orderId);
        if (!Number.isFinite(id) || id <= 0) return;
        this.state.orderDetailNotice = null;
        this.state.selectedOrderId = id;
        this.state.route = "order-detail";
        this.state.actionError = "";
        this.syncUrl("order-detail", { replace: false, orderId: id });
    }

    navigate(route, { replace = false } = {}) {
        const target = VALID_APP_ROUTES.has(route) ? route : "dashboard";
        if (target === "orders") {
            this.state.ordersInitialFilter = "all";
        }
        if (target === "pos") {
            this.state.posInitialCustomer = null;
        }
        this.state.selectedOrderId = null;
        this.state.orderDetailNotice = null;
        this.state.route = target;
        this.state.actionError = "";
        this.syncUrl(target, { replace });
    }

    openMobileMenu() {
        this.state.mobileMenuOpen = true;
    }

    closeMobileMenu() {
        this.state.mobileMenuOpen = false;
    }

    get tenantDisplay() {
        const u = this.state.user;
        if (!u) return "-";
        return u.store_label || u.company_name || u.db || "-";
    }

    get currentPageTitle() {
        if (this.state.route === "order-detail") {
            return "Detail Pesanan";
        }
        const match = NAV_ITEMS.find((item) => item.key === this.state.route);
        return match ? match.label : "Dashboard";
    }
}

