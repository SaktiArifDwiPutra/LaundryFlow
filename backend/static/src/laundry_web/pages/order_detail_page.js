/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, onWillUpdateProps, useState, xml } from "@odoo/owl";
import { ConfirmDialog } from "../components/confirm_dialog";
import { StatusBadge } from "../components/status_badge";
import {
    DELIVERY_TYPE_LABELS,
    ORDER_ACTION_LABELS,
    PAYMENT_METHOD_LABELS,
    SERVICE_SPEED_LABELS,
    WA_TEMPLATE_OPTIONS,
    computeCumulativePaymentPreview,
    formatCurrency,
    formatDateTime,
    formatLineMetric,
    getOrderStatusMeta,
    routeNoticeToBannerState,
} from "../utils/order_formatters";

export class OrderDetailPage extends Component {
    static components = { ConfirmDialog, StatusBadge };

    static template = xml`
        <div class="lf-page">
            <div class="lf-detail-topbar">
                <button type="button"
                        class="lf-btn lf-btn-secondary lf-btn-sm"
                        t-on-click="() => props.onBack()">
                    ← Kembali ke Daftar Pesanan
                </button>
                <button type="button"
                        class="lf-btn lf-btn-ghost lf-btn-sm"
                        t-att-disabled="state.loading"
                        t-on-click="() => this.loadAll(props.orderId)">
                    <t t-if="state.loading">Memuat...</t>
                    <t t-else="">Muat Ulang</t>
                </button>
            </div>

            <t t-if="state.error">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.error"/>
                        <button type="button"
                                class="lf-btn-link"
                                t-on-click="() => this.loadAll(props.orderId)">
                            Coba Lagi
                        </button>
                    </div>
                </div>
            </t>

            <t t-if="state.actionSuccess">
                <div class="lf-alert lf-alert-success" role="status">
                    <div class="lf-alert-content">
                        <span t-esc="state.actionSuccess"/>
                        <button type="button"
                                class="lf-btn-link"
                                t-on-click="clearBanners">
                            Tutup
                        </button>
                    </div>
                </div>
            </t>

            <t t-if="state.actionWarning">
                <div class="lf-alert lf-alert-warning" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.actionWarning"/>
                        <button type="button"
                                class="lf-btn-link"
                                t-on-click="clearBanners">
                            Tutup
                        </button>
                    </div>
                </div>
            </t>

            <t t-if="state.actionError">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.actionError"/>
                        <button type="button"
                                class="lf-btn-link"
                                t-on-click="clearBanners">
                            Tutup
                        </button>
                    </div>
                </div>
            </t>

            <t t-if="state.loading and !state.order">
                <section class="lf-card">
                    <div class="lf-skeleton lf-skeleton-md"></div>
                    <div class="lf-skeleton lf-skeleton-block"></div>
                </section>
            </t>

            <t t-elif="state.order">
                <section class="lf-card">
                    <div class="lf-detail-header">
                        <div>
                            <div class="lf-detail-badges">
                                <StatusBadge type="'order'" value="state.order.state"/>
                                <StatusBadge type="'payment'" value="state.order.payment_status"/>
                                <span class="lf-speed-pill" t-esc="speedLabel"/>
                            </div>
                            <h2 class="lf-detail-title" t-esc="state.order.name"/>
                            <div class="lf-muted-text" t-esc="'Dibuat: ' + formatDateTime(state.order.order_date)"/>
                        </div>

                        <div class="lf-detail-actions">
                            <t t-if="nextStatusLabel">
                                <button type="button"
                                        class="lf-btn lf-btn-primary"
                                        t-att-disabled="state.submittingAction"
                                        t-on-click="promptAdvanceStatus">
                                    <t t-esc="nextStatusLabel"/>
                                </button>
                            </t>
                            <t t-if="canCancelOrder">
                                <button type="button"
                                        class="lf-btn lf-btn-danger-outline"
                                        t-att-disabled="state.submittingAction"
                                        t-on-click="promptCancelOrder">
                                    Batalkan Order
                                </button>
                            </t>
                        </div>
                    </div>

                    <t t-if="state.order.state === 'cancelled'">
                        <div class="lf-alert lf-alert-warning" style="margin-top: 14px; margin-bottom: 0;">
                            Pesanan ini telah dibatalkan. Tidak ada transisi status lanjutan yang tersedia.
                        </div>
                    </t>
                    <t t-elif="timelineStages.length > 0">
                        <div class="lf-timeline" aria-label="Tahapan pengerjaan pesanan">
                            <t t-foreach="timelineStages" t-as="st" t-key="st.key">
                                <div class="lf-timeline-step" t-att-class="st.stepClass">
                                    <div class="lf-timeline-dot"></div>
                                    <div class="lf-timeline-label" t-esc="st.label"/>
                                </div>
                            </t>
                        </div>
                    </t>
                </section>

                <div class="lf-detail-grid">
                    <div class="lf-detail-col">
                        <section class="lf-card">
                            <h3 class="lf-section-title">Rincian Layanan &amp; Biaya</h3>
                            <div class="lf-table-wrap">
                                <table class="lf-table lf-table-compact">
                                    <thead>
                                        <tr>
                                            <th>Layanan</th>
                                            <th>Ukuran / Jumlah</th>
                                            <th class="lf-text-right">Harga Satuan</th>
                                            <th class="lf-text-right">Subtotal</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <t t-foreach="state.order.lines || []" t-as="line" t-key="line.id">
                                            <tr>
                                                <td>
                                                    <div class="lf-cell-primary" t-esc="line.product_name"/>
                                                    <t t-if="line.item_details">
                                                        <div class="lf-cell-sub" t-esc="line.item_details"/>
                                                    </t>
                                                </td>
                                                <td t-esc="formatLineMetric(line)"/>
                                                <td class="lf-text-right" t-esc="formatCurrency(line.price_unit)"/>
                                                <td class="lf-text-right lf-cell-amount" t-esc="formatCurrency(line.subtotal)"/>
                                            </tr>
                                        </t>
                                    </tbody>
                                </table>
                            </div>

                            <div class="lf-totals-box">
                                <div class="lf-total-row">
                                    <span>Subtotal Layanan</span>
                                    <span t-esc="formatCurrency(subtotalServices)"/>
                                </div>
                                <t t-if="hasSameDayFee">
                                    <div class="lf-total-row">
                                        <span>Biaya Same Day</span>
                                        <span t-esc="formatCurrency(state.order.service_speed_fee)"/>
                                    </div>
                                </t>
                                <t t-if="hasDeliveryFee">
                                    <div class="lf-total-row">
                                        <span>Ongkos Kirim</span>
                                        <span t-esc="formatCurrency(state.order.delivery_fee)"/>
                                    </div>
                                </t>
                                <div class="lf-total-row lf-total-grand">
                                    <span>Total Tagihan</span>
                                    <span t-esc="formatCurrency(state.order.total_amount)"/>
                                </div>
                            </div>

                            <t t-if="state.order.notes">
                                <div class="lf-notes-box">
                                    <div class="lf-info-label">Catatan Pesanan</div>
                                    <div class="lf-notes-text" t-esc="state.order.notes"/>
                                </div>
                            </t>
                        </section>

                        <section class="lf-card">
                            <h3 class="lf-section-title">Pelanggan &amp; Pengantaran</h3>
                            <div class="lf-info-grid">
                                <div class="lf-info-item">
                                    <span class="lf-info-label">Nama Pelanggan</span>
                                    <span class="lf-info-value" t-esc="state.order.partner_name || '-'"/>
                                </div>
                                <div class="lf-info-item">
                                    <span class="lf-info-label">Telepon / WhatsApp</span>
                                    <span class="lf-info-value" t-esc="state.order.partner_phone || state.order.whatsapp_phone || '-'"/>
                                </div>
                                <div class="lf-info-item">
                                    <span class="lf-info-label">Metode Pengambilan</span>
                                    <span class="lf-info-value" t-esc="deliveryTypeLabel"/>
                                </div>
                                <t t-if="state.order.delivery_type === 'delivery'">
                                    <div class="lf-info-item">
                                        <span class="lf-info-label">Alamat Pengantaran</span>
                                        <span class="lf-info-value" t-esc="state.order.delivery_address || state.order.partner_address || '-'"/>
                                    </div>
                                </t>
                                <t t-elif="state.order.partner_address">
                                    <div class="lf-info-item">
                                        <span class="lf-info-label">Alamat Pelanggan</span>
                                        <span class="lf-info-value" t-esc="state.order.partner_address"/>
                                    </div>
                                </t>
                            </div>

                            <t t-if="canEditDelivery">
                                <div class="lf-subsection-divider">
                                    <button type="button"
                                            class="lf-btn lf-btn-secondary lf-btn-sm"
                                            t-on-click="toggleDeliveryEditor">
                                        <t t-if="state.deliveryEditOpen">Tutup Form Pengantaran</t>
                                        <t t-else="">Ubah Pengantaran / Catatan</t>
                                    </button>
                                </div>

                                <t t-if="state.deliveryEditOpen">
                                    <form class="lf-subform" t-on-submit.prevent="submitDeliveryUpdate">
                                        <div class="lf-form-row">
                                            <div class="lf-field">
                                                <label class="lf-label" for="lf-del-type">Tipe Fulfillment</label>
                                                <select id="lf-del-type"
                                                        class="lf-input"
                                                        t-model="state.deliveryForm.delivery_type"
                                                        t-att-disabled="isOutForDelivery or state.savingDelivery">
                                                    <option value="pickup">Ambil di Tempat (Pickup)</option>
                                                    <option value="delivery">Antar Kurir (Delivery)</option>
                                                </select>
                                            </div>
                                            <t t-if="state.deliveryForm.delivery_type === 'delivery'">
                                                <div class="lf-field">
                                                    <label class="lf-label" for="lf-del-fee">Ongkos Kirim (Rp)</label>
                                                    <input id="lf-del-fee"
                                                           type="number"
                                                           min="0"
                                                           step="500"
                                                           class="lf-input"
                                                           t-model="state.deliveryForm.delivery_fee"
                                                           t-att-disabled="state.savingDelivery"/>
                                                </div>
                                            </t>
                                        </div>

                                        <t t-if="state.deliveryForm.delivery_type === 'delivery'">
                                            <div class="lf-field">
                                                <label class="lf-label" for="lf-del-addr">Alamat Tujuan</label>
                                                <textarea id="lf-del-addr"
                                                          rows="2"
                                                          class="lf-input"
                                                          t-model="state.deliveryForm.delivery_address"
                                                          t-att-disabled="state.savingDelivery"></textarea>
                                            </div>
                                        </t>

                                        <div class="lf-field">
                                            <label class="lf-label" for="lf-del-notes">Catatan Pesanan</label>
                                            <input id="lf-del-notes"
                                                   type="text"
                                                   class="lf-input"
                                                   t-model="state.deliveryForm.notes"
                                                   t-att-disabled="state.savingDelivery"/>
                                        </div>

                                        <div class="lf-form-actions">
                                            <button type="submit"
                                                    class="lf-btn lf-btn-primary lf-btn-sm"
                                                    t-att-disabled="state.savingDelivery">
                                                <t t-if="state.savingDelivery">Menyimpan...</t>
                                                <t t-else="">Simpan Pengantaran</t>
                                            </button>
                                        </div>
                                    </form>
                                </t>
                            </t>
                        </section>
                    </div>

                    <div class="lf-detail-col">
                        <section class="lf-card">
                            <div class="lf-section-head">
                                <div>
                                    <h3 class="lf-section-title">Faktur &amp; Pembayaran Kasir</h3>
                                    <p class="lf-section-sub" t-esc="invoiceNumberDisplay"/>
                                </div>
                                <StatusBadge type="'payment'" value="state.order.payment_status"/>
                            </div>

                            <t t-if="state.invoiceError">
                                <div class="lf-alert lf-alert-warning" role="status">
                                    <div class="lf-alert-content">
                                        <span t-esc="state.invoiceError"/>
                                        <button type="button"
                                                class="lf-btn-link"
                                                t-on-click="() => this.loadAll(props.orderId)">
                                            Muat Ulang
                                        </button>
                                    </div>
                                </div>
                            </t>

                            <div class="lf-info-grid">
                                <div class="lf-info-item">
                                    <span class="lf-info-label">Total Tagihan</span>
                                    <span class="lf-info-value" t-esc="formatCurrency(state.order.total_amount)"/>
                                </div>
                                <div class="lf-info-item">
                                    <span class="lf-info-label">Sudah Dibayar</span>
                                    <span class="lf-info-value" t-esc="formatCurrency(state.order.amount_paid)"/>
                                </div>
                                <div class="lf-info-item">
                                    <span class="lf-info-label">Sisa Tagihan</span>
                                    <span class="lf-info-value" t-esc="formatCurrency(state.order.amount_due)"/>
                                </div>
                                <div class="lf-info-item">
                                    <span class="lf-info-label">Metode Terakhir</span>
                                    <span class="lf-info-value" t-esc="paymentMethodLabel"/>
                                </div>
                            </div>

                            <t t-if="state.order.payment_date or state.order.payment_reference">
                                <div class="lf-payment-meta">
                                    <t t-if="state.order.payment_date">
                                        <div>Waktu bayar: <strong t-esc="formatDateTime(state.order.payment_date)"/></div>
                                    </t>
                                    <t t-if="state.order.payment_reference">
                                        <div>Referensi: <strong t-esc="state.order.payment_reference"/></div>
                                    </t>
                                    <t t-if="hasChangeAmount">
                                        <div>Kembalian: <strong t-esc="formatCurrency(state.order.change_amount)"/></div>
                                    </t>
                                </div>
                            </t>

                            <t t-if="canRecordPayment">
                                <div class="lf-subsection-divider">
                                    <h4 class="lf-subsection-title">Catat Pembayaran Kasir</h4>
                                    <form class="lf-subform" t-on-submit.prevent="submitPayment">
                                        <div class="lf-form-row">
                                            <div class="lf-field">
                                                <label class="lf-label" for="lf-pay-method">Metode Pembayaran</label>
                                                <select id="lf-pay-method"
                                                        class="lf-input"
                                                        t-model="state.paymentForm.payment_method"
                                                        t-att-disabled="state.savingPayment">
                                                    <option value="cash">Tunai (Cash)</option>
                                                    <option value="qris">QRIS</option>
                                                    <option value="transfer">Transfer Bank</option>
                                                </select>
                                            </div>
                                            <div class="lf-field">
                                                <label class="lf-label" for="lf-pay-amount">
                                                    <t t-if="hasPreviousPayment">Pembayaran Tambahan Saat Ini (Rp)</t>
                                                    <t t-else="">Nominal Dibayar (Rp)</t>
                                                </label>
                                                <input id="lf-pay-amount"
                                                       type="number"
                                                       min="1"
                                                       step="500"
                                                       class="lf-input"
                                                       t-model="state.paymentForm.amount_paid"
                                                       t-att-disabled="state.savingPayment"
                                                       required="required"/>
                                            </div>
                                        </div>

                                        <t t-if="paymentPreview.isValid">
                                            <div class="lf-inline-note lf-payment-preview-note">
                                                <t t-if="hasPreviousPayment">
                                                    <div>
                                                        Sudah dibayar: <strong t-esc="formatCurrency(paymentPreview.alreadyPaid)"/>
                                                        + Baru: <strong t-esc="formatCurrency(paymentPreview.newInstallment)"/>
                                                        = Total kumulatif: <strong t-esc="formatCurrency(paymentPreview.cumulativeAmount)"/>
                                                    </div>
                                                </t>
                                                <div>
                                                    <t t-if="paymentPreview.remainingDue > 0">
                                                        Sisa tagihan setelah pembayaran: <strong t-esc="formatCurrency(paymentPreview.remainingDue)"/>
                                                    </t>
                                                    <t t-else="">
                                                        Status setelah bayar: <strong>Lunas</strong>
                                                        <t t-if="paymentPreview.changeAmount > 0">
                                                            · Kembalian: <strong t-esc="formatCurrency(paymentPreview.changeAmount)"/>
                                                        </t>
                                                    </t>
                                                </div>
                                            </div>
                                        </t>

                                        <div class="lf-form-row">
                                            <div class="lf-field">
                                                <label class="lf-label" for="lf-pay-ref">Referensi (Opsional)</label>
                                                <input id="lf-pay-ref"
                                                       type="text"
                                                       class="lf-input"
                                                       placeholder="No. bukti / QRIS / transfer"
                                                       t-model="state.paymentForm.reference"
                                                       t-att-disabled="state.savingPayment"/>
                                            </div>
                                            <div class="lf-field">
                                                <label class="lf-label" for="lf-pay-note">Catatan (Opsional)</label>
                                                <input id="lf-pay-note"
                                                       type="text"
                                                       class="lf-input"
                                                       placeholder="Catatan kasir"
                                                       t-model="state.paymentForm.notes"
                                                       t-att-disabled="state.savingPayment"/>
                                            </div>
                                        </div>

                                        <div class="lf-form-actions">
                                            <button type="submit"
                                                    class="lf-btn lf-btn-primary lf-btn-sm"
                                                    t-att-disabled="state.savingPayment">
                                                <t t-if="state.savingPayment">Menyimpan...</t>
                                                <t t-else="">Simpan Pembayaran</t>
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            </t>
                        </section>

                        <section class="lf-card">
                            <div class="lf-section-head">
                                <div>
                                    <h3 class="lf-section-title">Notifikasi WhatsApp</h3>
                                    <p class="lf-section-sub" t-esc="whatsappSummaryLabel"/>
                                </div>
                                <span class="lf-muted-badge" t-esc="whatsappStatusBadge"/>
                            </div>

                            <t t-if="state.waError">
                                <div class="lf-alert lf-alert-warning" role="status">
                                    <div class="lf-alert-content">
                                        <span t-esc="state.waError"/>
                                        <button type="button"
                                                class="lf-btn-link"
                                                t-on-click="() => this.loadAll(props.orderId)">
                                            Muat Ulang
                                        </button>
                                    </div>
                                </div>
                            </t>

                            <form class="lf-subform" t-on-submit.prevent="promptSendWhatsapp">
                                <div class="lf-form-row">
                                    <div class="lf-field">
                                        <label class="lf-label" for="lf-wa-tpl">Template Pesan</label>
                                        <select id="lf-wa-tpl"
                                                class="lf-input"
                                                t-model="state.waForm.template"
                                                t-att-disabled="state.sendingWa"
                                                t-on-change="clearWaPreview">
                                            <t t-foreach="waTemplates" t-as="tpl" t-key="tpl.key">
                                                <option t-att-value="tpl.key" t-esc="tpl.label"/>
                                            </t>
                                        </select>
                                    </div>
                                    <div class="lf-field">
                                        <label class="lf-label" for="lf-wa-phone">Nomor Tujuan (Opsional)</label>
                                        <input id="lf-wa-phone"
                                               type="text"
                                               class="lf-input"
                                               placeholder="Default nomor pelanggan"
                                               t-model="state.waForm.phone"
                                               t-att-disabled="state.sendingWa"/>
                                    </div>
                                </div>

                                <t t-if="state.waForm.template === 'custom'">
                                    <div class="lf-field">
                                        <label class="lf-label" for="lf-wa-custom">Isi Pesan Kustom</label>
                                        <textarea id="lf-wa-custom"
                                                  rows="3"
                                                  class="lf-input"
                                                  placeholder="Tulis pesan untuk pelanggan..."
                                                  t-model="state.waForm.custom_message"
                                                  t-att-disabled="state.sendingWa"></textarea>
                                    </div>
                                </t>

                                <t t-if="state.waPreview">
                                    <div class="lf-wa-preview">
                                        <div class="lf-wa-preview-head">
                                            <span>Pratinjau (<t t-esc="state.waPreview.recipient_phone || '-'"/>)</span>
                                            <span t-esc="state.waPreview.character_count + ' karakter'"/>
                                        </div>
                                        <pre class="lf-wa-preview-body" t-esc="state.waPreview.message"/>
                                    </div>
                                </t>

                                <div class="lf-form-actions">
                                    <button type="button"
                                            class="lf-btn lf-btn-secondary lf-btn-sm"
                                            t-att-disabled="state.loadingPreview or state.sendingWa"
                                            t-on-click="loadWaPreview">
                                        <t t-if="state.loadingPreview">Memuat Pratinjau...</t>
                                        <t t-else="">Pratinjau Pesan</t>
                                    </button>
                                    <button type="submit"
                                            class="lf-btn lf-btn-primary lf-btn-sm"
                                            t-att-disabled="state.sendingWa">
                                        Kirim WhatsApp
                                    </button>
                                </div>
                            </form>

                            <t t-if="recentWaHistory.length > 0">
                                <div class="lf-subsection-divider">
                                    <h4 class="lf-subsection-title">Riwayat Pengiriman Terakhir</h4>
                                    <div class="lf-wa-history">
                                        <t t-foreach="recentWaHistory" t-as="item" t-key="item.id">
                                            <div class="lf-wa-history-item">
                                                <div class="lf-wa-history-top">
                                                    <span class="lf-cell-primary" t-esc="item.phone || '-'"/>
                                                    <span class="lf-muted-badge" t-esc="formatWaItemStatus(item)"/>
                                                </div>
                                                <div class="lf-cell-sub" t-esc="item.message_preview"/>
                                                <t t-if="item.error_msg">
                                                    <div class="lf-cell-due" t-esc="item.error_msg"/>
                                                </t>
                                            </div>
                                        </t>
                                    </div>
                                </div>
                            </t>
                        </section>
                    </div>
                </div>
            </t>

            <ConfirmDialog open="state.confirm.open"
                           title="state.confirm.title"
                           message="state.confirm.message"
                           detail="state.confirm.detail"
                           confirmLabel="state.confirm.confirmLabel"
                           danger="state.confirm.danger"
                           submitting="state.submittingAction or state.sendingWa"
                           onConfirm="() => this.executeConfirmedAction()"
                           onCancel="() => this.closeConfirm()"/>
        </div>
    `;

