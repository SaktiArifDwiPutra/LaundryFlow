import '../models/auth_user.dart';
import '../models/tenant_workspace.dart';
import 'auth_repository.dart';

class MockAuthRepository implements AuthRepository {
  static const _mockLogin = 'staf';
  static const _mockPassword = 'staf123';
  static const _defaultDb = 'mock_store_db';

  @override
  Future<TenantDiscoveryResult> fetchTenants() async {
    await Future.delayed(const Duration(milliseconds: 200));
    return const TenantDiscoveryResult(
      listDbEnabled: true,
      currentDb: _defaultDb,
      tenants: [
        TenantWorkspace(
          db: _defaultDb,
          tenant: _defaultDb,
          label: 'Mock Store',
        ),
      ],
    );
  }

  @override
  Future<AuthUser> login({
    required String db,
    required String login,
    required String password,
  }) async {
    await Future.delayed(const Duration(milliseconds: 600));

    if (db.trim().isEmpty) {
      throw const AuthException('Pilih workspace terlebih dahulu');
    }
    if (login.trim().isEmpty || password.isEmpty) {
      throw const AuthException('Username dan password wajib diisi');
    }
    if (login.trim() != _mockLogin || password != _mockPassword) {
      throw const AuthException('Username atau password salah');
    }

    final Map<String, dynamic> response = {
      'success': true,
      'message': 'Login berhasil',
      'data': {
        'uid': 7,
        'name': 'Staf Satu',
        'username': 'staf',
        'session_id': 'mock-session-id',
        'db': db.trim(),
        'store_label': db.trim(),
        'is_internal': true,
        'is_portal': false,
      },
    };
    return AuthUser.fromJson(response['data'] as Map<String, dynamic>);
  }

  @override
  Future<AuthUser?> verifySession({required String expectedDb}) async {
    return AuthUser(
      uid: 7,
      name: 'Staf Satu',
      username: 'staf',
      sessionId: 'mock-session-id',
      tenantDb: expectedDb,
      storeLabel: expectedDb,
      isInternal: true,
      isPortal: false,
    );
  }

  @override
  Future<void> logout({
    String? sessionIdOverride,
    String? tenantDbOverride,
  }) async {
    await Future.delayed(const Duration(milliseconds: 200));
  }
}
