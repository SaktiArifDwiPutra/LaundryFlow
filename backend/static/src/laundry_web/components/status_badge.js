/** @odoo-module **/

import { Component, xml } from "@odoo/owl";
import {
    getExpirationMeta,
    getOrderStatusMeta,
    getPaymentStatusMeta,
} from "../utils/order_formatters";

export class StatusBadge extends Component {
    static template = xml`
        <span class="lf-status-pill"
              t-att-class="'lf-tone-' + meta.tone + (props.compact ? ' is-compact' : '')"
              t-esc="meta.label"/>
    `;

    static props = {
        type: { type: String, optional: true },
        value: { type: String, optional: true },
        label: { type: String, optional: true },
        tone: { type: String, optional: true },
        compact: { type: Boolean, optional: true },
    };

    get meta() {
        if (this.props.label) {
            return {
                label: this.props.label,
                tone: this.props.tone || "neutral",
            };
        }
        if (this.props.type === "payment") {
            return getPaymentStatusMeta(this.props.value);
        }
        if (this.props.type === "expiration") {
            return getExpirationMeta(this.props.value);
        }
        return getOrderStatusMeta(this.props.value);
    }
}