    static props = {
        orderId: { type: Number },
        orderService: { type: Object },
        initialNotice: { type: [Object, String], optional: true },
        onBack: { type: Function },
    };

    setup() {
        const initBanners = routeNoticeToBannerState(this.props.initialNotice);
        this.state = useState({
            loading: true,
            error: "",
            actionSuccess: initBanners.actionSuccess,
            actionWarning: initBanners.actionWarning,
            actionError: initBanners.actionError,
            invoiceError: "",
            waError: "",
            order: null,
            invoice: null,
            waStatus: null,
            waPreview: null,
            loadingPreview: false,
            sendingWa: false,
            submittingAction: false,
            savingPayment: false,
            savingDelivery: false,
            deliveryEditOpen: false,
            paymentForm: {
                payment_method: "cash",
                amount_paid: "",
                reference: "",
                notes: "",
            },
            deliveryForm: {
                delivery_type: "pickup",
                delivery_address: "",
                delivery_fee: "0",
                notes: "",
            },
            waForm: {
                template: "invoice",
                phone: "",
                custom_message: "",
            },
            confirm: {
                open: false,
                type: "",
                targetStatus: "",
                title: "",
                message: "",
                detail: "",
                confirmLabel: "",
                danger: false,
            },
        });

        this._loadSeq = 0;
        this._destroyed = false;

        onWillStart(async () => {
            await this.loadAll(this.props.orderId, { resetPhone: true });
        });

        onWillUpdateProps(async (nextProps) => {
            if (nextProps.orderId !== this.props.orderId) {
                this.resetOrderState();
                this.applyInitialNotice(nextProps.initialNotice);
                await this.loadAll(nextProps.orderId, { resetPhone: true });
            }
        });

        onWillUnmount(() => {
            this._destroyed = true;
        });
    }

