import json
import logging
from odoo import http
from odoo.http import request as default_request, Response
from odoo.http.session import session_store as default_session_store
from odoo.tools.misc import consteq

_logger = logging.getLogger(__name__)


class BaseApiController(http.Controller):
    """
    Base API Controller providing shared JSON response formatting, CORS handling,
    multi-tenant (1 store = 1 database) isolation, and unified authentication helpers
    across all LaundryFlow API controllers.
    """

    def _json_response(self, data, status=200):
        """Helper to format JSON responses with standard CORS headers (including multi-tenant DB headers)."""
        headers = {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': (
                'Content-Type, Authorization, X-Requested-With, '
                'X-Session-Id, X-Api-Key, X-Odoo-Database, X-Tenant-Db, X-CSRF-Token'
            ),
        }
        return Response(
            json.dumps(data),
            status=status,
            headers=headers
        )

    def _get_active_db(self, req=None):
        """Resolve the active tenant database name (str) for the current HTTP request."""
        req = req if req is not None else default_request
        req_db = getattr(req, 'db', None)
        if isinstance(req_db, str) and req_db.strip():
            return req_db.strip()

        headers = getattr(getattr(req, 'httprequest', None), 'headers', None)
        if headers and hasattr(headers, 'get'):
            hdr_db = headers.get('X-Odoo-Database') or headers.get('X-Tenant-Db')
            if isinstance(hdr_db, str) and hdr_db.strip():
                return hdr_db.strip()

        env = getattr(req, 'env', None)
        cr = getattr(env, 'cr', None) if env is not None else None
        dbname = getattr(cr, 'dbname', None)
        if isinstance(dbname, str) and dbname.strip():
            return dbname.strip()
        return None

    def _is_valid_tenant_session(self, session, sid, user, active_db):
        """
        Verify that a session belongs to the active tenant database (1 store = 1 DB)
        and, when session_token is present, matches the user's cryptographic session token.
        """
        session_db = session.get('db') if hasattr(session, 'get') else getattr(session, 'db', None)
        if isinstance(session_db, str) and session_db and active_db and session_db != active_db:
            _logger.warning(
                "Cross-tenant access blocked: session belongs to db '%s', request targets db '%s'",
                session_db,
                active_db,
            )
            return False

        saved_token = session.get('session_token') if hasattr(session, 'get') else getattr(session, 'session_token', None)
        if isinstance(saved_token, str) and saved_token and isinstance(sid, str) and sid:
            try:
                expected = user._compute_session_token(sid)
                if expected and not consteq(expected, saved_token):
                    _logger.warning("Session token mismatch for uid=%s on db='%s'", user.id, active_db)
                    return False
            except Exception as exc:
                _logger.debug("Session token check skipped: %s", exc)

        return True

    def _extract_auth_token(self, req=None):
        """Extract explicit Bearer/Token/Session-Id/Api-Key credential from headers or params."""
        req = req if req is not None else default_request
        headers = getattr(getattr(req, 'httprequest', None), 'headers', {}) or {}
        auth_header = (headers.get('Authorization') or '') if hasattr(headers, 'get') else ''
        token = None
        if auth_header.startswith('Bearer '):
            token = auth_header.split(' ', 1)[1].strip()
        elif auth_header.startswith('Token '):
            token = auth_header.split(' ', 1)[1].strip()

        if not token:
            params = getattr(req, 'params', {}) or {}
            token = (
                (headers.get('X-Session-Id') if hasattr(headers, 'get') else None)
                or (headers.get('X-Api-Key') if hasattr(headers, 'get') else None)
                or (params.get('session_id') if hasattr(params, 'get') else None)
                or (params.get('api_key') if hasattr(params, 'get') else None)
            )
        return token or None

    def _validate_browser_csrf(self, req=None, check_raw_session=False):
        """
        Enforce CSRF token validation for state-changing requests authenticated via
        browser session cookies.

        CSRF is bypassed ONLY when the request was actually authenticated by a
        verified API credential (auth_source == 'token'), never merely because a
        token/query parameter was supplied.
        Returns None if valid or verified token-authenticated; otherwise 403 Response.
        """
        req = req if req is not None else default_request
        method = getattr(getattr(req, 'httprequest', None), 'method', 'GET')
        if method in ('GET', 'HEAD', 'OPTIONS'):
            return None

        auth_source = getattr(req, '_laundryflow_auth_source', None)
        if not isinstance(auth_source, str):
            auth_source = None

        if auth_source == 'token':
            return None

        sess = getattr(req, 'session', None)
        uid = getattr(sess, 'uid', None) if sess is not None else None
        has_cookie_uid = isinstance(uid, int) and uid > 0

        if auth_source != 'cookie':
            if not (check_raw_session and has_cookie_uid):
                return None

        headers = getattr(getattr(req, 'httprequest', None), 'headers', {}) or {}
        csrf_token = headers.get('X-CSRF-Token') if hasattr(headers, 'get') else None
        if not csrf_token:
            params = getattr(req, 'params', {}) or {}
            csrf_token = params.get('csrf_token') if hasattr(params, 'get') else None

        validate_fn = getattr(req, 'validate_csrf', None)
        if callable(validate_fn):
            try:
                if isinstance(csrf_token, str) and csrf_token and validate_fn(csrf_token) is True:
                    return None
            except Exception as exc:
                _logger.warning("CSRF validation error: %s", exc)

        return self._json_response({
            'success': False,
            'message': 'Token CSRF tidak valid atau kedaluwarsa. Silakan muat ulang halaman.',
        }, status=403)

    def _authenticate_request(self, req=None, session_store_fn=None):
        """
        Resolve (user, auth_source) where auth_source is 'token', 'cookie', 'env', or None.
        If an explicit token/query credential is provided and invalid, do NOT fall back to cookies.
        """
        req = req if req is not None else default_request
        store_lookup = session_store_fn or default_session_store
        active_db = self._get_active_db(req)

        # 1. Check explicit token credential first (Bearer / Token / X-Session-Id / X-Api-Key / query)
        token = self._extract_auth_token(req)
        if token:
            # 1a. Lookup in session store (with strict tenant DB match)
            try:
                store = store_lookup()
                session = store.get(token) if hasattr(store, 'get') else None
                if session and session.get('uid'):
                    user = req.env['res.users'].sudo().browse(session.get('uid'))
                    if user.exists() and not user._is_public():
                        if self._is_valid_tenant_session(session, token, user, active_db):
                            return user, 'token'
                        return None, None
            except Exception as e:
                _logger.debug("Session lookup failed: %s", e)

            # 1b. Lookup via res.users.apikeys (scoped to active tenant DB)
            try:
                if hasattr(req, 'env') and req.env is not None and 'res.users.apikeys' in req.env:
                    key_uid = req.env['res.users.apikeys'].sudo()._check_credentials(scope='rpc', key=token)
                    if key_uid:
                        user = req.env['res.users'].sudo().browse(key_uid)
                        if user.exists() and not user._is_public():
                            return user, 'token'
            except Exception as e:
                _logger.debug("API key lookup failed: %s", e)

            # Explicit credential was provided but failed verification -> reject without cookie fallback.
            return None, None

        # 2. Check standard active Odoo browser cookie session (only when no explicit token was sent)
        sess = getattr(req, 'session', None)
        uid = getattr(sess, 'uid', None) if sess is not None else None
        if isinstance(uid, int) and uid:
            user = req.env['res.users'].sudo().browse(uid)
            if user.exists() and not user._is_public():
                sid = getattr(sess, 'sid', None)
                if self._is_valid_tenant_session(sess, sid, user, active_db):
                    return user, 'cookie'
                return None, None

        # 3. Request env user fallback if valid and non-public
        if hasattr(req, 'env') and req.env and req.env.user and not req.env.user._is_public():
            return req.env.user, 'env'

        return None, None

    def _get_authenticated_user(self, req=None, session_store_fn=None):
        """
        Validates authentication and tenant isolation, returning the active res.users record
        and recording req._laundryflow_auth_source ('token', 'cookie', 'env', or None).
        """
        req = req if req is not None else default_request
        user, auth_source = self._authenticate_request(req=req, session_store_fn=session_store_fn)
        try:
            req._laundryflow_auth_source = auth_source
        except Exception:
            pass
        return user
