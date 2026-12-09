import test from "node:test";
import assert from "node:assert/strict";

import fs from "node:fs";
import path from "node:path";

import {
    classifyUomPricingType,
    computeCumulativePaymentPreview,
    computeInventoryStats,
    computeOrderReportAnalytics,
    computePosLineSubtotal,
    filterOrdersForReport,
    formatDateOnly,
    formatDateTime,
    formatOrdersCsv,
    getExpirationMeta,
    hasActiveExpiringSoonBatch,
    isOrderToday,
    isResultTruncated,
    normalizeInitialOrderNotice,
    parseOdooDateTime,
    resolveDeliveryAddressOnCustomerSelect,
    resolveProductPricingType,
    routeNoticeToBannerState,
    syncInstantPaymentState,
    validateCustomerName,
} from "../static/src/laundry_web/utils/order_formatters.js";

test("naive Odoo UTC datetime crossing into next calendar day in WIB (+07:00)", () => {
    const dtSpace = parseOdooDateTime("2026-12-08 17:30:00");
    assert.ok(dtSpace instanceof Date);
    assert.equal(dtSpace.toISOString(), "2026-12-08T17:30:00.000Z");

    // In Asia/Jakarta (UTC+7), 17:30 UTC is 00:30 on 2026-12-09
    const wibFmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).format(dtSpace);
    assert.match(wibFmt, /^2026-12-09.*00:30/);
});

test("isOrderToday handles orders created shortly after midnight WIB accurately", () => {
    // Current instant: 2026-12-09 01:00:00 WIB == 2026-12-08T18:00:00Z
    const nowAfterMidnightWib = new Date("2026-12-08T18:00:00.000Z");

    // Order created at 00:15 WIB on 2026-12-09 (Odoo stores naive UTC 2026-12-08T17:15:00)
    assert.equal(isOrderToday("2026-12-08T17:15:00", nowAfterMidnightWib), true);
    assert.equal(isOrderToday("2026-12-08 17:15:00", nowAfterMidnightWib), true);

    // Order created at 23:45 WIB on 2026-12-08 (Odoo stores naive UTC 2026-12-08T16:45:00)
    assert.equal(isOrderToday("2026-12-08T16:45:00", nowAfterMidnightWib), false);
    assert.equal(isOrderToday("2026-12-08 16:45:00", nowAfterMidnightWib), false);
});

test("timestamps with existing Z are preserved without double-Z corruption", () => {
    const dt = parseOdooDateTime("2026-12-08T18:00:00Z");
    assert.ok(dt instanceof Date);
    assert.equal(dt.toISOString(), "2026-12-08T18:00:00.000Z");

    const dtMicros = parseOdooDateTime("2026-12-08T18:00:00.123456Z");
    assert.ok(dtMicros instanceof Date);
    assert.equal(dtMicros.toISOString(), "2026-12-08T18:00:00.123Z");
});

test("timestamps with explicit timezone offsets preserve original offset", () => {
    const dtPlus7 = parseOdooDateTime("2026-12-09T01:00:00+07:00");
    assert.ok(dtPlus7 instanceof Date);
    assert.equal(dtPlus7.toISOString(), "2026-12-08T18:00:00.000Z");

    const dtCompactOffset = parseOdooDateTime("2026-12-09 01:00:00+0700");
    assert.ok(dtCompactOffset instanceof Date);
    assert.equal(dtCompactOffset.toISOString(), "2026-12-08T18:00:00.000Z");

    const dtMinus5 = parseOdooDateTime("2026-12-08T13:00:00-05:00");
    assert.ok(dtMinus5 instanceof Date);
    assert.equal(dtMinus5.toISOString(), "2026-12-08T18:00:00.000Z");
});

test("invalid and empty date values are handled safely", () => {
    for (const bad of ["", "   ", null, undefined, "invalid-date", "2026-02-30 10:00:00", "2026-13-01T00:00:00Z"]) {
        assert.equal(parseOdooDateTime(bad), null);
        assert.equal(isOrderToday(bad), false);
    }
    assert.equal(formatDateTime(""), "-");
    assert.equal(formatDateTime(null), "-");
    assert.equal(formatDateTime("not-a-date"), "not-a-date");
});

