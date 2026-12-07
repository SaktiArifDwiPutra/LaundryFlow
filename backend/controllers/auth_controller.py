import json
import logging
from contextlib import nullcontext

from odoo import http
from odoo.api import Environment
from odoo.http import request
from odoo.http.router import db_filter, db_list
from odoo.http.session import authenticate, logout, save_session, session_store
from odoo.orm.registry import Registry
from odoo.tools import config as odoo_config

from .base import BaseApiController

_logger = logging.getLogger(__name__)


def _format_tenant_label(dbname):
    """Ubah nama database seperti 'odoo_20_laundryin' menjadi label rapi 'Laundryin'."""
    label = dbname
    for prefix in ("odoo_20_", "odoo20_", "odoo_"):
        if label.lower().startswith(prefix) and len(label) > len(prefix):
            label = label[len(prefix):]
            break
    return label.replace("_", " ").strip().title() or dbname


class AuthController(BaseApiController):
    """Controller for multi-tenant (1 store = 1 database) authentication and tenant discovery."""

    def _get_available_dbs(self, req=None):
        req = req if req is not None else request
        environ = getattr(getattr(req, "httprequest", None), "environ", {}) or {}
        host = environ.get("HTTP_HOST")
        try:
            return list(db_list(force=True, host=host))
        except Exception as exc:
            _logger.debug("db_list lookup fallback: %s", exc)
            active = self._get_active_db(req)
            return [active] if active else []

    def _resolve_target_db(self, body, req=None):
        """
        Tentukan database toko (tenant) tujuan login dengan urutan prioritas:
        1. JSON body: 'db' / 'tenant' / 'database'
        2. HTTP header: 'X-Odoo-Database' / 'X-Tenant-Db'
        3. Query param: 'db'
        4. request.db aktif (jika server hanya memiliki 1 DB / sudah dipilih)
        """
        req = req if req is not None else request
        for key in ("db", "tenant", "database"):
            val = body.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()

        headers = getattr(getattr(req, "httprequest", None), "headers", {}) or {}
        if hasattr(headers, "get"):
            hdr_db = headers.get("X-Odoo-Database") or headers.get("X-Tenant-Db")
            if isinstance(hdr_db, str) and hdr_db.strip():
                return hdr_db.strip()

        params = getattr(req, "params", {}) or {}
        if hasattr(params, "get"):
            param_db = params.get("db")
            if isinstance(param_db, str) and param_db.strip():
                return param_db.strip()

        req_db = getattr(req, "db", None)
        if isinstance(req_db, str) and req_db.strip():
            return req_db.strip()

        available = self._get_available_dbs(req)
        if len(available) == 1:
            return available[0]
        return None

    @http.route(
        ['/api/tenants', '/api/auth/tenants', '/api/laundry/auth/tenants'],
        type='http',
        auth='none',
        methods=['GET', 'OPTIONS'],
        csrf=False,
    )
    def list_tenants(self, **kwargs):
        """Kembalikan daftar database / toko (tenant) yang tersedia pada server Odoo ini."""
        if request.httprequest.method == 'OPTIONS':
            return self._json_response({'status': 'ok'})

        list_db_enabled = bool(odoo_config.get('list_db', True))
        if not list_db_enabled:
            return self._json_response({
                'success': True,
                'list_db_enabled': False,
                'data': {
                    'tenants': [],
                    'current_db': self._get_active_db(request),
                },
            })

        dbs = self._get_available_dbs(request)
        tenants = [
            {
                'db': dbname,
                'tenant': dbname,
                'label': _format_tenant_label(dbname),
            }
            for dbname in dbs
        ]
        return self._json_response({
            'success': True,
            'list_db_enabled': True,
            'count': len(tenants),
            'data': {
                'tenants': tenants,
                'current_db': self._get_active_db(request),
            },
        })

    @http.route(
        ['/api/laundry/auth/login', '/api/auth/login'],
        type='http',
        auth='none',
        methods=['POST', 'OPTIONS'],
        csrf=False,
    )
    def login(self, **kwargs):
        if request.httprequest.method == 'OPTIONS':
            return self._json_response({'status': 'ok'})

        try:
            raw_data = request.httprequest.data.decode('utf-8') if request.httprequest.data else '{}'
            body = json.loads(raw_data or '{}')
        except (ValueError, UnicodeDecodeError):
            return self._json_response({
                'success': False,
                'message': 'Format JSON body tidak valid',
            }, status=400)

        login_user = body.get('login') or body.get('username')
        password = body.get('password')
        if not login_user or not password:
            return self._json_response({
                'success': False,
                'message': 'Username dan password wajib diisi',
            }, status=400)

        target_db = self._resolve_target_db(body, request)
        if not target_db:
            return self._json_response({
                'success': False,
                'message': 'Nama database / toko (db) wajib diisi pada mode multi-tenant',
            }, status=400)

        available_dbs = self._get_available_dbs(request)
        environ = getattr(request.httprequest, 'environ', {}) or {}
        host = environ.get('HTTP_HOST')
        if available_dbs and target_db not in available_dbs:
            return self._json_response({
                'success': False,
                'message': f"Toko / database '{target_db}' tidak ditemukan",
            }, status=404)
        try:
            if available_dbs and not db_filter([target_db], host=host):
                return self._json_response({
                    'success': False,
                    'message': f"Toko / database '{target_db}' tidak diizinkan pada host ini",
                }, status=403)
        except Exception:
            pass

        try:
            current_req_db = self._get_active_db(request)
            has_matching_env = (
                current_req_db == target_db
                and getattr(request, 'env', None) is not None
            )

            cr_ctx = nullcontext(None) if has_matching_env else Registry(target_db).cursor()
            with cr_ctx as new_cr:
                target_env = request.env if has_matching_env else Environment(new_cr, None, {})

                credential = {'login': login_user, 'password': password, 'type': 'password'}
                auth_info = authenticate(request.session, target_env, credential)
                uid = auth_info.get('uid')
                if not uid:
                    return self._json_response({
                        'success': False,
                        'message': 'Username atau password salah',
                    }, status=401)

                # Penting: saat X-Odoo-Database dikirim, router Odoo menandai session.can_save = False.
                # Kita aktifkan kembali agar session_id tersimpan ke session_store untuk Bearer auth berikutnya.
                request.session.can_save = True
                request.session.db = target_db
                request.session.is_dirty = True
                save_session(request, target_env)

                user = target_env['res.users'].sudo().browse(uid)
                company = user.company_id

                return self._json_response({
                    'success': True,
                    'message': 'Login berhasil',
                    'data': {
                        'uid': uid,
                        'name': user.name,
                        'username': user.login,
                        'session_id': request.session.sid,
                        'db': target_db,
                        'tenant': target_db,
                        'store_label': _format_tenant_label(target_db),
                        'company_id': company.id if company else False,
                        'company_name': company.name if company else _format_tenant_label(target_db),
                    }
                })
        except Exception as e:
            _logger.exception("Login error on db '%s': %s", target_db, str(e))
            return self._json_response({
                'success': False,
                'message': 'Username atau password salah',
            }, status=401)

    @http.route(
        ['/api/laundry/auth/logout', '/api/auth/logout'],
        type='http',
        auth='none',
        methods=['POST', 'OPTIONS'],
        csrf=False,
    )
    def logout_user(self, **kwargs):
        """Logout dan hapus sesi aktif tenant."""
        if request.httprequest.method == 'OPTIONS':
            return self._json_response({'status': 'ok'})

        headers = getattr(request.httprequest, 'headers', {}) or {}
        auth_header = headers.get('Authorization') or ''
        token = None
        if auth_header.startswith('Bearer ') or auth_header.startswith('Token '):
            token = auth_header.split(' ', 1)[1].strip()
        if not token:
            token = headers.get('X-Session-Id') or request.params.get('session_id')

        try:
            store = session_store()
            if token:
                sess = store.get(token)
                if sess:
                    store.delete(sess)
            if getattr(request, 'session', None) and getattr(request.session, 'uid', None):
                logout(request.session, keep_db=False)
                store.delete(request.session)
        except Exception as exc:
            _logger.debug("Logout cleanup warning: %s", exc)

        return self._json_response({
            'success': True,
            'message': 'Logout berhasil',
        })
