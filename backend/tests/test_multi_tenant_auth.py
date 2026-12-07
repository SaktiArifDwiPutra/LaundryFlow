# -*- coding: utf-8 -*-
import json
from unittest.mock import MagicMock, patch

from odoo.tests.common import TransactionCase
from ..controllers.auth_controller import AuthController, _format_tenant_label
from ..controllers.base import BaseApiController


class TestMultiTenantAuth(TransactionCase):
    """Unit tests for 1-store-per-database Multi-Tenant authentication and tenant isolation."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.auth_controller = AuthController()
        cls.base_controller = BaseApiController()
        cls.admin_user = cls.env.ref("base.user_admin")

    def _make_mock_request(self, method="POST", body=None, headers=None, params=None, db=None):
        req = MagicMock()
        req.env = self.env
        req.db = db
        req.params = params or {}
        req.httprequest.method = method
        req.httprequest.headers = headers or {}
        req.httprequest.environ = {"HTTP_HOST": "laundryin.atisicloud.com", "REMOTE_ADDR": "127.0.0.1"}
        req.httprequest.data = json.dumps(body).encode("utf-8") if body is not None else b"{}"
        req.session = MagicMock()
        req.session.uid = None
        req.session.sid = "sid_tenant_laundryin_001"
        req.session.can_save = False  # Simulate router setting can_save=False when X-Odoo-Database is used
        req.session.db = None
        return req

    def test_01_format_tenant_label_and_list_tenants(self):
        """Endpoint /api/tenants menampilkan daftar DB toko beserta label yang rapi."""
        self.assertEqual(_format_tenant_label("odoo_20_laundryin"), "Laundryin")
        self.assertEqual(_format_tenant_label("odoo_20_laundry_berkah"), "Laundry Berkah")

        mock_req = self._make_mock_request(method="GET", db="odoo_20_laundryin")
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", mock_req), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.db_list", return_value=["odoo_20_laundryin", "odoo_20_berkah"]), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.odoo_config") as mock_cfg:
            mock_cfg.get.return_value = True
            resp = self.auth_controller.list_tenants()
            self.assertEqual(resp.status_code, 200)
            self.assertIn("X-Odoo-Database", resp.headers.get("Access-Control-Allow-Headers", ""))
            payload = json.loads(resp.get_data(as_text=True))
            self.assertTrue(payload["success"])
            self.assertEqual(payload["count"], 2)
            self.assertEqual(payload["data"]["tenants"][0]["db"], "odoo_20_laundryin")
            self.assertEqual(payload["data"]["tenants"][0]["label"], "Laundryin")

    def test_02_login_multi_tenant_requires_and_validates_db(self):
        """Saat ada >1 DB, login menolak jika db kosong (400) atau tidak ditemukan (404)."""
        # 1. Missing db when multiple DBs exist -> 400
        req_no_db = self._make_mock_request(
            body={"login": "admin", "password": "secret"},
            db=None,
        )
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", req_no_db), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.db_list", return_value=["odoo_20_laundryin", "odoo_20_berkah"]):
            resp_400 = self.auth_controller.login()
            self.assertEqual(resp_400.status_code, 400)

        # 2. Unknown db -> 404
        req_bad_db = self._make_mock_request(
            body={"login": "admin", "password": "secret", "db": "odoo_20_tidak_ada"},
            db=None,
        )
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", req_bad_db), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.db_list", return_value=["odoo_20_laundryin", "odoo_20_berkah"]):
            resp_404 = self.auth_controller.login()
            self.assertEqual(resp_404.status_code, 404)

    def test_03_login_with_x_odoo_database_persists_session(self):
        """Login dengan header X-Odoo-Database mengaktifkan session.can_save=True dan mengembalikan info tenant."""
        current_db = self.env.cr.dbname
        req_login = self._make_mock_request(
            body={"login": "admin", "password": "secret"},
            headers={"X-Odoo-Database": current_db},
            db=current_db,
        )
        with patch("odoo.addons.laundryflow_backend.controllers.auth_controller.request", req_login), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.db_list", return_value=[current_db, "odoo_20_berkah"]), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.db_filter", return_value=[current_db]), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.authenticate", return_value={"uid": self.admin_user.id}), \
             patch("odoo.addons.laundryflow_backend.controllers.auth_controller.save_session") as mock_save:
            resp = self.auth_controller.login()
            self.assertEqual(resp.status_code, 200)
            self.assertTrue(req_login.session.can_save)
            self.assertEqual(req_login.session.db, current_db)
            mock_save.assert_called_once()

            payload = json.loads(resp.get_data(as_text=True))
            self.assertTrue(payload["success"])
            self.assertEqual(payload["data"]["db"], current_db)
            self.assertEqual(payload["data"]["tenant"], current_db)
            self.assertEqual(payload["data"]["uid"], self.admin_user.id)

    def test_04_cross_tenant_bearer_token_blocked(self):
        """Token session milik Toko A diterima di Toko A namun ditolak (None) saat mengakses Toko B."""
        sid = "sid_toko_a_valid"
        valid_hash = self.admin_user._compute_session_token(sid)
        mock_store = MagicMock()
        mock_store.get.return_value = {
            "uid": self.admin_user.id,
            "db": "odoo_20_laundryin",
            "session_token": valid_hash,
        }

        # 1. Request ke Toko A (odoo_20_laundryin) -> DITERIMA
        req_same_tenant = self._make_mock_request(
            method="GET",
            headers={"Authorization": f"Bearer {sid}", "X-Odoo-Database": "odoo_20_laundryin"},
            db="odoo_20_laundryin",
        )
        user_ok = self.base_controller._get_authenticated_user(
            req=req_same_tenant, session_store_fn=lambda: mock_store
        )
        self.assertEqual(user_ok, self.admin_user)

        # 2. Request memakai token Toko A tapi menembak Toko B (odoo_20_berkah) -> DITOLAK!
        req_other_tenant = self._make_mock_request(
            method="GET",
            headers={"Authorization": f"Bearer {sid}", "X-Odoo-Database": "odoo_20_berkah"},
            db="odoo_20_berkah",
        )
        user_blocked = self.base_controller._get_authenticated_user(
            req=req_other_tenant, session_store_fn=lambda: mock_store
        )
        self.assertIsNone(user_blocked)

        # 3. Tampered session_token -> DITOLAK!
        mock_store_tampered = MagicMock()
        mock_store_tampered.get.return_value = {
            "uid": self.admin_user.id,
            "db": "odoo_20_laundryin",
            "session_token": "forged_invalid_token_hash",
        }
        user_tampered = self.base_controller._get_authenticated_user(
            req=req_same_tenant, session_store_fn=lambda: mock_store_tampered
        )
        self.assertIsNone(user_tampered)