test("computeCumulativePaymentPreview preserves cumulative backend contract on partial payments", () => {
    // Paying remaining Rp 60,000 on an order with Rp 40,000 already paid sends cumulative Rp 100,000
    const settled = computeCumulativePaymentPreview({
        totalAmount: 100000,
        alreadyPaid: 40000,
        newInstallment: 60000,
        paymentMethod: "cash",
    });
    assert.equal(settled.isValid, true);
    assert.equal(settled.cumulativeAmount, 100000);
    assert.equal(settled.remainingDue, 0);
    assert.equal(settled.changeAmount, 0);
    assert.equal(settled.willBePaid, true);

    // Second partial installment
    const secondPartial = computeCumulativePaymentPreview({
        totalAmount: 100000,
        alreadyPaid: 40000,
        newInstallment: 30000,
        paymentMethod: "qris",
    });
    assert.equal(secondPartial.cumulativeAmount, 70000);
    assert.equal(secondPartial.remainingDue, 30000);
    assert.equal(secondPartial.willBePaid, false);

    // Cash overpayment calculates change accurately
    const overpaid = computeCumulativePaymentPreview({
        totalAmount: 100000,
        alreadyPaid: 40000,
        newInstallment: 80000,
        paymentMethod: "cash",
    });
    assert.equal(overpaid.cumulativeAmount, 120000);
    assert.equal(overpaid.remainingDue, 0);
    assert.equal(overpaid.changeAmount, 20000);

    // Invalid / zero / negative input
    assert.equal(
        computeCumulativePaymentPreview({ totalAmount: 100000, alreadyPaid: 0, newInstallment: 0 }).isValid,
        false
    );
    assert.equal(
        computeCumulativePaymentPreview({ totalAmount: 100000, alreadyPaid: 0, newInstallment: -5000 }).isValid,
        false
    );
});

test("computePosLineSubtotal matches backend unit, weight, set, and carpet area formulas", () => {
    assert.equal(
        computePosLineSubtotal({ pricing_type: "weight", unit_price: 8000, quantity: 3.5 }),
        28000
    );
    assert.equal(
        computePosLineSubtotal({ pricing_type: "area", unit_price: 15000, length: 2, width: 3, quantity: 2 }),
        180000
    );
    assert.equal(
        computePosLineSubtotal({ pricing_type: "area", unit_price: 15000, length: 0, width: 3, quantity: 1 }),
        0
    );
});

test("normalizeInitialOrderNotice preserves warning, error, and success notice types", () => {
    assert.deepEqual(
        normalizeInitialOrderNotice({ type: "warning", message: "Order saved, payment failed" }),
        { type: "warning", message: "Order saved, payment failed" }
    );
    assert.deepEqual(
        normalizeInitialOrderNotice({ type: "error", message: "Fatal payment error" }),
        { type: "error", message: "Fatal payment error" }
    );
    assert.deepEqual(
        normalizeInitialOrderNotice({ type: "success", message: "Order created" }),
        { type: "success", message: "Order created" }
    );
    assert.deepEqual(normalizeInitialOrderNotice("Legacy notice"), {
        type: "success",
        message: "Legacy notice",
    });
    assert.equal(normalizeInitialOrderNotice(null), null);
    assert.equal(normalizeInitialOrderNotice("   "), null);
});

