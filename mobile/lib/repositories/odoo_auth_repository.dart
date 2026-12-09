import '../api/api_client.dart';
import '../api/api_exception.dart';
import '../models/auth_user.dart';
import '../models/tenant_workspace.dart';
import '../utils/json_parse.dart';
import 'auth_repository.dart';

class OdooAuthRepository implements AuthRepository {
  OdooAuthRepository(this._api);

  final ApiClient _api;

  @override
  Future<TenantDiscoveryResult> fetchTenants() async {
    try {
      final json = await _api.get(
        '/api/laundry/auth/tenants',
        includeAuth: false,
        includeTenant: false,
      );
      final data = json['data'] is Map<String, dynamic>
          ? json['data'] as Map<String, dynamic>
          : const <String, dynamic>{};
      final listDbEnabled = json['list_db_enabled'] != false;
      final currentDb = jsonStringOrNull(data['current_db']);

      final rawTenants = data['tenants'] is List ? data['tenants'] as List : [];
      final tenants = rawTenants
          .whereType<Map<String, dynamic>>()
          .map(TenantWorkspace.fromJson)
          .where((t) => t.db.isNotEmpty)
          .toList();

      if (tenants.isEmpty && currentDb != null && currentDb.isNotEmpty) {
        tenants.add(
          TenantWorkspace(db: currentDb, tenant: currentDb, label: currentDb),
        );
      }

      return TenantDiscoveryResult(
        tenants: tenants,
        listDbEnabled: listDbEnabled,
        currentDb: currentDb,
      );
    } on ApiException catch (e) {
      throw AuthException(
        e.message,
        isNetworkError: e.statusCode == null,
      );
    } on TypeError {
      throw const AuthException(
        'Daftar workspace dari server tidak sesuai format.',
      );
    }
  }

  @override
  Future<AuthUser> login({
    required String db,
    required String login,
    required String password,
  }) async {
    final targetDb = db.trim();
    if (targetDb.isEmpty) {
      throw const AuthException('Pilih workspace terlebih dahulu.');
    }

    // Never send an existing session when authenticating for a workspace,
    // and ensure failed logins cannot leave a stale session behind.
    _api.sessionId = null;
    _api.tenantDb = targetDb;

    try {
      final json = await _api.post(
        '/api/laundry/auth/login',
        includeAuth: false,
        includeTenant: true,
        body: {
          'login': login.trim(),
          'password': password,
          'db': targetDb,
        },
      );
      final data = json['data'] as Map<String, dynamic>;
      final user = AuthUser.fromJson(data);

      // Strict staff-only validation: reject portal accounts, non-internal
      // accounts, and missing/malformed account classification flags.
      if (user.isPortal != false || user.isInternal != true) {
        final issuedSid = user.sessionId;
        _api.sessionId = null;
        if (issuedSid.isNotEmpty) {
          await logout(
            sessionIdOverride: issuedSid,
            tenantDbOverride: targetDb,
          );
        }
        throw const AuthException(
          'Akses ditolak: Akun portal/pelanggan tidak diizinkan mengakses aplikasi operasional kasir.',
        );
      }

      if (user.sessionId.isEmpty) {
        throw const AuthException(
          'Respons login dari server tidak menyertakan session_id.',
        );
      }

      final resolvedDb = user.tenantDb.isNotEmpty ? user.tenantDb : targetDb;
      if (user.tenantDb.isNotEmpty && user.tenantDb != targetDb) {
        throw const AuthException(
          'Server mengembalikan sesi untuk workspace yang berbeda.',
        );
      }
      final boundUser = user.copyWith(tenantDb: resolvedDb);
      _api.tenantDb = resolvedDb;
      _api.sessionId = boundUser.sessionId;
      return boundUser;
    } on AuthException {
      _api.sessionId = null;
      rethrow;
    } on ApiException catch (e) {
      _api.sessionId = null;
      throw AuthException(
        e.message,
        isNetworkError: e.statusCode == null,
      );
    } on TypeError {
      _api.sessionId = null;
      throw const AuthException(
        'Respons login dari server tidak sesuai harapan.',
      );
    }
  }

  @override
  Future<AuthUser?> verifySession({required String expectedDb}) async {
    final targetDb = expectedDb.trim();
    final activeSid = _api.sessionId;
    if (targetDb.isEmpty || activeSid == null || activeSid.isEmpty) {
      return null;
    }

    _api.tenantDb = targetDb;
    try {
      final json = await _api.get(
        '/api/laundry/auth/me',
        includeAuth: true,
        includeTenant: true,
      );
      final data = json['data'];
      if (data is! Map<String, dynamic>) {
        return null;
      }
      final user = AuthUser.fromJson(data).copyWith(sessionId: activeSid);
      if (user.isPortal == true || user.isInternal == false) {
        _api.sessionId = null;
        return null;
      }
      if (user.tenantDb.isNotEmpty && user.tenantDb != targetDb) {
        // Cross-tenant protection: never silently switch tenants on restore.
        return null;
      }
      return user.copyWith(
        tenantDb: user.tenantDb.isNotEmpty ? user.tenantDb : targetDb,
      );
    } on ApiException catch (e) {
      if (e.statusCode == 401 || e.statusCode == 403) {
        _api.sessionId = null;
        return null;
      }
      throw AuthException(
        e.message,
        isNetworkError: e.statusCode == null,
      );
    }
  }

  @override
  Future<void> logout({
    String? sessionIdOverride,
    String? tenantDbOverride,
  }) async {
    final outgoingSid = (sessionIdOverride ?? _api.sessionId)?.trim();
    final outgoingDb = (tenantDbOverride ?? _api.tenantDb)?.trim();
    // Immediately clear active client credentials before remote revocation.
    _api.sessionId = null;

    if (outgoingSid == null || outgoingSid.isEmpty) {
      return;
    }

    try {
      await _api.post(
        '/api/laundry/auth/logout',
        includeAuth: false,
        includeTenant: true,
        authTokenOverride: outgoingSid,
        tenantDbOverride: outgoingDb,
      );
    } catch (_) {
      // Best-effort remote logout; local credentials remain cleared.
    }
  }
}