    applyInitialNotice(notice) {
        const nextBanners = routeNoticeToBannerState(notice);
        this.state.actionSuccess = nextBanners.actionSuccess;
        this.state.actionWarning = nextBanners.actionWarning;
        this.state.actionError = nextBanners.actionError;
    }

    resetOrderState() {
        this._loadSeq += 1;
        this.state.order = null;
        this.state.invoice = null;
        this.state.waStatus = null;
        this.state.waPreview = null;
        this.state.invoiceError = "";
        this.state.waError = "";
        this.state.deliveryEditOpen = false;
        this.state.paymentForm.payment_method = "cash";
        this.state.paymentForm.amount_paid = "";
        this.state.paymentForm.reference = "";
        this.state.paymentForm.notes = "";
        this.state.deliveryForm.delivery_type = "pickup";
        this.state.deliveryForm.delivery_address = "";
        this.state.deliveryForm.delivery_fee = "0";
        this.state.deliveryForm.notes = "";
        this.state.waForm.template = "invoice";
        this.state.waForm.phone = "";
        this.state.waForm.custom_message = "";
        this.state.confirm.open = false;
        this.clearBanners();
    }

    async loadAll(orderId, { resetPhone = false } = {}) {
        const seq = ++this._loadSeq;
        this.state.loading = true;
        this.state.error = "";
        this.state.invoiceError = "";
        this.state.waError = "";
        try {
            const order = await this.props.orderService.fetchOrderDetail(orderId);
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.order = order;
            this.syncFormsFromOrder(order, { resetPhone });

            const [invResult, waResult] = await Promise.allSettled([
                this.props.orderService.fetchOrderInvoice(orderId),
                this.props.orderService.fetchWhatsappStatus(orderId),
            ]);
            if (this._destroyed || seq !== this._loadSeq) return;

            if (invResult.status === "fulfilled") {
                this.state.invoice = invResult.value;
                this.state.invoiceError = "";
            } else {
                this.state.invoice = null;
                this.state.invoiceError =
                    (invResult.reason && invResult.reason.message) ||
                    "Gagal memuat detail faktur pesanan.";
            }

            if (waResult.status === "fulfilled") {
                this.state.waStatus = waResult.value;
                this.state.waError = "";
            } else {
                this.state.waStatus = null;
                this.state.waError =
                    (waResult.reason && waResult.reason.message) ||
                    "Gagal memuat riwayat status WhatsApp.";
            }
        } catch (err) {
            if (this._destroyed || seq !== this._loadSeq) return;
            this.state.error = (err && err.message) || "Gagal memuat detail pesanan.";
        } finally {
            if (!this._destroyed && seq === this._loadSeq) {
                this.state.loading = false;
            }
        }
    }

