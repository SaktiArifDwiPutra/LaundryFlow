import html
import json
import logging

from markupsafe import Markup
from odoo import http
from odoo.http import Response, request

from .base import BaseApiController

_logger = logging.getLogger(__name__)


class LaundryWebAppController(BaseApiController):
    """Serves the standalone OWL 2 LaundryFlow staff web application at /laundry."""

    def _safe_boot_payload(self):
        active_db = self._get_active_db(request) or ''
        csrf_token = ''
        fn = getattr(request, 'csrf_token', None)
        if callable(fn):
            try:
                tok = fn()
                if isinstance(tok, str):
                    csrf_token = tok
            except Exception:
                csrf_token = ''
        return {
            'basePath': '/laundry',
            'currentDb': active_db,
            'csrfToken': csrf_token,
        }

    def _render_nodb_selector(self, boot_json):
        """
        Pure multi-DB nodb fallback when no database is selected yet in the URL/session.
        Uses /api/laundry/auth/tenants to let the user pick a store, then redirects to /laundry?db=<tenant>
        so Odoo's QWeb asset bundler can serve the transpiled OWL 2 bundle.
        """
        safe_boot_attr = html.escape(boot_json, quote=True)
        body = f"""<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    <title>LaundryFlow Web — Pilih Toko</title>
    <link rel="stylesheet" href="/laundryflow_backend/static/src/laundry_web/app.css"/>
</head>
<body class="lf-body">
    <div id="laundryflow-root" data-boot="{safe_boot_attr}">
        <div class="lf-login-shell">
            <div class="lf-login-card">
                <div class="lf-login-header">
                    <div class="lf-brand-mark lf-brand-mark-lg">LF</div>
                    <div>
                        <h1 class="lf-login-title">LaundryFlow Web</h1>
                        <p class="lf-login-subtitle">Pilih toko untuk membuka aplikasi operasional</p>
                    </div>
                </div>
                <div id="lf-nodb-error" class="lf-alert lf-alert-error" style="display:none;"></div>
                <form id="lf-nodb-form" class="lf-form">
                    <div class="lf-field">
                        <label class="lf-label" for="lf-nodb-select">Toko / Tenant</label>
                        <select id="lf-nodb-select" class="lf-input" required="required">
                            <option value="">Memuat daftar toko...</option>
                        </select>
                    </div>
                    <button type="submit" class="lf-btn lf-btn-primary lf-btn-block">Lanjutkan</button>
                </form>
            </div>
        </div>
    </div>
    <script type="text/javascript">
        (function () {{
            var sel = document.getElementById("lf-nodb-select");
            var err = document.getElementById("lf-nodb-error");
            var form = document.getElementById("lf-nodb-form");
            fetch("/api/laundry/auth/tenants", {{ credentials: "same-origin" }})
                .then(function (r) {{ return r.json(); }})
                .then(function (res) {{
                    var data = (res && res.data) || {{}};
                    var tenants = Array.isArray(data.tenants) ? data.tenants : [];
                    if (data.current_db) {{
                        window.location.replace("/laundry/login?db=" + encodeURIComponent(data.current_db));
                        return;
                    }}
                    if (tenants.length === 1) {{
                        window.location.replace("/laundry/login?db=" + encodeURIComponent(tenants[0].db));
                        return;
                    }}
                    sel.innerHTML = '<option value="">Pilih toko...</option>';
                    tenants.forEach(function (t) {{
                        var opt = document.createElement("option");
                        opt.value = t.db;
                        opt.textContent = (t.label || t.db) + " (" + t.db + ")";
                        sel.appendChild(opt);
                    }});
                }})
                .catch(function () {{
                    err.textContent = "Gagal memuat daftar toko dari server.";
                    err.style.display = "block";
                }});
            form.addEventListener("submit", function (e) {{
                e.preventDefault();
                if (!sel.value) return;
                window.location.assign("/laundry/login?db=" + encodeURIComponent(sel.value));
            }});
        }})();
    </script>
</body>
</html>"""
        return Response(
            body,
            status=200,
            headers={
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Frame-Options': 'SAMEORIGIN',
            },
        )

    @http.route(
        ['/laundry', '/laundry/', '/laundry/<path:subpath>'],
        type='http',
        auth='none',
        methods=['GET'],
        csrf=False,
    )
    def serve_laundry_web_app(self, subpath=None, **kwargs):
        """Serve the standalone OWL 2 web application shell for /laundry and subroutes."""
        boot_payload = self._safe_boot_payload()
        boot_json = json.dumps(boot_payload)

        if getattr(request, 'db', None) and getattr(request, 'env', None) is not None:
            try:
                html_content = request.env['ir.ui.view'].sudo()._render_template(
                    'laundryflow_backend.laundry_web_app_page',
                    {
                        'doctype': Markup('<!DOCTYPE html>'),
                        'boot_json': boot_json,
                    },
                )
                return Response(
                    html_content,
                    status=200,
                    headers={
                        'Content-Type': 'text/html; charset=utf-8',
                        'Cache-Control': 'no-store',
                        'X-Frame-Options': 'SAMEORIGIN',
                    },
                )
            except Exception as exc:
                _logger.warning("Falling back to nodb /laundry selector: %s", exc)

        return self._render_nodb_selector(boot_json)