test("syncInstantPaymentState keeps auto amount synchronized and resets cleanly when toggled", () => {
    // 1. Toggle ON -> starts at estimatedTotal
    let st = syncInstantPaymentState({
        recordPaymentNow: true,
        paymentAmountMode: "auto",
        currentAmount: "",
        estimatedTotal: 20000,
    });
    assert.deepEqual(st, { paymentAmountMode: "auto", amountPaid: "20000" });

    // 2. Cart/speed/delivery total increases -> auto syncs to new total
    st = syncInstantPaymentState({
        recordPaymentNow: true,
        paymentAmountMode: st.paymentAmountMode,
        currentAmount: st.amountPaid,
        estimatedTotal: 45000,
    });
    assert.deepEqual(st, { paymentAmountMode: "auto", amountPaid: "45000" });

    // 3. Toggle OFF -> resets to empty and auto
    st = syncInstantPaymentState({
        recordPaymentNow: false,
        paymentAmountMode: "manual",
        currentAmount: "15000",
        estimatedTotal: 45000,
    });
    assert.deepEqual(st, { paymentAmountMode: "auto", amountPaid: "" });

    // 4. Toggle back ON after total changed -> reflects new total, not old 15000
    st = syncInstantPaymentState({
        recordPaymentNow: true,
        paymentAmountMode: st.paymentAmountMode,
        currentAmount: st.amountPaid,
        estimatedTotal: 60000,
    });
    assert.deepEqual(st, { paymentAmountMode: "auto", amountPaid: "60000" });

    // 5. Manual partial payment mode preserves user's custom input
    st = syncInstantPaymentState({
        recordPaymentNow: true,
        paymentAmountMode: "manual",
        currentAmount: "30000",
        estimatedTotal: 60000,
    });
    assert.deepEqual(st, { paymentAmountMode: "manual", amountPaid: "30000" });
});

test("resolveDeliveryAddressOnCustomerSelect synchronizes address when switching customers", () => {
    const custA = { id: 10, name: "Ani", street: "Jl. Mawar 1", city: "Jakarta" };
    const custB = { id: 20, name: "Budi", street: "Jl. Melati 9", city: "Bandung" };
    const custNoAddr = { id: 30, name: "Citra", street: "", city: "" };

    // Selecting Customer B replaces Customer A's address
    const resB = resolveDeliveryAddressOnCustomerSelect({
        prevCustomerId: custA.id,
        nextCustomer: custB,
        currentAddress: "Jl. Mawar 1, Jakarta",
        deliveryAddressEditedManually: true,
    });
    assert.equal(resB.deliveryAddress, "Jl. Melati 9, Bandung");
    assert.equal(resB.deliveryAddressEditedManually, false);

    // Selecting Customer with empty address clears previous customer's address
    const resEmpty = resolveDeliveryAddressOnCustomerSelect({
        prevCustomerId: custB.id,
        nextCustomer: custNoAddr,
        currentAddress: "Jl. Melati 9, Bandung",
        deliveryAddressEditedManually: true,
    });
    assert.equal(resEmpty.deliveryAddress, "");
    assert.equal(resEmpty.deliveryAddressEditedManually, false);

    // Same customer with manual edit preserves custom edit
    const resSame = resolveDeliveryAddressOnCustomerSelect({
        prevCustomerId: custA.id,
        nextCustomer: custA,
        currentAddress: "Jl. Mawar 1 Blok C",
        deliveryAddressEditedManually: true,
    });
    assert.equal(resSame.deliveryAddress, "Jl. Mawar 1 Blok C");
    assert.equal(resSame.deliveryAddressEditedManually, true);
});

test("classifyUomPricingType and resolveProductPricingType handle canonical UoMs without substring traps", () => {
    assert.equal(classifyUomPricingType("kg"), "weight");
    assert.equal(classifyUomPricingType("Kilogram"), "weight");
    assert.equal(classifyUomPricingType(" gram "), "weight");
    assert.equal(classifyUomPricingType("m²"), "area");
    assert.equal(classifyUomPricingType("m2"), "area");
    assert.equal(classifyUomPricingType("Meter Persegi"), "area");
    assert.equal(classifyUomPricingType("sqm"), "area");
    assert.equal(classifyUomPricingType("Set"), "set");
    // Unrelated units containing 'g' (e.g., "bag") must NOT misclassify as weight
    assert.equal(classifyUomPricingType("bag"), "unit");
    assert.equal(classifyUomPricingType("pasang"), "unit");
    assert.equal(classifyUomPricingType("pcs"), "unit");
    assert.equal(resolveProductPricingType({ uom: "Kilogram", pricing_type: "unit" }), "weight");
});

