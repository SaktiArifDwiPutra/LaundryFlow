# -*- coding: utf-8 -*-
import html
import json
import re
from contextlib import nullcontext
from unittest.mock import MagicMock, patch

from markupsafe import Markup

from odoo.tests.common import TransactionCase
from ..controllers.auth_controller import AuthController
from ..controllers.customer_controller import CustomerApiController
from ..controllers.order_controller import OrderApiController
from ..controllers.product_controller import ProductApiController
from ..controllers.web_app_controller import LaundryWebAppController


class TestWebAppAuth(TransactionCase):
    """Tests for Phase 1 OWL web app shell, /api/laundry/auth/*, QWeb boot JSON, and CSRF enforcement."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.auth_controller = AuthController()
        cls.web_controller = LaundryWebAppController()
        cls.customer_controller = CustomerApiController()
        cls.product_controller = ProductApiController()
        cls.order_controller = OrderApiController()

        group_user = cls.env.ref("base.group_user")
        group_portal = cls.env.ref("base.group_portal")

        cls.staff_user = cls.env["res.users"].create({
            "name": "Staff Web Test",
            "login": "staff_web_test@laundryflow.com",
            "email": "staff_web_test@laundryflow.com",
            "group_ids": [(6, 0, [group_user.id])],
        })
        cls.portal_user = cls.env["res.users"].create({
            "name": "Portal Web Test",
            "login": "portal_web_test@laundryflow.com",
            "email": "portal_web_test@laundryflow.com",
            "group_ids": [(6, 0, [group_portal.id])],
        })

    def _make_mock_request(
        self,
        method="GET",
        headers=None,
        params=None,
        uid=None,
        db=None,
        session_db=None,
        csrf_valid=True,
        csrf_token="csrf_tok_123",
        body=None,
        env=None,
    ):
        req = MagicMock()
        req.env = self.env if env is None else env
        active_db = db if db is not None else self.env.cr.dbname
        req.db = active_db
        req.params = params or {}
        req.httprequest.method = method
        req.httprequest.headers = headers or {}
        req.httprequest.environ = {"HTTP_HOST": "localhost:8069", "REMOTE_ADDR": "127.0.0.1"}
        if body is None:
            req.httprequest.data = b"{}"
        elif isinstance(body, bytes):
            req.httprequest.data = body
        else:
            req.httprequest.data = json.dumps(body).encode("utf-8")

        req.session = MagicMock()
        req.session.uid = uid
        req.session.sid = "sid_web_test_001"
        req.session.db = session_db if session_db is not None else active_db
        req.session.session_token = None
        req.session.can_save = True
        req.session.is_dirty = False
        req.session.get = lambda key, default=None: getattr(req.session, key, default)
        req.csrf_token = MagicMock(return_value=csrf_token)
        req.validate_csrf = MagicMock(return_value=csrf_valid)
        req._laundryflow_auth_source = None
        return req

    def _extract_boot_payload(self, html_body):
        match = re.search(r'id="laundryflow-root"[^>]*data-boot="([^"]*)"', html_body)
        self.assertIsNotNone(match, "Expected #laundryflow-root with data-boot attribute")
        decoded = html.unescape(match.group(1))
        return json.loads(decoded)

    def test_01_real_qweb_template_render_and_boot_json_escaping(self):
        """Req 1 & 2: Render actual QWeb view with active DB and safely parse data-boot JSON."""
        boot_input = {
            "basePath": "/laundry",
            "currentDb": 'store_"alpha"&<1>',
            "csrfToken": "csrf_'quote'&<tok>",
        }
        rendered = self.env["ir.ui.view"]._render_template(
            "laundryflow_backend.laundry_web_app_page",
            {
                "doctype": Markup("<!DOCTYPE html>"),
                "boot_json": json.dumps(boot_input),
            },
        )
        rendered_text = str(rendered)
        self.assertTrue(rendered_text.lstrip().startswith("<!DOCTYPE html>"))
        self.assertIn('id="laundryflow-root"', rendered_text)
        self.assertNotIn("laundryflow-boot", rendered_text)
        parsed = self._extract_boot_payload(rendered_text)
        self.assertEqual(parsed, boot_input)

        # Also test controller path when request.db and request.env are active
        mock_req = self._make_mock_request(method="GET", uid=None, csrf_token="tok_live_render")
        with patch("odoo.addons.laundryflow_backend.controllers.web_app_controller.request", mock_req):
            resp = self.web_controller.serve_laundry_web_app(subpath="login")
            self.assertEqual(resp.status_code, 200)
            body = resp.get_data(as_text=True)
            self.assertTrue(body.lstrip().startswith("<!DOCTYPE html>"))
            ctrl_boot = self._extract_boot_payload(body)
            self.assertEqual(ctrl_boot["basePath"], "/laundry")
            self.assertEqual(ctrl_boot["currentDb"], self.env.cr.dbname)
            self.assertEqual(ctrl_boot["csrfToken"], "tok_live_render")

    def test_02_me_unauthenticated_and_portal_rejection(self):
        """Req: /auth/me returns 401 when unauthenticated and 403 for portal users."""
        mock_unauth = self._make_mock_request(method="GET", uid=None)
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", mock_unauth), \
             patch.object(self.auth_controller, "_get_authenticated_user", return_value=None):
            resp_401 = self.auth_controller.get_current_user()
            self.assertEqual(resp_401.status_code, 401)

        mock_portal = self._make_mock_request(method="GET", uid=self.portal_user.id)
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", mock_portal), \
             patch.object(self.auth_controller, "_get_authenticated_user", return_value=self.portal_user):
            resp_403 = self.auth_controller.get_current_user()
            self.assertEqual(resp_403.status_code, 403)

    def test_03_me_internal_staff_and_cross_tenant_rejection(self):
        """Req 7: /auth/me returns safe profile for matching tenant and 401 across tenants."""
        mock_ok = self._make_mock_request(method="GET", uid=self.staff_user.id, csrf_token="csrf_tok_123")
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", mock_ok), \
             patch.object(self.auth_controller, "_get_authenticated_user", return_value=self.staff_user):
            resp = self.auth_controller.get_current_user()
            self.assertEqual(resp.status_code, 200)
            data = json.loads(resp.get_data(as_text=True))["data"]
            self.assertEqual(data["uid"], self.staff_user.id)
            self.assertTrue(data["is_internal"])
            self.assertEqual(data["csrf_token"], "csrf_tok_123")
            self.assertNotIn("password", data)
            self.assertNotIn("session_id", data)

        # Cross-tenant cookie targeting another DB must fail closed with 401
        mock_cross = self._make_mock_request(
            method="GET",
            uid=self.staff_user.id,
            db=self.env.cr.dbname,
            session_db="other_store_db",
        )
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", mock_cross):
            resp_cross = self.auth_controller.get_current_user()
            self.assertEqual(resp_cross.status_code, 401)

    def test_04_login_session_rotation_and_csrf_token_generation(self):
        """Req 3: auth='none' login rotates session and generates CSRF token even when request.env starts None."""
        mock_req = self._make_mock_request(
            method="POST",
            uid=None,
            db=self.env.cr.dbname,
            env=None,
            body={"db": self.env.cr.dbname, "login": self.staff_user.login, "password": "secret"},
        )
        # Simulate Odoo csrf_token() requiring request.env to be initialized
        mock_req.csrf_token = MagicMock(
            side_effect=lambda: "csrf_rotated_tok" if mock_req.env is not None else (_ for _ in ()).throw(RuntimeError("No env"))
        )

        def fake_authenticate(session, target_env, credential):
            session.uid = self.staff_user.id
            session.sid = "sid_rotated_002"
            return {"uid": self.staff_user.id}

        mock_registry = MagicMock()
        mock_registry.return_value.cursor.return_value = nullcontext(self.env.cr)

        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", mock_req), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.Registry", mock_registry), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.Environment", return_value=self.env), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.authenticate", side_effect=fake_authenticate), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.save_session"), \
             patch.object(self.auth_controller, "_get_available_dbs", return_value=[self.env.cr.dbname]):
            resp = self.auth_controller.login()
            self.assertEqual(resp.status_code, 200)
            payload = json.loads(resp.get_data(as_text=True))
            self.assertTrue(payload["success"])
            self.assertEqual(payload["data"]["session_id"], "sid_rotated_002")
            self.assertEqual(payload["data"]["csrf_token"], "csrf_rotated_tok")
            self.assertIsNone(mock_req.env)

    def test_05_logout_cookie_valid_invalid_csrf_and_bearer_compatibility(self):
        """Req 4, 5 & 8: Cookie logout requires valid CSRF; Bearer logout preserves Flutter compatibility."""
        # Missing/invalid CSRF on cookie logout -> 403
        req_no_csrf = self._make_mock_request(method="POST", uid=self.staff_user.id, csrf_valid=False)
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", req_no_csrf):
            resp_403 = self.auth_controller.logout_user()
            self.assertEqual(resp_403.status_code, 403)

        # Valid CSRF on cookie logout -> 200
        req_with_csrf = self._make_mock_request(
            method="POST",
            uid=self.staff_user.id,
            headers={"X-CSRF-Token": "csrf_tok_123"},
            csrf_valid=True,
        )
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", req_with_csrf), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.logout") as mock_logout, \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.session_store") as mock_store_fn:
            resp_200 = self.auth_controller.logout_user()
            self.assertEqual(resp_200.status_code, 200)
            mock_logout.assert_called_once()
            mock_store_fn.return_value.delete.assert_called_once()

        # Verified Bearer logout without CSRF -> 200 (Flutter mobile compatibility)
        req_bearer = self._make_mock_request(
            method="POST",
            uid=None,
            headers={"Authorization": "Bearer sid_mobile_001"},
        )
        mock_store = MagicMock()
        mock_store.get.return_value = {"uid": self.staff_user.id, "db": self.env.cr.dbname}
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", req_bearer), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.session_store", return_value=mock_store):
            resp_bearer = self.auth_controller.logout_user()
            self.assertEqual(resp_bearer.status_code, 200)
            mock_store.delete.assert_called_once()

    def test_06_dummy_query_or_header_token_cannot_bypass_csrf(self):
        """Req 6: ?session_id=dummy or ?api_key=dummy must not fall back to cookie or bypass CSRF."""
        for params, headers in (
            ({"session_id": "dummy_sid"}, {}),
            ({"api_key": "dummy_key"}, {}),
            ({}, {"X-Session-Id": "dummy_sid"}),
        ):
            req_attack = self._make_mock_request(
                method="POST",
                uid=self.staff_user.id,
                params=params,
                headers=headers,
                csrf_valid=False,
            )
            mock_store = MagicMock()
            mock_store.get.return_value = None

            user, auth_source = self.auth_controller._authenticate_request(
                req=req_attack,
                session_store_fn=lambda: mock_store,
            )
            self.assertIsNone(user)
            self.assertIsNone(auth_source)

            with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", req_attack), \
                 patch("odoo.addons.laundryflow_backend.controllers.auth_controller.session_store", return_value=mock_store):
                resp_logout = self.auth_controller.logout_user()
                self.assertEqual(resp_logout.status_code, 403)
                resp_me = self.auth_controller.get_current_user()
                self.assertEqual(resp_me.status_code, 401)

    def test_07_cookie_mutation_endpoints_enforce_csrf(self):
        """Req 9: All state-changing API endpoints reject missing CSRF for cookie-authenticated requests."""
        mutation_calls = [
            (
                self.customer_controller,
                "odoo.addons.laundryflow_backend.controllers.customer_controller",
                lambda: self.customer_controller.create_customer(),
                "POST",
            ),
            (
                self.customer_controller,
                "odoo.addons.laundryflow_backend.controllers.customer_controller",
                lambda: self.customer_controller.delete_customer(customer_id="1"),
                "DELETE",
            ),
            (
                self.product_controller,
                "odoo.addons.laundryflow_backend.controllers.product_controller",
                lambda: self.product_controller.update_product(product_id="1"),
                "PUT",
            ),
            (
                self.order_controller,
                "odoo.addons.laundryflow_backend.controllers.order_controller",
                lambda: self.order_controller.create_order(),
                "POST",
            ),
            (
                self.order_controller,
                "odoo.addons.laundryflow_backend.controllers.order_controller",
                lambda: self.order_controller.update_order_status(order_id=1),
                "PATCH",
            ),
            (
                self.order_controller,
                "odoo.addons.laundryflow_backend.controllers.order_controller",
                lambda: self.order_controller.record_order_payment(order_id=1),
                "POST",
            ),
        ]

        for controller, mod_path, invoke, method in mutation_calls:
            req_cookie_no_csrf = self._make_mock_request(
                method=method,
                uid=self.staff_user.id,
                csrf_valid=False,
            )
            mock_store = MagicMock()
            mock_store.get.return_value = None
            with patch(f"{mod_path}.request", req_cookie_no_csrf), \
                 patch(f"{mod_path}.session_store", return_value=mock_store):
                resp = invoke()
                self.assertEqual(
                    resp.status_code,
                    403,
                    f"Expected 403 CSRF rejection for cookie {method} on {controller.__class__.__name__}",
                )

            # Verify valid Bearer token on the same controller is accepted past CSRF check
            req_bearer = self._make_mock_request(
                method=method,
                uid=None,
                headers={"Authorization": "Bearer sid_mobile_001"},
                csrf_valid=False,
            )
            mock_bearer_store = MagicMock()
            mock_bearer_store.get.return_value = {"uid": self.staff_user.id, "db": self.env.cr.dbname}
            user, src = controller._authenticate_request(
                req=req_bearer,
                session_store_fn=lambda: mock_bearer_store,
            )
            self.assertEqual(user.id, self.staff_user.id)
            self.assertEqual(src, "token")
            req_bearer._laundryflow_auth_source = src
            self.assertIsNone(controller._validate_browser_csrf(req_bearer))

    def test_08_tenant_selection_preserved_on_refresh_and_nodb_fallback(self):
        """Req 10: Refreshing /laundry/login?db=<tenant> preserves currentDb without exposing secrets."""
        # 1. With ?db=<tenant>, server boot payload preserves currentDb across /laundry/login refresh
        mock_req_db = self._make_mock_request(
            method="GET",
            uid=None,
            db="store_bravo",
            params={"db": "store_bravo"},
            env=None,
        )
        with patch("odoo.addons.laundryflow_backend.controllers.web_app_controller.request", mock_req_db):
            resp = self.web_controller.serve_laundry_web_app(subpath="login")
            self.assertEqual(resp.status_code, 200)
            body = resp.get_data(as_text=True)
            boot = self._extract_boot_payload(body)
            self.assertEqual(boot["currentDb"], "store_bravo")
            self.assertNotIn("session_id", body)
            self.assertIn("laundryflow-root", body)
