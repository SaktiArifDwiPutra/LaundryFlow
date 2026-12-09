/** @odoo-module **/

export const ORDER_STATUS_ORDER = [
    "received",
    "washing",
    "drying",
    "ironing",
    "ready",
    "out_for_delivery",
    "completed",
];

export const ORDER_STATUS_GROUPS = {
    "group:in_progress": ["received", "washing", "drying", "ironing"],
    "group:ready_all": ["ready", "out_for_delivery"],
};

export const ORDER_STATUS_GROUP_LABELS = {
    "group:in_progress": "Sedang Diproses (Semua Tahap)",
    "group:ready_all": "Siap Diambil / Diantar (Semua)",
};

export const ORDER_STATUS_META = {
    received: {
        label: "Diterima",
        shortLabel: "Diterima",
        tone: "info",
    },
    washing: {
        label: "Sedang Dicuci",
        shortLabel: "Dicuci",
        tone: "indigo",
    },
    drying: {
        label: "Pengeringan",
        shortLabel: "Kering",
        tone: "cyan",
    },
    ironing: {
        label: "Penyetrikaan",
        shortLabel: "Setrika",
        tone: "violet",
    },
    ready: {
        label: "Siap Diambil / Diantar",
        shortLabel: "Siap",
        tone: "teal",
    },
    out_for_delivery: {
        label: "Dalam Pengiriman",
        shortLabel: "Diantar",
        tone: "orange",
    },
    completed: {
        label: "Selesai",
        shortLabel: "Selesai",
        tone: "success",
    },
    cancelled: {
        label: "Dibatalkan",
        shortLabel: "Batal",
        tone: "danger",
    },
};

export const ORDER_ACTION_LABELS = {
    washing: "Mulai Cuci",
    drying: "Lanjut Pengeringan",
    ironing: "Lanjut Setrika",
    ready: "Tandai Siap",
    out_for_delivery: "Mulai Pengiriman",
    completed: "Selesaikan Pesanan",
    cancelled: "Batalkan Pesanan",
};

export const PAYMENT_STATUS_META = {
    unpaid: { label: "Belum Lunas", tone: "danger" },
    partial: { label: "Bayar Sebagian", tone: "warning" },
    paid: { label: "Lunas", tone: "success" },
};

export const PAYMENT_METHOD_LABELS = {
    cash: "Tunai (Cash)",
    qris: "QRIS",
    transfer: "Transfer Bank",
};

export const DELIVERY_TYPE_LABELS = {
    pickup: "Ambil di Tempat",
    delivery: "Antar Kurir",
};

export const SERVICE_SPEED_LABELS = {
    regular: "Reguler",
    same_day: "Same Day",
};

export const PRICING_TYPE_LABELS = {
    weight: "Per Kg (Berat)",
    unit: "Per Pcs (Satuan)",
    set: "Per Set",
    area: "Per M² (Luas)",
};

export const CANONICAL_PRICING_TYPES = new Set(["weight", "area", "set", "unit"]);

const WEIGHT_UOMS = new Set(["kg", "kilogram", "g", "gram"]);
const AREA_UOMS = new Set(["m²", "m2", "meter persegi", "sqm"]);
const SET_UOMS = new Set(["set"]);

/**
 * Exact normalized UoM -> pricing_type classification matching product_controller serialization.
 * Avoids broad substring matching (e.g., "bag" containing "g").
 */
export function classifyUomPricingType(uomName) {
    const clean = typeof uomName === "string" ? uomName.trim().toLowerCase() : "";
    if (!clean) return "unit";
    if (WEIGHT_UOMS.has(clean)) return "weight";
    if (AREA_UOMS.has(clean)) return "area";
    if (SET_UOMS.has(clean)) return "set";
    return "unit";
}

export function resolveProductPricingType(product) {
    if (!product) return "unit";
    if (typeof product.uom === "string" && product.uom.trim()) {
        return classifyUomPricingType(product.uom);
    }
    if (typeof product.pricing_type === "string" && CANONICAL_PRICING_TYPES.has(product.pricing_type)) {
        return product.pricing_type;
    }
    return "unit";
}

export const WA_TEMPLATE_OPTIONS = [
    { key: "invoice", label: "Nota / Tagihan Pesanan" },
    { key: "ready", label: "Pesanan Siap Diambil / Diantar" },
    { key: "reminder", label: "Pengingat Pengambilan / Pembayaran" },
    { key: "custom", label: "Pesan Kustom" },
];

