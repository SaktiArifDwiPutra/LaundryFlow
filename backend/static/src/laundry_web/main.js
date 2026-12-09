/** @odoo-module **/

import { mount, whenReady } from "@odoo/owl";

import { LaundryFlowApp } from "./app";

whenReady(() => {
    const target = document.getElementById("laundryflow-root");
    if (target) {
        mount(LaundryFlowApp, target);
    }
});

