# -*- coding: utf-8 -*-
# Monkeypatch Odoo 20 core bug in fields_binary.py where convert_to_cache crashes
# if dict has empty content and a filename (AttributeError: 'NoneType' object has no attribute 'filename')
try:
    from odoo.orm import fields_binary

    _orig_convert_to_cache = fields_binary.Binary.convert_to_cache

    def _safe_convert_to_cache(self, value, records, validate=True):
        if isinstance(value, dict) and 'content' in value:
            filename = value.get('filename') or ''
            binary_value = self.convert_to_cache(value['content'], records)
            if filename and binary_value and binary_value.filename != filename:
                binary_value = fields_binary.BinaryBytes(binary_value.content, filename=filename)
            return binary_value
        return _orig_convert_to_cache(self, value, records, validate=validate)

    fields_binary.Binary.convert_to_cache = _safe_convert_to_cache
except Exception:
    pass

# Compatibility patch for Odoo 20: get_param and set_param on ir.config_parameter
try:
    from odoo.addons.base.models import ir_config_parameter

    if not hasattr(ir_config_parameter.IrConfigParameter, 'get_param'):
        def _get_param(self, key, default=False):
            val = self.get_str(key, default=None)
            if val is None:
                return default
            return val
        ir_config_parameter.IrConfigParameter.get_param = _get_param

    if not hasattr(ir_config_parameter.IrConfigParameter, 'set_param'):
        def _set_param(self, key, value):
            return self.set_str(key, str(value) if value is not None else '')
        ir_config_parameter.IrConfigParameter.set_param = _set_param
except Exception:
    pass

# Patch Odoo 20 core bug where visiting /web/database/manager with an active logged-in session
# due for soft rotation crashes with TypeError ('NoneType' object is not subscriptable)
# because database management endpoints close env.cr before post_dispatch save_session runs.
try:
    from odoo.http import session as odoo_http_session

    _db_mgmt_paths = (
        '/web/database/manager',
        '/web/database/selector',
        '/web/database/create',
        '/web/database/duplicate',
        '/web/database/drop',
        '/web/database/backup',
        '/web/database/restore',
        '/web/database/change_password',
    )
    _existing_excluded = tuple(getattr(odoo_http_session, 'SESSION_ROTATION_EXCLUDED_PATHS', ()))
    odoo_http_session.SESSION_ROTATION_EXCLUDED_PATHS = tuple(
        dict.fromkeys(_existing_excluded + _db_mgmt_paths)
    )
except Exception:
    pass

from . import utils
from . import models
from . import controllers

# Enable multi-database (1 store = 1 DB) nodb routing for LaundryFlow API endpoints
# (/api/docs, /api/openapi.json, /api/laundry/auth/tenants, /api/laundry/auth/login, OPTIONS preflight)
# and auto-resolve request.db from X-Tenant-Db, ?db=, or Bearer session_id when >1 DB exists.
try:
    from odoo.tools import config as _odoo_cfg
    from odoo.http import router as _odoo_router
    from odoo.http.session import session_store as _odoo_session_store

    _swm = list(_odoo_cfg.get('server_wide_modules') or ['base', 'web'])
    for _mod_name in ('laundryflow_backend', 'LaundryFlow'):
        if _mod_name not in _swm:
            _swm.append(_mod_name)
    _odoo_cfg['server_wide_modules'] = _swm
    _odoo_router.root.__dict__.pop('nodb_routing_map', None)

    if not getattr(_odoo_router, '_laundryflow_db_resolver_patched', False):
        _orig_set_session_and_dbname = _odoo_router._set_session_and_dbname

        def _laundryflow_set_session_and_dbname(req):
            _orig_set_session_and_dbname(req)
            if not req.db and req.httprequest.path.startswith(('/api/', '/docs', '/scalar')):
                host = req.httprequest.environ.get('HTTP_HOST')
                candidate_db = (
                    req.httprequest.headers.get('X-Tenant-Db')
                    or req.httprequest.args.get('db')
                )
                if not candidate_db:
                    auth_hdr = req.httprequest.headers.get('Authorization') or ''
                    tok = None
                    if auth_hdr.startswith(('Bearer ', 'Token ')):
                        tok = auth_hdr.split(' ', 1)[1].strip()
                    if not tok:
                        tok = req.httprequest.headers.get('X-Session-Id')
                    if tok:
                        try:
                            tok_sess = _odoo_session_store().get(tok)
                            if tok_sess and tok_sess.get('db'):
                                candidate_db = tok_sess.get('db')
                        except Exception:
                            candidate_db = None
                if candidate_db and _odoo_router.db_filter([candidate_db], host=host):
                    req.db = candidate_db
                    req.session.db = candidate_db
                    req.session.can_save = False

        _odoo_router._set_session_and_dbname = _laundryflow_set_session_and_dbname
        _odoo_router._laundryflow_db_resolver_patched = True
except Exception:
    pass