    syncFormsFromOrder(order, { resetPhone = false } = {}) {
        if (!order) return;
        const due = Number(order.amount_due || 0);
        const total = Number(order.total_amount || 0);
        this.state.paymentForm.amount_paid = String(due > 0 ? Math.round(due) : Math.round(total));
        this.state.deliveryForm.delivery_type = order.delivery_type || "pickup";
        this.state.deliveryForm.delivery_address = order.delivery_address || order.partner_address || "";
        this.state.deliveryForm.delivery_fee = String(Math.max(0, Number(order.delivery_fee || 0)));
        this.state.deliveryForm.notes = order.notes || "";
        if (resetPhone || !this.state.waForm.phone) {
            this.state.waForm.phone = order.whatsapp_phone || order.partner_phone || "";
        }
    }

    clearBanners() {
        this.state.actionSuccess = "";
        this.state.actionWarning = "";
        this.state.actionError = "";
    }

    get speedLabel() {
        const s = this.state.order && this.state.order.service_speed;
        return SERVICE_SPEED_LABELS[s] || s || "Reguler";
    }

    get deliveryTypeLabel() {
        const d = this.state.order && this.state.order.delivery_type;
        return DELIVERY_TYPE_LABELS[d] || d || "Ambil di Tempat";
    }

    get paymentMethodLabel() {
        const m = this.state.order && this.state.order.payment_method;
        if (!m) return "-";
        return PAYMENT_METHOD_LABELS[m] || m;
    }