export function getOrderStatusMeta(state) {
    return ORDER_STATUS_META[state] || {
        label: state || "-",
        shortLabel: state || "-",
        tone: "neutral",
    };
}

export function getPaymentStatusMeta(status) {
    return PAYMENT_STATUS_META[status] || {
        label: status || "-",
        tone: "neutral",
    };
}

export function formatCurrency(amount) {
    const num = Number(amount || 0);
    if (!Number.isFinite(num)) return "Rp 0";
    return "Rp " + Math.round(num).toLocaleString("id-ID");
}

const NAIVE_DATETIME_RE =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;
const TZ_DATETIME_RE =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2}|[+-]\d{2})$/i;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function _isValidCalendarParts(year, month, day, hour = 0, minute = 0, second = 0) {
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return false;
    const probe = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    return (
        probe.getUTCFullYear() === year &&
        probe.getUTCMonth() === month - 1 &&
        probe.getUTCDate() === day
    );
}

/**
 * Parse Odoo datetime strings reliably:
 * - Naive Odoo datetimes (YYYY-MM-DD HH:mm:ss or YYYY-MM-DDTHH:mm:ss) are UTC.
 * - Strings with Z or explicit +/-HH:MM offsets preserve their original timezone.
 * - Invalid or empty strings return null.
 */
export function parseOdooDateTime(value) {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
    }
    if (typeof value !== "string") return null;

    const trimmed = value.trim();
    if (!trimmed) return null;

    const tzMatch = TZ_DATETIME_RE.exec(trimmed);
    if (tzMatch) {
        const y = Number(tzMatch[1]);
        const mo = Number(tzMatch[2]);
        const d = Number(tzMatch[3]);
        const h = Number(tzMatch[4]);
        const mi = Number(tzMatch[5]);
        const s = Number(tzMatch[6] || 0);
        if (!_isValidCalendarParts(y, mo, d, h, mi, s)) return null;

        let normalized = trimmed.replace(" ", "T");
        // Normalize trailing +HH or +HHMM offsets into standard +HH:MM / Z where needed
        const tzPart = tzMatch[8];
        if (/^[+-]\d{2}$/.test(tzPart)) {
            normalized = normalized.slice(0, -tzPart.length) + `${tzPart}:00`;
        } else if (/^[+-]\d{4}$/.test(tzPart)) {
            normalized =
                normalized.slice(0, -tzPart.length) + `${tzPart.slice(0, 3)}:${tzPart.slice(3)}`;
        }
        const parsed = new Date(normalized);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    const naiveMatch = NAIVE_DATETIME_RE.exec(trimmed);
    if (naiveMatch) {
        const y = Number(naiveMatch[1]);
        const mo = Number(naiveMatch[2]);
        const d = Number(naiveMatch[3]);
        const h = Number(naiveMatch[4]);
        const mi = Number(naiveMatch[5]);
        const s = Number(naiveMatch[6] || 0);
        if (!_isValidCalendarParts(y, mo, d, h, mi, s)) return null;

        const ms = naiveMatch[7] ? Number(naiveMatch[7].slice(0, 3).padEnd(3, "0")) : 0;
        return new Date(Date.UTC(y, mo - 1, d, h, mi, s, ms));
    }

    const dateOnlyMatch = DATE_ONLY_RE.exec(trimmed);
    if (dateOnlyMatch) {
        const y = Number(dateOnlyMatch[1]);
        const mo = Number(dateOnlyMatch[2]);
        const d = Number(dateOnlyMatch[3]);
        if (!_isValidCalendarParts(y, mo, d)) return null;
        return new Date(y, mo - 1, d);
    }

    return null;
}

