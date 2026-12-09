/** @odoo-module **/

import { Component, onWillStart, onWillUnmount, onWillUpdateProps, useState, xml } from "@odoo/owl";
import { ApiError } from "../services/api_client";
import {
    PRICING_TYPE_LABELS,
    computePosLineSubtotal,
    extractCustomerAddress,
    formatCurrency,
    isResultTruncated,
    resolveDeliveryAddressOnCustomerSelect,
    resolveProductPricingType,
    syncInstantPaymentState,
    validateCustomerName,
} from "../utils/order_formatters";

export const POS_CUSTOMER_SEARCH_LIMIT = 10;
export const POS_PRODUCT_CATALOG_LIMIT = 100;

export class CreateOrderPage extends Component {
    static template = xml`
        <div class="lf-page">
            <section class="lf-toolbar-card">
                <div class="lf-toolbar-main">
                    <div>
                        <h2 class="lf-section-heading">Kasir / Buat Pesanan Baru</h2>
                        <p class="lf-muted-text">
                            Pilih pelanggan, tambahkan layanan cucian, atur kecepatan &amp; pengantaran, lalu simpan transaksi ke Odoo.
                        </p>
                    </div>
                    <div class="lf-toolbar-actions">
                        <button type="button"
                                class="lf-btn lf-btn-secondary lf-btn-sm"
                                t-att-disabled="state.loadingCatalog or state.submitting"
                                t-on-click="loadCatalog">
                            <t t-if="state.loadingCatalog">Memuat...</t>
                            <t t-else="">Muat Ulang Katalog</t>
                        </button>
                    </div>
                </div>
            </section>

            <t t-if="state.catalogError">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.catalogError"/>
                        <button type="button" class="lf-btn-link" t-on-click="loadCatalog">Coba Lagi</button>
                    </div>
                </div>
            </t>

            <t t-if="state.formError">
                <div class="lf-alert lf-alert-error" role="alert">
                    <div class="lf-alert-content">
                        <span t-esc="state.formError"/>
                        <button type="button" class="lf-btn-link" t-on-click="clearFormError">Tutup</button>
                    </div>
                </div>
            </t>

            <div class="lf-pos-grid">
                <div class="lf-pos-left">
                    <!-- 1. Customer Selection -->
                    <section class="lf-card">
                        <div class="lf-section-head">
                            <div>
                                <h3 class="lf-section-title">1. Pelanggan</h3>
                                <p class="lf-section-sub">Cari pelanggan terdaftar atau tambah baru</p>
                            </div>
                            <button type="button"
                                    class="lf-btn lf-btn-secondary lf-btn-sm"
                                    t-att-disabled="state.submitting"
                                    t-on-click="toggleQuickCustomer">
                                <t t-if="state.quickCustomerOpen">Batal Tambah</t>
                                <t t-else="">+ Pelanggan Baru</t>
                            </button>
                        </div>

                        <t t-if="state.selectedCustomer">
                            <div class="lf-selected-customer">
                                <div>
                                    <div class="lf-cell-primary" t-esc="state.selectedCustomer.name"/>
                                    <div class="lf-cell-sub">
                                        <span t-esc="state.selectedCustomer.phone || '-'"/>
                                        <t t-if="selectedCustomerAddress">
                                            · <span t-esc="selectedCustomerAddress"/>
                                        </t>
                                    </div>
                                </div>
                                <button type="button"
                                        class="lf-btn lf-btn-ghost lf-btn-sm"
                                        t-att-disabled="state.submitting"
                                        t-on-click="clearSelectedCustomer">
                                    Ganti
                                </button>
                            </div>
                        </t>

                        <t t-else="">
                            <form class="lf-customer-search-row" t-on-submit.prevent="runCustomerSearch">
                                <div class="lf-filter-search">
                                    <label class="lf-sr-only" for="lf-pos-cust-q">Cari pelanggan</label>
                                    <input id="lf-pos-cust-q"
                                           type="search"
                                           class="lf-input"
                                           placeholder="Cari nama atau nomor HP pelanggan..."
                                           t-model="state.customerQuery"
                                           t-on-input="onCustomerSearchInput"/>
                                </div>
                                <button type="submit"
                                        class="lf-btn lf-btn-secondary lf-btn-sm"
                                        t-att-disabled="state.searchingCustomer">
                                    <t t-if="state.searchingCustomer">Mencari...</t>
                                    <t t-else="">Cari</t>
                                </button>
                            </form>

                            <t t-if="state.customerSearchError">
                                <div class="lf-alert lf-alert-error" style="margin-top: 10px; margin-bottom: 0;">
                                    <span t-esc="state.customerSearchError"/>
                                </div>
                            </t>

                            <t t-if="state.customerResults.length > 0">
                                <div class="lf-pos-customer-list">
                                    <t t-foreach="state.customerResults" t-as="c" t-key="c.id">
                                        <button type="button"
                                                class="lf-pos-customer-item"
                                                t-on-click="() => this.selectCustomer(c)">
                                            <div>
                                                <div class="lf-cell-primary" t-esc="c.name"/>
                                                <div class="lf-cell-sub" t-esc="c.phone || '-'"/>
                                            </div>
                                            <span class="lf-btn-link">Pilih</span>
                                        </button>
                                    </t>
                                </div>
                                <t t-if="isCustomerResultsTruncated">
                                    <div class="lf-inline-note" role="status" style="margin-top: 8px;">
                                        Menampilkan 10 pelanggan teratas. Hasil pencarian mungkin belum lengkap — ketik kata kunci lebih spesifik jika pelanggan belum terlihat.
                                    </div>
                                </t>
                            </t>
                            <t t-elif="state.customerSearched">
                                <div class="lf-cell-sub" style="margin-top: 8px;">
                                    Tidak ditemukan. Gunakan tombol "+ Pelanggan Baru" di atas.
                                </div>
                            </t>
                        </t>

                        <t t-if="state.quickCustomerOpen">
                            <div class="lf-subsection-divider">
                                <h4 class="lf-subsection-title">Tambah Pelanggan Cepat</h4>
                                <t t-if="state.quickCustomerError">
                                    <div class="lf-alert lf-alert-error" role="alert">
                                        <div>
                                            <div t-esc="state.quickCustomerError"/>
                                            <t t-if="state.duplicateCustomer">
                                                <button type="button"
                                                        class="lf-btn lf-btn-secondary lf-btn-sm"
                                                        style="margin-top: 6px;"
                                                        t-on-click="() => this.selectCustomer(state.duplicateCustomer)">
                                                    Gunakan "<t t-esc="state.duplicateCustomer.name"/>"
                                                </button>
                                            </t>
                                        </div>
                                    </div>
                                </t>

                                <form class="lf-subform" t-on-submit.prevent="submitQuickCustomer">
                                    <div class="lf-form-row">
                                        <div class="lf-field">
                                            <label class="lf-label" for="lf-pos-new-name">Nama *</label>
                                            <input id="lf-pos-new-name"
                                                   type="text"
                                                   class="lf-input"
                                                   t-model="state.quickCustomer.name"
                                                   t-att-disabled="state.creatingCustomer"
                                                   required="required"/>
                                            <t t-if="quickCustomerNameError">
                                                <div class="lf-field-error" role="alert" t-esc="quickCustomerNameError"/>
                                            </t>
                                        </div>
                                        <div class="lf-field">
                                            <label class="lf-label" for="lf-pos-new-phone">Telepon *</label>
                                            <input id="lf-pos-new-phone"
                                                   type="text"
                                                   class="lf-input"
                                                   t-model="state.quickCustomer.phone"
                                                   t-att-disabled="state.creatingCustomer"
                                                   required="required"/>
                                        </div>
                                    </div>
                                    <div class="lf-field">
                                        <label class="lf-label" for="lf-pos-new-street">Alamat (Opsional)</label>
                                        <input id="lf-pos-new-street"
                                               type="text"
                                               class="lf-input"
                                               t-model="state.quickCustomer.street"
                                               t-att-disabled="state.creatingCustomer"/>
                                    </div>
                                    <div class="lf-form-actions">
                                        <button type="submit"
                                                class="lf-btn lf-btn-primary lf-btn-sm"
                                                t-att-disabled="state.creatingCustomer">
                                            <t t-if="state.creatingCustomer">Menyimpan...</t>
                                            <t t-else="">Simpan &amp; Pilih</t>
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </t>
                    </section>

                    <!-- 2. Service Catalog Picker -->
                    <section class="lf-card">
                        <div class="lf-section-head">
                            <div>
                                <h3 class="lf-section-title">2. Pilih Layanan Laundry</h3>
                                <p class="lf-section-sub">Klik layanan untuk menambahkan ke keranjang</p>
                            </div>
                            <span class="lf-muted-badge" t-esc="filteredProducts.length + ' layanan'"/>
                        </div>

                        <div class="lf-services-filter-bar" style="margin-bottom: 12px;">
                            <div class="lf-filter-search">
                                <label class="lf-sr-only" for="lf-pos-prod-q">Filter layanan</label>
                                <input id="lf-pos-prod-q"
                                       type="search"
                                       class="lf-input"
                                       placeholder="Cari layanan..."
                                       t-model="state.productQuery"/>
                            </div>
                            <div class="lf-filter-select">
                                <label class="lf-sr-only" for="lf-pos-prod-type">Tipe tarif</label>
                                <select id="lf-pos-prod-type"
                                        class="lf-input"
                                        t-model="state.productPricingFilter">
                                    <option value="all">Semua Tipe</option>
                                    <option value="weight">Per Kg</option>
                                    <option value="unit">Per Pcs</option>
                                    <option value="set">Per Set</option>
                                    <option value="area">Per M²</option>
                                </select>
                            </div>
                        </div>

                        <t t-if="isCatalogTruncated">
                            <div class="lf-inline-note" role="status" style="margin-bottom: 10px;">
                                Menampilkan 100 layanan dari katalog server. Daftar mungkin belum lengkap; gunakan kolom pencarian layanan di atas jika item belum ditemukan.
                            </div>
                        </t>

                        <t t-if="state.loadingCatalog and state.products.length === 0">
                            <div class="lf-skeleton lf-skeleton-block"></div>
                        </t>
                        <t t-elif="filteredProducts.length === 0">
                            <div class="lf-empty-state">
                                <div class="lf-empty-title">Tidak ada layanan cocok</div>
                                <p class="lf-empty-text">Ubah kata kunci pencarian atau tipe tarif.</p>
                            </div>
                        </t>
                        <t t-else="">
                            <div class="lf-pos-catalog-grid">
                                <t t-foreach="filteredProducts" t-as="prod" t-key="prod.id">
                                    <button type="button"
                                            class="lf-pos-service-card"
                                            t-att-disabled="state.submitting"
                                            t-on-click="() => this.addServiceToCart(prod)">
                                        <div class="lf-pos-service-top">
                                            <span class="lf-speed-pill" t-esc="formatPricingBadge(prod.pricing_type)"/>
                                            <span class="lf-pos-add-mark">+ Tambah</span>
                                        </div>
                                        <div class="lf-pos-service-name" t-esc="prod.name"/>
                                        <div class="lf-pos-service-price">
                                            <strong t-esc="formatCurrency(prod.unit_price)"/>
                                            <span class="lf-cell-sub" t-esc="' / ' + (prod.uom || 'unit')"/>
                                        </div>
                                    </button>
                                </t>
                            </div>
                        </t>
                    </section>
                </div>

                <!-- Right Column: Cart, Speed, Delivery & Checkout -->
                <div class="lf-pos-right">
                    <section class="lf-card">
                        <div class="lf-section-head">
                            <div>
                                <h3 class="lf-section-title">3. Rincian Keranjang</h3>
                                <p class="lf-section-sub" t-esc="state.cart.length + ' baris layanan'"/>
                            </div>
                            <t t-if="state.cart.length > 0">
                                <button type="button"
                                        class="lf-btn lf-btn-ghost lf-btn-sm"
                                        t-att-disabled="state.submitting"
                                        t-on-click="clearCart">
                                    Kosongkan
                                </button>
                            </t>
                        </div>

                        <t t-if="state.cart.length === 0">
                            <div class="lf-empty-state">
                                <div class="lf-empty-title">Keranjang kosong</div>
                                <p class="lf-empty-text">
                                    Pilih minimal satu layanan di panel sebelah kiri untuk membuat pesanan.
                                </p>
                            </div>
                        </t>
                        <t t-else="">
                            <div class="lf-pos-cart-list">
                                <t t-foreach="state.cart" t-as="item" t-key="item.lineKey">
                                    <div class="lf-pos-cart-item">
                                        <div class="lf-pos-cart-head">
                                            <div>
                                                <div class="lf-cell-primary" t-esc="item.product_name"/>
                                                <div class="lf-cell-sub">
                                                    <t t-esc="formatCurrency(item.unit_price)"/> / <t t-esc="item.uom"/>
                                                </div>
                                            </div>
                                            <button type="button"
                                                    class="lf-icon-btn lf-icon-btn-sm"
                                                    aria-label="Hapus layanan"
                                                    t-att-disabled="state.submitting"
                                                    t-on-click="() => this.removeCartLine(item.lineKey)">
                                                ✕
                                            </button>
                                        </div>

                                        <t t-if="item.pricing_type === 'area'">
                                            <div class="lf-pos-area-inputs">
                                                <div class="lf-field">
                                                    <label class="lf-label">Panjang (m)</label>
                                                    <input type="number"
                                                           min="0.1"
                                                           step="0.1"
                                                           class="lf-input"
                                                           t-model="item.length"
                                                           t-on-input="syncInstantPayment"
                                                           t-att-disabled="state.submitting"/>
                                                </div>
                                                <div class="lf-field">
                                                    <label class="lf-label">Lebar (m)</label>
                                                    <input type="number"
                                                           min="0.1"
                                                           step="0.1"
                                                           class="lf-input"
                                                           t-model="item.width"
                                                           t-on-input="syncInstantPayment"
                                                           t-att-disabled="state.submitting"/>
                                                </div>
                                                <div class="lf-field">
                                                    <label class="lf-label">Helai</label>
                                                    <input type="number"
                                                           min="1"
                                                           step="1"
                                                           class="lf-input"
                                                           t-model="item.quantity"
                                                           t-on-input="syncInstantPayment"
                                                           t-att-disabled="state.submitting"/>
                                                </div>
                                            </div>
                                        </t>
                                        <t t-else="">
                                            <div class="lf-pos-qty-row">
                                                <label class="lf-label">
                                                    <t t-if="item.pricing_type === 'weight'">Berat (<t t-esc="item.uom"/>)</t>
                                                    <t t-else="">Jumlah (<t t-esc="item.uom"/>)</t>
                                                </label>
                                                <input type="number"
                                                       t-att-min="item.pricing_type === 'weight' ? '0.1' : '1'"
                                                       t-att-step="item.pricing_type === 'weight' ? '0.1' : '1'"
                                                       class="lf-input lf-pos-qty-input"
                                                       t-model="item.quantity"
                                                       t-on-input="syncInstantPayment"
                                                       t-att-disabled="state.submitting"/>
                                            </div>
                                        </t>

                                        <div class="lf-pos-cart-foot">
                                            <input type="text"
                                                   class="lf-input lf-input-sm"
                                                   placeholder="Detail barang (opsional)"
                                                   t-model="item.item_details"
                                                   t-att-disabled="state.submitting"/>
                                            <div class="lf-cell-amount" t-esc="formatCurrency(computeLineSubtotal(item))"/>
                                        </div>
                                    </div>
                                </t>
                            </div>
                        </t>

                        <div class="lf-subsection-divider">
                            <h4 class="lf-subsection-title">4. Kecepatan Pengerjaan</h4>
                            <div class="lf-speed-options">
                                <t t-foreach="state.speeds" t-as="sp" t-key="sp.code">
                                    <button type="button"
                                            class="lf-speed-option"
                                            t-att-class="{ 'is-selected': state.serviceSpeed === sp.code, 'is-disabled': !sp.available }"
                                            t-att-disabled="!sp.available or state.submitting"
                                            t-on-click="() => this.selectSpeed(sp)">
                                        <div class="lf-speed-option-top">
                                            <span class="lf-cell-primary" t-esc="sp.name"/>
                                            <t t-if="!sp.available">
                                                <span class="lf-muted-badge">Tidak tersedia</span>
                                            </t>
                                            <t t-elif="Number(sp.fee || 0) > 0">
                                                <span class="lf-order-num" t-esc="'+' + formatCurrency(sp.fee)"/>
                                            </t>
                                            <t t-else="">
                                                <span class="lf-cell-sub">Gratis</span>
                                            </t>
                                        </div>
                                        <t t-if="sp.description">
                                            <div class="lf-cell-sub" t-esc="sp.description"/>
                                        </t>
                                    </button>
                                </t>
                            </div>
                        </div>

                        <div class="lf-subsection-divider">
                            <h4 class="lf-subsection-title">5. Pengambilan &amp; Pengantaran</h4>
                            <div class="lf-form-row">
                                <button type="button"
                                        class="lf-btn"
                                        t-att-class="state.deliveryType === 'pickup' ? 'lf-btn-primary lf-btn-sm' : 'lf-btn-secondary lf-btn-sm'"
                                        t-att-disabled="state.submitting"
                                        t-on-click="() => this.setDeliveryType('pickup')">
                                    Ambil di Tempat
                                </button>
                                <button type="button"
                                        class="lf-btn"
                                        t-att-class="state.deliveryType === 'delivery' ? 'lf-btn-primary lf-btn-sm' : 'lf-btn-secondary lf-btn-sm'"
                                        t-att-disabled="state.submitting"
                                        t-on-click="() => this.setDeliveryType('delivery')">
                                    Antar Kurir (Delivery)
                                </button>
                            </div>

                            <t t-if="state.deliveryType === 'delivery'">
                                <div class="lf-subform">
                                    <div class="lf-field">
                                        <label class="lf-label" for="lf-pos-del-addr">Alamat Pengantaran *</label>
                                        <textarea id="lf-pos-del-addr"
                                                  rows="2"
                                                  class="lf-input"
                                                  placeholder="Masukkan alamat lengkap tujuan"
                                                  t-model="state.deliveryAddress"
                                                  t-on-input="onDeliveryAddressInput"
                                                  t-att-disabled="state.submitting"></textarea>
                                    </div>
                                    <div class="lf-field">
                                        <label class="lf-label" for="lf-pos-del-fee">Ongkos Kirim (Rp)</label>
                                        <input id="lf-pos-del-fee"
                                               type="number"
                                               min="0"
                                               step="500"
                                               class="lf-input"
                                               t-model="state.deliveryFee"
                                               t-on-input="syncInstantPayment"
                                               t-att-disabled="state.submitting"/>
                                    </div>
                                </div>
                            </t>

                            <div class="lf-field" style="margin-top: 10px;">
                                <label class="lf-label" for="lf-pos-notes">Catatan Pesanan (Opsional)</label>
                                <input id="lf-pos-notes"
                                       type="text"
                                       class="lf-input"
                                       placeholder="Misal: Pisahkan baju putih"
                                       t-model="state.notes"
                                       t-att-disabled="state.submitting"/>
                            </div>
                        </div>

                        <div class="lf-subsection-divider">
                            <label class="lf-checkbox-row">
                                <input type="checkbox"
                                       t-model="state.recordPaymentNow"
                                       t-att-disabled="state.submitting"
                                       t-on-change="onToggleInstantPayment"/>
                                <span>Catat pembayaran langsung saat checkout</span>
                            </label>

                            <t t-if="state.recordPaymentNow">
                                <div class="lf-subform">
                                    <div class="lf-form-row">
                                        <div class="lf-field">
                                            <label class="lf-label" for="lf-pos-pay-method">Metode</label>
                                            <select id="lf-pos-pay-method"
                                                    class="lf-input"
                                                    t-model="state.paymentForm.payment_method"
                                                    t-att-disabled="state.submitting">
                                                <option value="cash">Tunai (Cash)</option>
                                                <option value="qris">QRIS</option>
                                                <option value="transfer">Transfer Bank</option>
                                            </select>
                                        </div>
                                        <div class="lf-field">
                                            <label class="lf-label" for="lf-pos-pay-amt">Nominal (Rp)</label>
                                            <input id="lf-pos-pay-amt"
                                                   type="number"
                                                   min="1"
                                                   step="500"
                                                   class="lf-input"
                                                   t-model="state.paymentForm.amount_paid"
                                                   t-on-input="onInstantPaymentAmountInput"
                                                   t-att-disabled="state.submitting"/>
                                        </div>
                                    </div>
                                    <div class="lf-inline-note lf-pos-payment-sync-note">
                                        <div class="lf-alert-content">
                                            <span>
                                                <t t-if="state.paymentAmountMode === 'auto'">
                                                    Mode Bayar Penuh Otomatis: Nominal disinkronkan dengan estimasi total (<strong t-esc="formatCurrency(estimatedTotal)"/>).
                                                </t>
                                                <t t-else="">
                                                    Mode Nominal Manual (<strong t-esc="formatCurrency(effectiveInstantPaymentAmount)"/> dari estimasi <strong t-esc="formatCurrency(estimatedTotal)"/>).
                                                </t>
                                            </span>
                                            <t t-if="state.paymentAmountMode === 'manual'">
                                                <button type="button"
                                                        class="lf-btn-link"
                                                        t-att-disabled="state.submitting"
                                                        t-on-click="resetInstantPaymentToAuto">
                                                    Ikuti Total
                                                </button>
                                            </t>
                                        </div>
                                    </div>
                                    <div class="lf-field">
                                        <label class="lf-label" for="lf-pos-pay-ref">Referensi (Opsional)</label>
                                        <input id="lf-pos-pay-ref"
                                               type="text"
                                               class="lf-input"
                                               placeholder="No. bukti / QRIS / transfer"
                                               t-model="state.paymentForm.reference"
                                               t-att-disabled="state.submitting"/>
                                    </div>
                                </div>
                            </t>
                        </div>

                        <div class="lf-totals-box">
                            <div class="lf-total-row">
                                <span>Estimasi Layanan</span>
                                <span t-esc="formatCurrency(servicesSubtotal)"/>
                            </div>
                            <t t-if="speedFee > 0">
                                <div class="lf-total-row">
                                    <span>Biaya Kecepatan</span>
                                    <span t-esc="formatCurrency(speedFee)"/>
                                </div>
                            </t>
                            <t t-if="state.deliveryType === 'delivery'">
                                <div class="lf-total-row">
                                    <span>Ongkos Kirim</span>
                                    <span t-esc="formatCurrency(effectiveDeliveryFee)"/>
                                </div>
                            </t>
                            <div class="lf-total-row lf-total-grand">
                                <span>Estimasi Total</span>
                                <span t-esc="formatCurrency(estimatedTotal)"/>
                            </div>
                        </div>

                        <div class="lf-cell-sub" style="margin-top: 6px; margin-bottom: 12px;">
                            Harga final &amp; pembulatan luas dihitung ulang secara resmi oleh server Odoo saat transaksi dibuat.
                        </div>

                        <button type="button"
                                class="lf-btn lf-btn-primary lf-btn-block"
                                t-att-disabled="state.submitting"
                                t-on-click="submitOrder">
                            <t t-if="state.submitting">Memproses Pesanan...</t>
                            <t t-else="">Buat Pesanan Sekarang</t>
                        </button>
                    </section>
                </div>
            </div>
        </div>
    `;