    get invoiceNumberDisplay() {
        if (this.state.invoice && this.state.invoice.invoice_number) {
            return `No. Faktur: ${this.state.invoice.invoice_number}`;
        }
        return this.state.order ? `Ref: INV/${this.state.order.name}` : "";
    }

    get subtotalServices() {
        if (this.state.invoice && typeof this.state.invoice.subtotal_services === "number") {
            return this.state.invoice.subtotal_services;
        }
        const lines = (this.state.order && this.state.order.lines) || [];
        return lines.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    }

    get hasSameDayFee() {
        return Boolean(this.state.order && Number(this.state.order.service_speed_fee || 0) > 0);
    }

    get hasDeliveryFee() {
        return Boolean(
            this.state.order &&
            (Number(this.state.order.delivery_fee || 0) > 0 || this.state.order.delivery_type === "delivery")
        );
    }

    get hasChangeAmount() {
        return Boolean(this.state.order && Number(this.state.order.change_amount || 0) > 0);
    }

    get nextStatusLabel() {
        const next = this.state.order && this.state.order.next_status;
        if (!next) return "";
        return ORDER_ACTION_LABELS[next] || `Lanjut: ${getOrderStatusMeta(next).label}`;
    }

    get canCancelOrder() {
        const st = this.state.order && this.state.order.state;
        return Boolean(st && st !== "completed" && st !== "cancelled");
    }