test("validateCustomerName rejects digits and invalid characters before submission", () => {
    assert.equal(validateCustomerName("Budi Santoso").valid, true);
    assert.equal(validateCustomerName("R.A. Kartini-O'Connor").valid, true);
    assert.equal(validateCustomerName("Budi12").valid, false);
    assert.equal(validateCustomerName("12345").valid, false);
    assert.equal(validateCustomerName("   ").valid, false);
});

test("app.js clears orderDetailNotice during popstate browser history navigation", () => {
    const appPath = path.resolve(
        path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
        "../static/src/laundry_web/app.js"
    );
    const appSource = fs.readFileSync(appPath, "utf-8");
    const popMatch = appSource.match(/this\._onPopState\s*=\s*\(\)\s*=>\s*\{([\s\S]*?)\};/);
    assert.ok(popMatch, "Expected _onPopState handler in app.js");
    assert.match(popMatch[1], /this\.state\.orderDetailNotice\s*=\s*null/);
});

function readLaundryWebFile(relPath) {
    const filePath = path.resolve(
        path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
        "../static/src/laundry_web",
        relPath
    );
    return fs.readFileSync(filePath, "utf-8");
}

test("isResultTruncated and customers_page.js use max limit 50 with distinct truncation warning", () => {
    assert.equal(isResultTruncated(new Array(50).fill({}), 50), true);
    assert.equal(isResultTruncated(new Array(49).fill({}), 50), false);
    assert.equal(isResultTruncated([], 50), false);
    assert.equal(isResultTruncated(null, 50), false);
    assert.equal(isResultTruncated(new Array(10).fill({}), 0), false);

    const customersSource = readLaundryWebFile("pages/customers_page.js");
    assert.match(customersSource, /export const CUSTOMER_SEARCH_LIMIT\s*=\s*50\b/);
    assert.match(customersSource, /limit:\s*CUSTOMER_SEARCH_LIMIT/);
    assert.match(
        customersSource,
        /get isSearchTruncated\(\)[\s\S]*?!this\.state\.searchError[\s\S]*?isResultTruncated\(this\.state\.customers,\s*CUSTOMER_SEARCH_LIMIT\)/
    );
    assert.match(customersSource, /<t t-if="isSearchTruncated">[\s\S]*?class="lf-inline-note"/);
});

test("create_order_page.js exposes POS truncation limits and warnings for catalog (100) and customers (10)", () => {
    assert.equal(isResultTruncated(new Array(100).fill({}), 100), true);
    assert.equal(isResultTruncated(new Array(99).fill({}), 100), false);
    assert.equal(isResultTruncated(new Array(10).fill({}), 10), true);
    assert.equal(isResultTruncated(new Array(9).fill({}), 10), false);

    const posSource = readLaundryWebFile("pages/create_order_page.js");
    assert.match(posSource, /export const POS_CUSTOMER_SEARCH_LIMIT\s*=\s*10\b/);
    assert.match(posSource, /export const POS_PRODUCT_CATALOG_LIMIT\s*=\s*100\b/);
    assert.match(posSource, /limit:\s*POS_CUSTOMER_SEARCH_LIMIT/);
    assert.match(posSource, /limit:\s*POS_PRODUCT_CATALOG_LIMIT/);
    assert.match(
        posSource,
        /get isCustomerResultsTruncated\(\)[\s\S]*?!this\.state\.customerSearchError[\s\S]*?isResultTruncated\(this\.state\.customerResults,\s*POS_CUSTOMER_SEARCH_LIMIT\)/
    );
    assert.match(
        posSource,
        /get isCatalogTruncated\(\)[\s\S]*?!this\.state\.catalogError[\s\S]*?isResultTruncated\(this\.state\.products,\s*POS_PRODUCT_CATALOG_LIMIT\)/
    );
    assert.match(posSource, /<t t-if="isCustomerResultsTruncated">[\s\S]*?class="lf-inline-note"/);
    assert.match(posSource, /<t t-if="isCatalogTruncated">[\s\S]*?class="lf-inline-note"/);
});

