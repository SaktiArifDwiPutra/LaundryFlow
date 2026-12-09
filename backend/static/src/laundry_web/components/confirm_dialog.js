/** @odoo-module **/

import { Component, onWillUnmount, xml } from "@odoo/owl";

export class ConfirmDialog extends Component {
    static template = xml`
        <t t-if="props.open">
            <div class="lf-modal-backdrop"
                 role="presentation"
                 t-on-click="onBackdropClick">
                <div class="lf-modal-card"
                     role="dialog"
                     aria-modal="true"
                     aria-labelledby="lf-confirm-title"
                     t-on-click.stop="">
                    <div class="lf-modal-header">
                        <h3 id="lf-confirm-title" class="lf-modal-title" t-esc="props.title || 'Konfirmasi Aksi'"/>
                        <button type="button"
                                class="lf-icon-btn lf-icon-btn-sm"
                                aria-label="Tutup dialog"
                                t-att-disabled="props.submitting"
                                t-on-click="() => props.onCancel()">
                            ✕
                        </button>
                    </div>
                    <p class="lf-modal-body" t-esc="props.message"/>
                    <t t-if="props.detail">
                        <div class="lf-modal-detail" t-esc="props.detail"/>
                    </t>
                    <div class="lf-modal-actions">
                        <button type="button"
                                class="lf-btn lf-btn-secondary"
                                t-att-disabled="props.submitting"
                                t-on-click="() => props.onCancel()">
                            <t t-esc="props.cancelLabel || 'Batal'"/>
                        </button>
                        <button type="button"
                                class="lf-btn"
                                t-att-class="props.danger ? 'lf-btn-danger' : 'lf-btn-primary'"
                                t-att-disabled="props.submitting"
                                t-on-click="() => props.onConfirm()">
                            <t t-if="props.submitting">Memproses...</t>
                            <t t-else="" t-esc="props.confirmLabel || 'Konfirmasi'"/>
                        </button>
                    </div>
                </div>
            </div>
        </t>
    `;

    static props = {
        open: { type: Boolean },
        title: { type: String, optional: true },
        message: { type: String },
        detail: { type: String, optional: true },
        confirmLabel: { type: String, optional: true },
        cancelLabel: { type: String, optional: true },
        danger: { type: Boolean, optional: true },
        submitting: { type: Boolean, optional: true },
        onConfirm: { type: Function },
        onCancel: { type: Function },
    };

    setup() {
        this._onKeyDown = (ev) => {
            if (ev.key === "Escape" && this.props.open && !this.props.submitting) {
                this.props.onCancel();
            }
        };
        window.addEventListener("keydown", this._onKeyDown);
        onWillUnmount(() => {
            window.removeEventListener("keydown", this._onKeyDown);
        });
    }

    onBackdropClick() {
        if (!this.props.submitting) {
            this.props.onCancel();
        }
    }
}

