/** @odoo-module **/

import { Component, xml } from "@odoo/owl";

export class LoadingScreen extends Component {
    static template = xml`
        <div class="lf-loading-screen">
            <div class="lf-loading-card">
                <div class="lf-spinner" aria-hidden="true"></div>
                <div class="lf-loading-title">LaundryFlow</div>
                <p class="lf-loading-subtitle" t-esc="props.message or 'Memeriksa sesi operasional...'"/>
            </div>
        </div>
    `;

    static props = {
        message: { type: String, optional: true },
    };
}