    static props = {
        customerService: { type: Object },
        productService: { type: Object },
        orderService: { type: Object },
        initialCustomer: { type: Object, optional: true },
        onOrderCreated: { type: Function },
    };

    setup() {
        this.state = useState({
            loadingCatalog: true,
            catalogError: "",
            formError: "",
            products: [],
            speeds: [
                { code: "regular", name: "Reguler", available: true, fee: 0, description: "" },
            ],
            productQuery: "",
            productPricingFilter: "all",
            selectedCustomer: this.props.initialCustomer || null,
            customerQuery: "",
            customerSearched: false,
            searchingCustomer: false,
            customerSearchError: "",
            customerResults: [],
            quickCustomerOpen: false,
            creatingCustomer: false,
            quickCustomerError: "",
            duplicateCustomer: null,
            quickCustomer: {
                name: "",
                phone: "",
                street: "",
            },
            cart: [],
            serviceSpeed: "regular",
            deliveryType: "pickup",
            deliveryAddress: extractCustomerAddress(this.props.initialCustomer),
            deliveryAddressEditedManually: false,
            deliveryFee: "0",
            notes: "",
            recordPaymentNow: false,
            paymentAmountMode: "auto",
            paymentForm: {
                payment_method: "cash",
                amount_paid: "",
                reference: "",
            },
            submitting: false,
        });

        this._lineSeq = 0;
        this._custTimer = null;
        this._custSeq = 0;
        this._catalogSeq = 0;
        this._destroyed = false;

        onWillStart(async () => {
            await this.loadCatalog();
        });

        onWillUpdateProps((nextProps) => {
            if (nextProps.initialCustomer && nextProps.initialCustomer !== this.props.initialCustomer) {
                this.selectCustomer(nextProps.initialCustomer);
            }
        });

        onWillUnmount(() => {
            this._destroyed = true;
            if (this._custTimer) {
                clearTimeout(this._custTimer);
            }
        });
    }