    get canEditDelivery() {
        return this.canCancelOrder;
    }

    get isOutForDelivery() {
        return Boolean(this.state.order && this.state.order.state === "out_for_delivery");
    }

    get canRecordPayment() {
        if (!this.state.order || this.state.order.state === "cancelled") return false;
        return Number(this.state.order.amount_due || 0) > 0;
    }

    get hasPreviousPayment() {
        return Boolean(this.state.order && Number(this.state.order.amount_paid || 0) > 0);
    }

    get paymentPreview() {
        const order = this.state.order || {};
        return computeCumulativePaymentPreview({
            totalAmount: order.total_amount,
            alreadyPaid: order.amount_paid,
            newInstallment: this.state.paymentForm.amount_paid,
            paymentMethod: this.state.paymentForm.payment_method,
        });
    }

    get timelineStages() {
        const order = this.state.order;
        if (!order || !Array.isArray(order.stages)) return [];
        const currentIdx = order.stages.indexOf(order.state);
        return order.stages.map((key, idx) => {
            let stepClass = "is-upcoming";
            if (currentIdx !== -1) {
                if (idx < currentIdx) stepClass = "is-done";
                else if (idx === currentIdx) stepClass = "is-current";
            }
            return {
                key,
                label: getOrderStatusMeta(key).shortLabel,
                stepClass,
            };
        });
    }

