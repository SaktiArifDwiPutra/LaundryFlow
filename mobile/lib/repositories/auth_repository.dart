import '../models/auth_user.dart';
import '../models/tenant_workspace.dart';

abstract class AuthRepository {
  Future<TenantDiscoveryResult> fetchTenants();
  Future<AuthUser> login({
    required String db,
    required String login,
    required String password,
  });
  Future<AuthUser?> verifySession({required String expectedDb});
  Future<void> logout({
    String? sessionIdOverride,
    String? tenantDbOverride,
  });
}

class AuthException implements Exception {
  const AuthException(this.message, {this.isNetworkError = false});

  final String message;
  final bool isNetworkError;

  @override
  String toString() => message;
}
