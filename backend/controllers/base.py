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
                'X-Session-Id, X-Api-Key, X-Odoo-Database, X-Tenant-Db'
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

    def _get_authenticated_user(self, req=None, session_store_fn=None):
        """
        Validates authentication and tenant isolation, returning the active res.users record.
        Returns None if request is unauthenticated, belongs to a public user, or targets
        a different tenant database than the one that issued the session token.
        Supports:
        - Active Odoo HTTP session (req.session.uid)
        - Header 'Authorization: Bearer <session_id>'
        - Header 'Authorization: Token <session_id>'
        - Header 'X-Session-Id: <session_id>'
        - Header 'X-Api-Key: <api_key>'
        - Query parameters 'session_id' or 'api_key'
        """
        req = req if req is not None else default_request
        store_lookup = session_store_fn or default_session_store
        active_db = self._get_active_db(req)

        # 1. Check standard active session
        sess = getattr(req, 'session', None)
        uid = getattr(sess, 'uid', None) if sess is not None else None
        if isinstance(uid, int) and uid:
            user = req.env['res.users'].sudo().browse(uid)
            if user.exists() and not user._is_public():
                sid = getattr(sess, 'sid', None)
                if self._is_valid_tenant_session(sess, sid, user, active_db):
                    return user
                return None

        # 2. Extract token from headers or query parameters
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

        if token:
            # 2a. Lookup in session store (with strict tenant DB match)
            try:
                store = store_lookup()
                session = store.get(token) if hasattr(store, 'get') else None
                if session and session.get('uid'):
                    user = req.env['res.users'].sudo().browse(session.get('uid'))
                    if user.exists() and not user._is_public():
                        if self._is_valid_tenant_session(session, token, user, active_db):
                            return user
                        return None
            except Exception as e:
                _logger.debug("Session lookup failed: %s", e)

            # 2b. Lookup via res.users.apikeys (scoped to active tenant DB)
            try:
                if 'res.users.apikeys' in req.env:
                    key_uid = req.env['res.users.apikeys'].sudo()._check_credentials(scope='rpc', key=token)
                    if key_uid:
                        user = req.env['res.users'].sudo().browse(key_uid)
                        if user.exists() and not user._is_public():
                            return user
            except Exception as e:
                _logger.debug("API key lookup failed: %s", e)

        # 3. Request env user fallback if valid and non-public (only when no explicit mismatched token was rejected)
        if not token and hasattr(req, 'env') and req.env and req.env.user and not req.env.user._is_public():
            return req.env.user

        return None