    get waTemplates() {
        return WA_TEMPLATE_OPTIONS;
    }

    get whatsappSummaryLabel() {
        const o = this.state.order;
        if (!o) return "";
        if (o.whatsapp_last_sent) {
            return `Terakhir dikirim: ${formatDateTime(o.whatsapp_last_sent)}`;
        }
        return `Tujuan default: ${o.whatsapp_phone || o.partner_phone || "-"}`;
    }

    get whatsappStatusBadge() {
        const st = (this.state.order && this.state.order.whatsapp_status) || "not_sent";
        if (st === "sent") return "Terkirim";
        if (st === "queued") return "Dalam Antrean";
        if (st === "failed") return "Gagal";
        return "Belum Dikirim";
    }

    get recentWaHistory() {
        const history = (this.state.waStatus && this.state.waStatus.history) || [];
        return history.slice(0, 5);
    }

    formatWaItemStatus(item) {
        if (item.is_delivered) return "Terkirim";
        if (item.is_queued) return "Antrean";
        if (item.error_msg) return "Gagal";
        return "Diproses";
    }

    promptAdvanceStatus() {
        const next = this.state.order && this.state.order.next_status;
        if (!next) return;
        const nextMeta = getOrderStatusMeta(next);
        this.state.confirm = {
            open: true,
            type: "status",
            targetStatus: next,
            title: "Perbarui Status Pesanan",
            message: `Ubah status pesanan ${this.state.order.name} ke "${nextMeta.label}"?`,
            detail: `Status saat ini: ${getOrderStatusMeta(this.state.order.state).label}`,
            confirmLabel: ORDER_ACTION_LABELS[next] || "Perbarui Status",
            danger: false,
        };
    }

    promptCancelOrder() {
        if (!this.canCancelOrder) return;
        this.state.confirm = {
            open: true,
            type: "status",
            targetStatus: "cancelled",
            title: "Batalkan Pesanan",
            message: `Yakin ingin membatalkan pesanan ${this.state.order.name}? Tindakan ini menghentikan workflow pengerjaan pesanan.`,
            detail: `Pelanggan: ${this.state.order.partner_name}`,
            confirmLabel: "Ya, Batalkan Order",
            danger: true,
        };
    }

    promptSendWhatsapp() {
        this.clearBanners();
        if (this.state.waForm.template === "custom" && !this.state.waForm.custom_message.trim()) {
            this.state.actionError = "Isi pesan kustom terlebih dahulu sebelum mengirim WhatsApp.";
            return;
        }
        const tplObj = WA_TEMPLATE_OPTIONS.find((t) => t.key === this.state.waForm.template);
        const targetPhone =
            this.state.waForm.phone.trim() ||
            this.state.order.whatsapp_phone ||
            this.state.order.partner_phone ||
            "-";
        this.state.confirm = {
            open: true,
            type: "whatsapp",
            targetStatus: "",
            title: "Konfirmasi Kirim WhatsApp",
            message: `Kirim notifikasi WhatsApp (${tplObj ? tplObj.label : this.state.waForm.template}) ke nomor ${targetPhone}?`,
            detail: `Pesanan: ${this.state.order.name}`,
            confirmLabel: "Kirim Sekarang",
            danger: false,
        };
    }

    closeConfirm() {
        if (this.state.submittingAction || this.state.sendingWa) return;
        this.state.confirm.open = false;
    }

    async executeConfirmedAction() {
        const confirmType = this.state.confirm.type;
        if (confirmType === "status") {
            await this.runStatusTransition(this.state.confirm.targetStatus);
        } else if (confirmType === "whatsapp") {
            await this.runSendWhatsapp();
        }
    }

    async runStatusTransition(targetStatus) {
        if (!targetStatus || this.state.submittingAction) return;
        const orderId = this.props.orderId;
        this.state.submittingAction = true;
        this.clearBanners();
        try {
            const res = await this.props.orderService.updateOrderStatus(orderId, targetStatus);
            if (this._destroyed || orderId !== this.props.orderId) return;
            this.state.confirm.open = false;
            this.state.actionSuccess = (res && res.message) || "Status pesanan berhasil diperbarui.";
            await this.loadAll(orderId);
        } catch (err) {
            if (!this._destroyed && orderId === this.props.orderId) {
                this.state.confirm.open = false;
                this.state.actionError = (err && err.message) || "Gagal memperbarui status pesanan.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.submittingAction = false;
            }
        }
    }