export function getTodayLocalIsoDate(now = new Date()) {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function isOrderToday(orderDateStr, now = new Date()) {
    const parsed = parseOdooDateTime(orderDateStr);
    if (!parsed) return false;
    return (
        parsed.getFullYear() === now.getFullYear() &&
        parsed.getMonth() === now.getMonth() &&
        parsed.getDate() === now.getDate()
    );
}

export function formatDateTime(value) {
    if (value === null || value === undefined) return "-";
    if (typeof value === "string" && !value.trim()) return "-";
    const date = parseOdooDateTime(value);
    if (!date) {
        return typeof value === "string" ? value : "-";
    }
    return date.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

/**
 * Backend action_record_payment treats incoming `amount_paid` as the cumulative total paid.
 * Compute the resulting cumulative total, remaining due, and cash change from an incremental
 * cashier payment input.
 */
export function computeCumulativePaymentPreview({
    totalAmount = 0,
    alreadyPaid = 0,
    newInstallment = 0,
    paymentMethod = "cash",
} = {}) {
    const total = Math.max(0, Number(totalAmount) || 0);
    const prev = Math.max(0, Number(alreadyPaid) || 0);
    const installment = Number(newInstallment);
    if (!Number.isFinite(installment) || installment <= 0) {
        return {
            isValid: false,
            alreadyPaid: prev,
            newInstallment: 0,
            cumulativeAmount: prev,
            remainingDue: Math.max(0, total - prev),
            changeAmount: 0,
            willBePaid: prev >= total && total > 0,
        };
    }
    const cumulativeAmount = prev + installment;
    const remainingDue = Math.max(0, total - cumulativeAmount);
    const changeAmount =
        paymentMethod === "cash" && cumulativeAmount > total ? cumulativeAmount - total : 0;
    return {
        isValid: true,
        alreadyPaid: prev,
        newInstallment: installment,
        cumulativeAmount,
        remainingDue,
        changeAmount,
        willBePaid: cumulativeAmount >= total,
    };
}

export function computePosLineSubtotal(line) {
    if (!line) return 0;
    const price = Math.max(0, Number(line.unit_price || 0));
    const qty = Number(line.quantity || 0);
    if (!Number.isFinite(qty) || qty <= 0) return 0;
    if (line.pricing_type === "area") {
        const len = Number(line.length || 0);
        const wid = Number(line.width || 0);
        if (!Number.isFinite(len) || !Number.isFinite(wid) || len <= 0 || wid <= 0) {
            return 0;
        }
        return len * wid * price * qty;
    }
    return qty * price;
}

const CUSTOMER_NAME_ALLOWED_RE = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s.'-]*$/;

export function validateCustomerName(name) {
    if (typeof name !== "string") {
        return { valid: false, message: "Nama pelanggan wajib diisi." };
    }
    const cleaned = name.trim();
    if (!cleaned) {
        return { valid: false, message: "Nama pelanggan tidak boleh kosong." };
    }
    if (/\d/.test(cleaned)) {
        return { valid: false, message: "Nama pelanggan tidak boleh mengandung angka." };
    }
    if (!CUSTOMER_NAME_ALLOWED_RE.test(cleaned)) {
        return {
            valid: false,
            message: "Nama pelanggan hanya boleh berisi huruf, spasi, titik, tanda petik, atau tanda hubung.",
        };
    }
    return { valid: true, message: "" };
}

export function extractCustomerAddress(cust) {
    if (!cust) return "";
    const parts = [cust.street || cust.address, cust.city].filter((p) => p && String(p).trim());
    return parts.join(", ");
}

export function resolveDeliveryAddressOnCustomerSelect({
    prevCustomerId = null,
    nextCustomer = null,
    currentAddress = "",
    deliveryAddressEditedManually = false,
} = {}) {
    const nextCustomerId = nextCustomer && nextCustomer.id ? nextCustomer.id : null;
    const nextCustomerAddr = extractCustomerAddress(nextCustomer);

    if (prevCustomerId !== null && nextCustomerId === prevCustomerId && deliveryAddressEditedManually) {
        return {
            deliveryAddress: currentAddress,
            deliveryAddressEditedManually: true,
        };
    }
    return {
        deliveryAddress: nextCustomerAddr,
        deliveryAddressEditedManually: false,
    };
}

export function syncInstantPaymentState({
    recordPaymentNow = false,
    paymentAmountMode = "auto",
    currentAmount = "",
    estimatedTotal = 0,
} = {}) {
    if (!recordPaymentNow) {
        return {
            paymentAmountMode: "auto",
            amountPaid: "",
        };
    }
    if (paymentAmountMode === "manual") {
        return {
            paymentAmountMode: "manual",
            amountPaid: currentAmount,
        };
    }
    return {
        paymentAmountMode: "auto",
        amountPaid: String(Math.max(0, Math.round(Number(estimatedTotal) || 0))),
    };
}

export function normalizeInitialOrderNotice(notice) {
    if (!notice) return null;
    if (typeof notice === "string") {
        const msg = notice.trim();
        return msg ? { type: "success", message: msg } : null;
    }
    if (typeof notice === "object" && typeof notice.message === "string" && notice.message.trim()) {
        const t = notice.type === "warning" || notice.type === "error" ? notice.type : "success";
        return { type: t, message: notice.message.trim() };
    }
    return null;
}

export function routeNoticeToBannerState(notice) {
    const parsed = normalizeInitialOrderNotice(notice);
    if (!parsed) {
        return { actionSuccess: "", actionWarning: "", actionError: "" };
    }
    return {
        actionSuccess: parsed.type === "success" ? parsed.message : "",
        actionWarning: parsed.type === "warning" ? parsed.message : "",
        actionError: parsed.type === "error" ? parsed.message : "",
    };
}

export function isResultTruncated(items, limit) {
    return Array.isArray(items) && Number.isFinite(limit) && limit > 0 && items.length >= limit;
}

export function formatLineMetric(line) {
    if (!line) return "-";
    const uom = line.uom || "";
    if (line.pricing_type === "carpet") {
        const len = Number(line.length || 0);
        const wid = Number(line.width || 0);
        const area = Number(line.area || 0);
        if (len > 0 && wid > 0) {
            return `${len} × ${wid} m (${area.toFixed(2)} ${uom || "m²"})`;
        }
        return `${area} ${uom || "m²"}`;
    }
    if (line.pricing_type === "weight") {
        const wt = Number(line.weight || line.quantity || 0);
        return `${wt} ${uom || "kg"}`;
    }
    const qty = Number(line.quantity || 0);
    return `${qty} ${uom || "pcs"}`.trim();
}

export const INVENTORY_EXPIRATION_META = {
    safe: { label: "Aman", tone: "success" },
    expiring_soon: { label: "Segera Kedaluwarsa", tone: "warning" },
    expired: { label: "Kedaluwarsa", tone: "danger" },
    unknown: { label: "Tanpa Tanggal Exp", tone: "neutral" },
};

export function getExpirationMeta(status) {
    return INVENTORY_EXPIRATION_META[status] || INVENTORY_EXPIRATION_META.unknown;
}

export function formatDateOnly(value) {
    if (value === null || value === undefined) return "-";
    if (typeof value === "string" && !value.trim()) return "-";
    const date = parseOdooDateTime(value);
    if (!date) {
        return typeof value === "string" ? value : "-";
    }
    return date.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

export function hasActiveExpiringSoonBatch(item) {
    const batches = Array.isArray(item && item.batches) ? item.batches : [];
    return batches.some((b) => {
        if (!b || b.expiration_status !== "expiring_soon") return false;
        // Align with backend has_expired_batches: ignore depleted zero-quantity batches when quantity is reported.
        return b.quantity === undefined || b.quantity === null || Number(b.quantity) > 0;
    });
}

export function computeInventoryStats(items) {
    const list = Array.isArray(items) ? items : [];
    let lowStockCount = 0;
    let expiredItemCount = 0;
    let expiringSoonItemCount = 0;
    let totalBatches = 0;
    let totalStockValue = 0;

    for (const item of list) {
        if (!item) continue;
        if (item.is_low_stock) lowStockCount += 1;
        if (item.has_expired_batches) expiredItemCount += 1;

        const qty = Number(item.quantity_on_hand || 0);
        const unitCost = Number(item.purchase_price || 0);
        if (qty > 0 && unitCost > 0) {
            totalStockValue += qty * unitCost;
        }

        const batches = Array.isArray(item.batches) ? item.batches : [];
        totalBatches += batches.length;
        if (hasActiveExpiringSoonBatch(item)) {
            expiringSoonItemCount += 1;
        }
    }

    return {
        totalItems: list.length,
        lowStockCount,
        expiredItemCount,
        expiringSoonItemCount,
        totalBatches,
        totalStockValue,
    };
}

export function getOrderLocalDateKey(value) {
    const dt = parseOdooDateTime(value);
    if (!dt) return "";
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function filterOrdersForReport(
    orders,
    { range = "all", dateFrom = "", dateTo = "" } = {},
    now = new Date()
) {
    const list = Array.isArray(orders) ? orders : [];
    const todayKey = getTodayLocalIsoDate(now);

    let effectiveFrom = "";
    let effectiveTo = "";

    if (range === "today") {
        effectiveFrom = todayKey;
        effectiveTo = todayKey;
    } else if (range === "7d") {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
        effectiveFrom = getTodayLocalIsoDate(start);
        effectiveTo = todayKey;
    } else if (range === "30d") {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
        effectiveFrom = getTodayLocalIsoDate(start);
        effectiveTo = todayKey;
    } else if (range === "custom") {
        effectiveFrom = typeof dateFrom === "string" ? dateFrom.trim() : "";
        effectiveTo = typeof dateTo === "string" ? dateTo.trim() : "";
    }

    if (!effectiveFrom && !effectiveTo) {
        return [...list];
    }

    return list.filter((order) => {
        const key = getOrderLocalDateKey(order && order.order_date);
        if (!key) return false;
        if (effectiveFrom && key < effectiveFrom) return false;
        if (effectiveTo && key > effectiveTo) return false;
        return true;
    });
}

export function computeOrderReportAnalytics(orders) {
    const list = Array.isArray(orders) ? orders : [];
    const activeOrders = [];
    let cancelledOrders = 0;
    let totalRevenue = 0;
    let totalPaidAmount = 0;
    let totalUnpaidAmount = 0;
    let paidOrdersCount = 0;
    let partialOrdersCount = 0;
    let unpaidOrdersCount = 0;

    const byMethod = { cash: 0, qris: 0, transfer: 0, other: 0 };
    const bySpeed = { regular: { count: 0, amount: 0 }, same_day: { count: 0, amount: 0 } };
    const byDelivery = { pickup: { count: 0, amount: 0 }, delivery: { count: 0, amount: 0 } };

    for (const order of list) {
        if (!order) continue;
        if (order.state === "cancelled") {
            cancelledOrders += 1;
            continue;
        }
        activeOrders.push(order);

        const orderTotal = Math.max(0, Number(order.total_amount || 0));
        const rawPaid = Math.max(0, Number(order.amount_paid || 0));
        const rawDue = Math.max(0, Number(order.amount_due || 0));

        totalRevenue += orderTotal;
        totalUnpaidAmount += rawDue;

        let effectivePaid = 0;
        if (order.payment_status === "paid") {
            paidOrdersCount += 1;
            effectivePaid = rawPaid > 0 ? Math.min(rawPaid, orderTotal) : orderTotal;
        } else if (order.payment_status === "partial") {
            partialOrdersCount += 1;
            effectivePaid = Math.min(rawPaid, orderTotal);
        } else {
            unpaidOrdersCount += 1;
            effectivePaid = rawPaid > 0 ? Math.min(rawPaid, orderTotal) : 0;
        }
        totalPaidAmount += effectivePaid;

        if (effectivePaid > 0) {
            const method = order.payment_method || "other";
            if (Object.prototype.hasOwnProperty.call(byMethod, method)) {
                byMethod[method] += effectivePaid;
            } else {
                byMethod.other += effectivePaid;
            }
        }

        const speedKey = order.service_speed === "same_day" ? "same_day" : "regular";
        bySpeed[speedKey].count += 1;
        bySpeed[speedKey].amount += orderTotal;

        const deliveryKey = order.delivery_type === "delivery" ? "delivery" : "pickup";
        byDelivery[deliveryKey].count += 1;
        byDelivery[deliveryKey].amount += orderTotal;
    }

    return {
        totalRecords: list.length,
        activeOrdersCount: activeOrders.length,
        cancelledOrdersCount: cancelledOrders,
        totalRevenue,
        totalPaidAmount,
        totalUnpaidAmount,
        paidOrdersCount,
        partialOrdersCount,
        unpaidOrdersCount,
        byMethod,
        bySpeed,
        byDelivery,
    };
}

function escapeCsvCell(value) {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^(?:\s*[=+\-@]|[\t\r])/.test(text)) {
        text = `'${text}`;
    }
    if (/[",\r\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

export function formatOrdersCsv(orders) {
    const headers = [
        "No Order",
        "Tanggal Order",
        "Pelanggan",
        "Telepon",
        "Kecepatan",
        "Pengantaran",
        "Status Order",
        "Status Pembayaran",
        "Metode Pembayaran",
        "Total Tagihan",
        "Sudah Dibayar",
        "Sisa Tagihan",
    ];
    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const o of Array.isArray(orders) ? orders : []) {
        if (!o) continue;
        const row = [
            o.name || "",
            formatDateTime(o.order_date),
            o.partner_name || "",
            o.partner_phone || "",
            SERVICE_SPEED_LABELS[o.service_speed] || o.service_speed || "",
            DELIVERY_TYPE_LABELS[o.delivery_type] || o.delivery_type || "",
            getOrderStatusMeta(o.state).label,
            getPaymentStatusMeta(o.payment_status).label,
            o.payment_method ? PAYMENT_METHOD_LABELS[o.payment_method] || o.payment_method : "-",
            Math.round(Number(o.total_amount || 0)),
            Math.round(Number(o.amount_paid || 0)),
            Math.round(Number(o.amount_due || 0)),
        ];
        lines.push(row.map(escapeCsvCell).join(","));
    }
    return lines.join("\r\n");
}