    _extractCustomerAddress(cust) {
        return extractCustomerAddress(cust);
    }

    get selectedCustomerAddress() {
        return extractCustomerAddress(this.state.selectedCustomer);
    }

    get quickCustomerNameError() {
        const raw = this.state.quickCustomer.name;
        if (!raw || !raw.trim()) return "";
        const check = validateCustomerName(raw);
        return check.valid ? "" : check.message;
    }

    get isCustomerResultsTruncated() {
        return (
            !this.state.customerSearchError &&
            this.state.customerSearched &&
            isResultTruncated(this.state.customerResults, POS_CUSTOMER_SEARCH_LIMIT)
        );
    }

    get isCatalogTruncated() {
        return (
            !this.state.catalogError &&
            isResultTruncated(this.state.products, POS_PRODUCT_CATALOG_LIMIT)
        );
    }

    get filteredProducts() {
        const q = (this.state.productQuery || "").trim().toLowerCase();
        const pt = this.state.productPricingFilter;
        return this.state.products.filter((p) => {
            const canonicalType = resolveProductPricingType(p);
            if (pt && pt !== "all" && canonicalType !== pt) return false;
            if (q) {
                const hay = `${p.name || ""} ${p.sku || ""} ${p.category || ""}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    get servicesSubtotal() {
        return this.state.cart.reduce((sum, item) => sum + computePosLineSubtotal(item), 0);
    }

    get speedFee() {
        const sp = this.state.speeds.find((s) => s.code === this.state.serviceSpeed);
        return sp ? Number(sp.fee || 0) : 0;
    }

    get effectiveDeliveryFee() {
        if (this.state.deliveryType !== "delivery") return 0;
        const val = Number(this.state.deliveryFee || 0);
        return Number.isFinite(val) && val > 0 ? val : 0;
    }

    get estimatedTotal() {
        return this.servicesSubtotal + this.speedFee + this.effectiveDeliveryFee;
    }

    get effectiveInstantPaymentAmount() {
        if (!this.state.recordPaymentNow) return 0;
        if (this.state.paymentAmountMode === "auto") {
            return Math.max(0, Math.round(this.estimatedTotal));
        }
        const raw = Number(this.state.paymentForm.amount_paid || 0);
        return Number.isFinite(raw) ? raw : 0;
    }

    clearFormError() {
        this.state.formError = "";
    }

    syncInstantPayment() {
        const next = syncInstantPaymentState({
            recordPaymentNow: this.state.recordPaymentNow,
            paymentAmountMode: this.state.paymentAmountMode,
            currentAmount: this.state.paymentForm.amount_paid,
            estimatedTotal: this.estimatedTotal,
        });
        this.state.paymentAmountMode = next.paymentAmountMode;
        this.state.paymentForm.amount_paid = next.amountPaid;
    }

    onDeliveryAddressInput() {
        this.state.deliveryAddressEditedManually = true;
    }

    onInstantPaymentAmountInput() {
        this.state.paymentAmountMode = "manual";
    }

    resetInstantPaymentToAuto() {
        this.state.paymentAmountMode = "auto";
        this.syncInstantPayment();
    }

    async loadCatalog() {
        const seq = ++this._catalogSeq;
        this.state.loadingCatalog = true;
        this.state.catalogError = "";
        try {
            const [prodRes, speeds] = await Promise.all([
                this.props.productService.fetchProducts({ limit: POS_PRODUCT_CATALOG_LIMIT }),
                this.props.orderService.fetchServiceSpeeds(),
            ]);
            if (this._destroyed || seq !== this._catalogSeq) return;
            this.state.products = prodRes.products || [];
            if (Array.isArray(speeds) && speeds.length > 0) {
                this.state.speeds = speeds;
                const current = speeds.find((s) => s.code === this.state.serviceSpeed);
                if (!current || !current.available) {
                    const fallback = speeds.find((s) => s.available) || speeds[0];
                    this.state.serviceSpeed = fallback ? fallback.code : "regular";
                }
                this.syncInstantPayment();
            }
        } catch (err) {
            if (this._destroyed || seq !== this._catalogSeq) return;
            this.state.catalogError = (err && err.message) || "Gagal memuat katalog layanan atau opsi kecepatan.";
        } finally {
            if (!this._destroyed && seq === this._catalogSeq) {
                this.state.loadingCatalog = false;
            }
        }
    }

    onCustomerSearchInput() {
        if (this._custTimer) clearTimeout(this._custTimer);
        if (!this.state.customerQuery || !this.state.customerQuery.trim()) {
            this._custSeq += 1;
            this.state.customerResults = [];
            this.state.customerSearched = false;
            this.state.customerSearchError = "";
            this.state.searchingCustomer = false;
            return;
        }
        this._custTimer = setTimeout(() => {
            this.runCustomerSearch();
        }, 300);
    }

    async runCustomerSearch() {
        if (this._custTimer) clearTimeout(this._custTimer);
        const q = (this.state.customerQuery || "").trim();
        if (!q) return;

        const seq = ++this._custSeq;
        this.state.searchingCustomer = true;
        this.state.customerSearchError = "";
        try {
            const list = await this.props.customerService.searchCustomers({
                q,
                limit: POS_CUSTOMER_SEARCH_LIMIT,
            });
            if (this._destroyed || seq !== this._custSeq) return;
            this.state.customerResults = list;
            this.state.customerSearched = true;
        } catch (err) {
            if (this._destroyed || seq !== this._custSeq) return;
            this.state.customerSearchError = (err && err.message) || "Gagal mencari pelanggan.";
        } finally {
            if (!this._destroyed && seq === this._custSeq) {
                this.state.searchingCustomer = false;
            }
        }
    }

    selectCustomer(cust) {
        if (!cust) return;
        const prevCustomerId = this.state.selectedCustomer ? this.state.selectedCustomer.id : null;
        const resolved = resolveDeliveryAddressOnCustomerSelect({
            prevCustomerId,
            nextCustomer: cust,
            currentAddress: this.state.deliveryAddress,
            deliveryAddressEditedManually: this.state.deliveryAddressEditedManually,
        });
        this.state.selectedCustomer = cust;
        this.state.deliveryAddress = resolved.deliveryAddress;
        this.state.deliveryAddressEditedManually = resolved.deliveryAddressEditedManually;
        this.state.customerResults = [];
        this.state.customerSearched = false;
        this.state.customerQuery = "";
        this.state.quickCustomerOpen = false;
        this.state.quickCustomerError = "";
        this.state.duplicateCustomer = null;
    }

    clearSelectedCustomer() {
        this.state.selectedCustomer = null;
        this.state.deliveryAddress = "";
        this.state.deliveryAddressEditedManually = false;
    }

    toggleQuickCustomer() {
        this.state.quickCustomerOpen = !this.state.quickCustomerOpen;
        this.state.quickCustomerError = "";
        this.state.duplicateCustomer = null;
    }

    async submitQuickCustomer() {
        if (this.state.creatingCustomer) return;
        this.state.quickCustomerError = "";
        this.state.duplicateCustomer = null;
        const name = (this.state.quickCustomer.name || "").trim();
        const phone = (this.state.quickCustomer.phone || "").trim();
        const nameCheck = validateCustomerName(name);
        if (!nameCheck.valid) {
            this.state.quickCustomerError = nameCheck.message;
            return;
        }
        if (!phone) {
            this.state.quickCustomerError = "Nomor telepon pelanggan wajib diisi.";
            return;
        }
        this.state.creatingCustomer = true;
        try {
            const res = await this.props.customerService.createCustomer(this.state.quickCustomer);
            if (this._destroyed) return;
            if (res && res.data) {
                this.state.quickCustomer = { name: "", phone: "", street: "" };
                this.selectCustomer(res.data);
            }
        } catch (err) {
            if (!this._destroyed) {
                this.state.quickCustomerError = (err && err.message) || "Gagal menambahkan pelanggan.";
                if (err instanceof ApiError && err.status === 409 && err.data) {
                    this.state.duplicateCustomer = err.data;
                }
            }
        } finally {
            if (!this._destroyed) {
                this.state.creatingCustomer = false;
            }
        }
    }

    addServiceToCart(prod) {
        this.clearFormError();
        const canonicalPricingType = resolveProductPricingType(prod);
        if (canonicalPricingType !== "area") {
            const existing = this.state.cart.find((line) => line.product_id === prod.id);
            if (existing) {
                existing.quantity = String((Number(existing.quantity) || 0) + 1);
                this.syncInstantPayment();
                return;
            }
        }
        this.state.cart.push({
            lineKey: ++this._lineSeq,
            product_id: prod.id,
            product_name: prod.name,
            pricing_type: canonicalPricingType,
            uom: prod.uom || "unit",
            unit_price: Number(prod.unit_price || 0),
            quantity: "1",
            length: canonicalPricingType === "area" ? "2" : "0",
            width: canonicalPricingType === "area" ? "1.5" : "0",
            item_details: "",
        });
        this.syncInstantPayment();
    }

    removeCartLine(lineKey) {
        this.state.cart = this.state.cart.filter((item) => item.lineKey !== lineKey);
        this.syncInstantPayment();
    }

    clearCart() {
        this.state.cart = [];
        this.syncInstantPayment();
    }

    selectSpeed(sp) {
        if (!sp || !sp.available) return;
        this.state.serviceSpeed = sp.code;
        this.syncInstantPayment();
    }

    setDeliveryType(dt) {
        this.state.deliveryType = dt;
        if (dt === "delivery" && !this.state.deliveryAddress.trim()) {
            this.state.deliveryAddress = this.selectedCustomerAddress;
        }
        this.syncInstantPayment();
    }

    onToggleInstantPayment() {
        if (this.state.recordPaymentNow) {
            this.state.paymentAmountMode = "auto";
        } else {
            this.state.paymentAmountMode = "auto";
        }
        this.syncInstantPayment();
    }

    computeLineSubtotal(item) {
        return computePosLineSubtotal(item);
    }

    formatPricingBadge(pt) {
        return PRICING_TYPE_LABELS[pt] || pt || "-";
    }

    formatCurrency(val) {
        return formatCurrency(val);
    }

    async submitOrder() {
        if (this.state.submitting) return;
        this.clearFormError();

        if (!this.state.selectedCustomer || !this.state.selectedCustomer.id) {
            this.state.formError = "Pilih atau tambahkan pelanggan terlebih dahulu.";
            return;
        }
        if (this.state.cart.length === 0) {
            this.state.formError = "Tambahkan minimal satu layanan laundry ke keranjang.";
            return;
        }

        const linesPayload = [];
        for (const line of this.state.cart) {
            const qty = Number(line.quantity);
            if (!Number.isFinite(qty) || qty <= 0) {
                this.state.formError = `Kuantitas/berat untuk "${line.product_name}" harus lebih dari 0.`;
                return;
            }
            const lineObj = {
                product_id: line.product_id,
                quantity: qty,
            };
            if (line.item_details && line.item_details.trim()) {
                lineObj.item_details = line.item_details.trim();
            }
            if (line.pricing_type === "area") {
                const len = Number(line.length);
                const wid = Number(line.width);
                if (!Number.isFinite(len) || len <= 0 || !Number.isFinite(wid) || wid <= 0) {
                    this.state.formError = `Panjang dan lebar untuk "${line.product_name}" harus lebih dari 0 meter.`;
                    return;
                }
                lineObj.length = len;
                lineObj.width = wid;
            }
            linesPayload.push(lineObj);
        }

        const payload = {
            partner_id: this.state.selectedCustomer.id,
            service_speed: this.state.serviceSpeed,
            delivery_type: this.state.deliveryType,
            lines: linesPayload,
        };
        if (this.state.notes && this.state.notes.trim()) {
            payload.notes = this.state.notes.trim();
        }
        if (this.state.deliveryType === "delivery") {
            const addr = (this.state.deliveryAddress || "").trim();
            if (!addr) {
                this.state.formError = "Alamat pengantaran wajib diisi untuk layanan Antar Kurir.";
                return;
            }
            const fee = this.state.deliveryFee === "" ? 0 : Number(this.state.deliveryFee);
            if (!Number.isFinite(fee) || fee < 0) {
                this.state.formError = "Ongkos kirim tidak boleh bernilai negatif.";
                return;
            }
            payload.delivery_address = addr;
            payload.delivery_fee = fee;
        }

        let payAmount = 0;
        if (this.state.recordPaymentNow) {
            payAmount = this.effectiveInstantPaymentAmount;
            if (!Number.isFinite(payAmount) || payAmount <= 0) {
                this.state.formError = "Nominal pembayaran langsung harus lebih besar dari Rp 0.";
                return;
            }
        }

        this.state.submitting = true;
        try {
            const createRes = await this.props.orderService.createOrder(payload);
            if (this._destroyed) return;
            const createdOrder = createRes && createRes.data ? createRes.data : null;
            if (!createdOrder || !createdOrder.id) {
                this.state.formError = "Pesanan dibuat namun ID order tidak ditemukan pada respons server.";
                return;
            }

            let notice = {
                type: "success",
                message: (createRes && createRes.message) || `Pesanan ${createdOrder.name} berhasil dibuat.`,
            };
            if (this.state.recordPaymentNow) {
                try {
                    await this.props.orderService.recordPayment(createdOrder.id, {
                        payment_method: this.state.paymentForm.payment_method,
                        amount_paid: payAmount,
                        reference: this.state.paymentForm.reference,
                    });
                    notice = {
                        type: "success",
                        message: `Pesanan ${createdOrder.name} berhasil dibuat dan pembayaran kasir telah dicatat.`,
                    };
                } catch (payErr) {
                    notice = {
                        type: "warning",
                        message:
                            `Pesanan ${createdOrder.name} sudah tersimpan, namun pembayaran belum tercatat: ` +
                            ((payErr && payErr.message) || "Kesalahan saat mencatat pembayaran.") +
                            " Silakan ulangi pencatatan pembayaran di bawah tanpa membuat order baru.",
                    };
                }
            }

            if (!this._destroyed) {
                this.props.onOrderCreated(createdOrder.id, notice);
            }
        } catch (err) {
            if (!this._destroyed) {
                this.state.formError = (err && err.message) || "Gagal membuat pesanan baru.";
            }
        } finally {
            if (!this._destroyed) {
                this.state.submitting = false;
            }
        }
    }
}