test("routeNoticeToBannerState routes notice types cleanly and order_detail_page.js re-processes initialNotice on orderId change", () => {
    assert.deepEqual(routeNoticeToBannerState({ type: "success", message: "Order dibuat." }), {
        actionSuccess: "Order dibuat.",
        actionWarning: "",
        actionError: "",
    });
    assert.deepEqual(routeNoticeToBannerState({ type: "warning", message: "Pembayaran gagal." }), {
        actionSuccess: "",
        actionWarning: "Pembayaran gagal.",
        actionError: "",
    });
    assert.deepEqual(routeNoticeToBannerState({ type: "error", message: "Gagal memuat." }), {
        actionSuccess: "",
        actionWarning: "",
        actionError: "Gagal memuat.",
    });
    assert.deepEqual(routeNoticeToBannerState(null), {
        actionSuccess: "",
        actionWarning: "",
        actionError: "",
    });

    const detailSource = readLaundryWebFile("pages/order_detail_page.js");
    assert.match(
        detailSource,
        /applyInitialNotice\(notice\)\s*\{[\s\S]*?routeNoticeToBannerState\(notice\)/
    );
    assert.match(
        detailSource,
        /onWillUpdateProps\(async \(nextProps\) => \{[\s\S]*?if \(nextProps\.orderId !== this\.props\.orderId\) \{[\s\S]*?this\.resetOrderState\(\);[\s\S]*?this\.applyInitialNotice\(nextProps\.initialNotice\);[\s\S]*?await this\.loadAll\(nextProps\.orderId,\s*\{\s*resetPhone:\s*true\s*\}\);/
    );
});

test("validateCustomerName supports live validation transition and create_order_page.js renders live quickCustomerNameError", () => {
    // Invalid while typing -> clears when fixed -> non-blocking empty before submit
    assert.equal(validateCustomerName("Budi12").valid, false);
    assert.equal(validateCustomerName("Budi Santoso").valid, true);
    assert.equal(validateCustomerName("").valid, false);

    const posSource = readLaundryWebFile("pages/create_order_page.js");
    assert.match(
        posSource,
        /get quickCustomerNameError\(\)[\s\S]*?const raw = this\.state\.quickCustomer\.name;[\s\S]*?if \(!raw \|\| !raw\.trim\(\)\) return "";[\s\S]*?const check = validateCustomerName\(raw\);[\s\S]*?return check\.valid \? "" : check\.message;/
    );
    assert.match(
        posSource,
        /<t t-if="quickCustomerNameError">[\s\S]*?<div class="lf-field-error" role="alert" t-esc="quickCustomerNameError"\s*\/>/
    );
    // HTTP 409 duplicate recovery path remains intact
    assert.match(posSource, /err\.status === 409/);
});

test("computeInventoryStats, getExpirationMeta, and formatDateOnly summarize inventory and batch status accurately", () => {
    assert.deepEqual(getExpirationMeta("expired"), { label: "Kedaluwarsa", tone: "danger" });
    assert.deepEqual(getExpirationMeta("expiring_soon"), { label: "Segera Kedaluwarsa", tone: "warning" });
    assert.deepEqual(getExpirationMeta("safe"), { label: "Aman", tone: "success" });
    assert.deepEqual(getExpirationMeta("unknown"), { label: "Tanpa Tanggal Exp", tone: "neutral" });

    assert.equal(formatDateOnly(""), "-");
    assert.notEqual(formatDateOnly("2026-12-09"), "-");

    const stats = computeInventoryStats([
        {
            id: 1,
            quantity_on_hand: 3,
            purchase_price: 25000,
            is_low_stock: true,
            has_expired_batches: false,
            batches: [{ expiration_status: "expiring_soon" }, { expiration_status: "safe" }],
        },
        {
            id: 2,
            quantity_on_hand: 10,
            purchase_price: 15000,
            is_low_stock: false,
            has_expired_batches: true,
            batches: [{ expiration_status: "expired" }],
        },
    ]);
    assert.deepEqual(stats, {
        totalItems: 2,
        lowStockCount: 1,
        expiredItemCount: 1,
        expiringSoonItemCount: 1,
        totalBatches: 3,
        totalStockValue: 225000,
    });
});

test("filterOrdersForReport and computeOrderReportAnalytics match backend revenue and WIB date boundaries", () => {
    // 2026-12-09 10:00 WIB -> 2026-12-09T03:00:00Z
    const now = new Date("2026-12-09T03:00:00.000Z");
    const orders = [
        {
            id: 1,
            name: "LDR/2026/001",
            order_date: "2026-12-08 17:30:00", // 2026-12-09 00:30 WIB (today)
            state: "completed",
            payment_status: "paid",
            payment_method: "qris",
            service_speed: "same_day",
            delivery_type: "delivery",
            total_amount: 50000,
            amount_paid: 60000, // cash change / excess capped at total_amount
            amount_due: 0,
        },
        {
            id: 2,
            name: "LDR/2026/002",
            order_date: "2026-12-08 10:00:00", // 2026-12-08 17:00 WIB (yesterday)
            state: "washing",
            payment_status: "partial",
            payment_method: "cash",
            service_speed: "regular",
            delivery_type: "pickup",
            total_amount: 40000,
            amount_paid: 15000,
            amount_due: 25000,
        },
        {
            id: 3,
            name: "LDR/2026/003",
            order_date: "2026-12-09 01:00:00", // 2026-12-09 08:00 WIB (today, cancelled)
            state: "cancelled",
            payment_status: "unpaid",
            payment_method: null,
            service_speed: "regular",
            delivery_type: "pickup",
            total_amount: 30000,
            amount_paid: 0,
            amount_due: 30000,
        },
    ];

    const todayOnly = filterOrdersForReport(orders, { range: "today" }, now);
    assert.deepEqual(
        todayOnly.map((o) => o.id),
        [1, 3]
    );

    const analytics = computeOrderReportAnalytics(orders);
    assert.equal(analytics.activeOrdersCount, 2);
    assert.equal(analytics.cancelledOrdersCount, 1);
    assert.equal(analytics.totalRevenue, 90000);
    assert.equal(analytics.totalPaidAmount, 65000);
    assert.equal(analytics.totalUnpaidAmount, 25000);
    assert.equal(analytics.paidOrdersCount, 1);
    assert.equal(analytics.partialOrdersCount, 1);
    assert.equal(analytics.unpaidOrdersCount, 0);
    assert.equal(analytics.byMethod.qris, 50000);
    assert.equal(analytics.byMethod.cash, 15000);
    assert.deepEqual(analytics.bySpeed.same_day, { count: 1, amount: 50000 });
    assert.deepEqual(analytics.byDelivery.delivery, { count: 1, amount: 50000 });
});

test("formatOrdersCsv quotes delimiters and neutralizes spreadsheet formulas", () => {
    const csv = formatOrdersCsv([
        {
            name: "LDR/2026/010",
            order_date: "2026-12-09 02:00:00",
            partner_name: "=cmd|' /C calc'!A0, Jr",
            partner_phone: "081234567890",
            service_speed: "regular",
            delivery_type: "pickup",
            state: "received",
            payment_status: "unpaid",
            payment_method: null,
            total_amount: 25000,
            amount_paid: 0,
            amount_due: 25000,
        },
    ]);
    const rows = csv.split("\r\n");
    assert.equal(rows.length, 2);
    assert.match(rows[1], /"'=cmd\|' \/C calc'!A0, Jr"/);
});

test("Phase 4 modules (inventory, reports, settings) are wired into sidebar, app router, and manifest", () => {
    const sidebarSource = readLaundryWebFile("components/app_sidebar.js");
    for (const key of ["inventory", "reports", "settings"]) {
        assert.match(sidebarSource, new RegExp(`"${key}"`));
    }
    // Promotions has no backend REST endpoint and must remain inactive
    assert.doesNotMatch(sidebarSource, /ACTIVE_MODULES[\s\S]*"promotions"/);

    const appSource = fs.readFileSync(
        path.resolve(
            path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
            "../static/src/laundry_web/app.js"
        ),
        "utf-8"
    );
    assert.match(appSource, /InventoryService/);
    assert.match(appSource, /<InventoryPage\b/);
    assert.match(appSource, /<ReportsPage\b/);
    assert.match(appSource, /<SettingsPage\b/);

    const manifestSource = fs.readFileSync(
        path.resolve(
            path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
            "../__manifest__.py"
        ),
        "utf-8"
    );
    for (const asset of [
        "services/inventory_service.js",
        "pages/inventory_page.js",
        "pages/reports_page.js",
        "pages/settings_page.js",
    ]) {
        assert.match(manifestSource, new RegExp(asset.replace("/", "\\/")));
    }
});

test("StatusBadge declares all used props (type, value, label, tone, compact) across all pages", () => {
    const badgeSource = readLaundryWebFile("components/status_badge.js");
    for (const propName of ["type", "value", "label", "tone", "compact"]) {
        assert.match(badgeSource, new RegExp(`\\b${propName}:\\s*\\{`));
    }
    assert.match(badgeSource, /this\.props\.type === "expiration"/);

    const declaredProps = new Set(["type", "value", "label", "tone", "compact"]);
    const pageFiles = [
        "pages/dashboard_page.js",
        "pages/orders_page.js",
        "pages/order_detail_page.js",
        "pages/inventory_page.js",
        "pages/reports_page.js",
        "pages/settings_page.js",
    ];
    for (const rel of pageFiles) {
        const src = readLaundryWebFile(rel);
        const matches = src.matchAll(/<StatusBadge\s+([\s\S]*?)\/>/g);
        for (const m of matches) {
            const attrs = m[1].matchAll(/\b([a-zA-Z_][a-zA-Z0-9_-]*)\s*=/g);
            for (const a of attrs) {
                assert.ok(
                    declaredProps.has(a[1]),
                    `Undeclared StatusBadge prop "${a[1]}" in ${rel}`
                );
            }
        }
    }
});

test("hasActiveExpiringSoonBatch ignores depleted zero-qty batches and flags active expiring_soon stock", () => {
    assert.equal(
        hasActiveExpiringSoonBatch({
            batches: [{ lot_id: 1, expiration_status: "expiring_soon", quantity: 0 }],
        }),
        false
    );
    assert.equal(
        hasActiveExpiringSoonBatch({
            batches: [{ lot_id: 2, expiration_status: "expiring_soon", quantity: 2.5 }],
        }),
        true
    );
    const stats = computeInventoryStats([
        {
            id: 1,
            quantity_on_hand: 5,
            purchase_price: 10000,
            is_low_stock: false,
            has_expired_batches: false,
            batches: [{ expiration_status: "expiring_soon", quantity: 0 }],
        },
    ]);
    assert.equal(stats.expiringSoonItemCount, 0);
});

test("formatOrdersCsv neutralizes leading-whitespace formulas and ReportsPage flags inverted custom date ranges", () => {
    const csv = formatOrdersCsv([
        {
            name: "LDR/2026/011",
            order_date: "2026-12-09 02:00:00",
            partner_name: " =HYPERLINK(\"http://evil\")",
            partner_phone: " +628123",
            service_speed: "regular",
            delivery_type: "pickup",
            state: "received",
            payment_status: "unpaid",
            payment_method: null,
            total_amount: 15000,
            amount_paid: 0,
            amount_due: 15000,
        },
    ]);
    const rows = csv.split("\r\n");
    assert.match(rows[1], /"' =HYPERLINK/);
    assert.match(rows[1], /,' \+628123,/);

    const reportsSource = readLaundryWebFile("pages/reports_page.js");
    assert.match(reportsSource, /get isCustomRangeInvalid\(\)/);
    assert.match(reportsSource, /t-if="isCustomRangeInvalid"/);
});

test("SettingsPage preserves active tenant database in Odoo Backend URL", () => {
    const settingsSource = readLaundryWebFile("pages/settings_page.js");
    assert.match(settingsSource, /t-att-href="odooBackendUrl"/);
    assert.match(settingsSource, /get odooBackendUrl\(\)/);
    assert.match(settingsSource, /\/web\?db=\$\{encodeURIComponent\(db\)\}/);
});