    async submitPayment() {
        if (this.state.savingPayment || !this.state.order) return;
        this.clearBanners();
        const preview = computeCumulativePaymentPreview({
            totalAmount: this.state.order.total_amount,
            alreadyPaid: this.state.order.amount_paid,
            newInstallment: this.state.paymentForm.amount_paid,
            paymentMethod: this.state.paymentForm.payment_method,
        });
        if (!preview.isValid) {
            this.state.actionError = "Nominal pembayaran harus lebih besar dari Rp 0.";
            return;
        }
        this.state.savingPayment = true;
        try {
            // Backend action_record_payment treats incoming amount_paid as cumulative total paid.
            const res = await this.props.orderService.recordPayment(this.props.orderId, {
                payment_method: this.state.paymentForm.payment_method,
                amount_paid: preview.cumulativeAmount,
                reference: this.state.paymentForm.reference,
                notes: this.state.paymentForm.notes,
            });
            if (this._destroyed) return;
            this.state.paymentForm.reference = "";
            this.state.paymentForm.notes = "";
            this.state.actionSuccess = (res && res.message) || "Pembayaran berhasil dicatat.";
            await this.loadAll(this.props.orderId);
        } catch (err) {
            if (!this._destroyed) {
                this.state.actionError = (err && err.message) || "Gagal mencatat pembayaran.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.savingPayment = false;
            }
        }
    }

    toggleDeliveryEditor() {
        this.state.deliveryEditOpen = !this.state.deliveryEditOpen;
        if (this.state.deliveryEditOpen && this.state.order) {
            this.syncFormsFromOrder(this.state.order);
        }
    }

    async submitDeliveryUpdate() {
        if (this.state.savingDelivery || !this.state.order) return;
        this.clearBanners();

        const deliveryType = this.state.deliveryForm.delivery_type;
        const payload = {
            delivery_type: deliveryType,
            notes: this.state.deliveryForm.notes,
        };

        if (deliveryType === "delivery") {
            const addr = (this.state.deliveryForm.delivery_address || "").trim();
            const fallbackAddr = (this.state.order.partner_address || "").trim();
            if (!addr && !fallbackAddr) {
                this.state.actionError =
                    "Alamat pengantaran wajib diisi karena pelanggan belum memiliki alamat tersimpan.";
                return;
            }
            const rawFee = this.state.deliveryForm.delivery_fee;
            const fee = rawFee === "" || rawFee === null || rawFee === undefined ? 0 : Number(rawFee);
            if (!Number.isFinite(fee) || fee < 0) {
                this.state.actionError = "Ongkos kirim tidak boleh bernilai negatif.";
                return;
            }
            payload.delivery_address = addr || fallbackAddr;
            payload.delivery_fee = fee;
        }

        this.state.savingDelivery = true;
        try {
            const res = await this.props.orderService.updateDelivery(this.props.orderId, payload);
            if (this._destroyed) return;
            this.state.deliveryEditOpen = false;
            this.state.actionSuccess = (res && res.message) || "Informasi pengantaran diperbarui.";
            await this.loadAll(this.props.orderId);
        } catch (err) {
            if (!this._destroyed) {
                this.state.actionError = (err && err.message) || "Gagal memperbarui pengantaran.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.savingDelivery = false;
            }
        }
    }

    clearWaPreview() {
        this.state.waPreview = null;
    }

    async loadWaPreview() {
        if (this.state.loadingPreview) return;
        this.clearBanners();
        if (this.state.waForm.template === "custom" && !this.state.waForm.custom_message.trim()) {
            this.state.actionError = "Isi pesan kustom terlebih dahulu untuk melihat pratinjau.";
            return;
        }
        const orderId = this.props.orderId;
        this.state.loadingPreview = true;
        try {
            const preview = await this.props.orderService.previewWhatsapp(orderId, {
                template: this.state.waForm.template,
                custom_message: this.state.waForm.custom_message,
                phone: this.state.waForm.phone,
            });
            if (this._destroyed || orderId !== this.props.orderId) return;
            this.state.waPreview = preview;
        } catch (err) {
            if (!this._destroyed && orderId === this.props.orderId) {
                this.state.actionError = (err && err.message) || "Gagal memuat pratinjau WhatsApp.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.loadingPreview = false;
            }
        }
    }

    async runSendWhatsapp() {
        if (this.state.sendingWa) return;
        const orderId = this.props.orderId;
        this.state.sendingWa = true;
        this.clearBanners();
        try {
            const res = await this.props.orderService.sendWhatsapp(orderId, {
                template: this.state.waForm.template,
                custom_message: this.state.waForm.custom_message,
                phone: this.state.waForm.phone,
                send_immediate: true,
            });
            if (this._destroyed || orderId !== this.props.orderId) return;
            this.state.confirm.open = false;
            this.state.actionSuccess = (res && res.message) || "Notifikasi WhatsApp diproses.";
            await this.loadAll(orderId);
        } catch (err) {
            if (!this._destroyed && orderId === this.props.orderId) {
                this.state.confirm.open = false;
                this.state.actionError = (err && err.message) || "Gagal mengirim notifikasi WhatsApp.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.sendingWa = false;
            }
        }
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }

    formatDateTime(val) {
        return formatDateTime(val);
    }

    formatLineMetric(line) {
        return formatLineMetric(line);
    }
}

