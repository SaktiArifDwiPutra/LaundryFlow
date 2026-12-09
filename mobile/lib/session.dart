import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../models/auth_user.dart';
import '../models/tenant_workspace.dart';
import '../repositories/auth_repository.dart';
import 'services/secure_session_storage.dart';

const String _userPrefsKey = 'laundryflow_saved_user';
const String _tenantPrefsKey = 'laundryflow_selected_tenant';
const String _lastTenantDbPrefsKey = 'laundryflow_last_tenant_db';

final ValueNotifier<TenantWorkspace?> selectedTenant =
    ValueNotifier<TenantWorkspace?>(null);
final ValueNotifier<AuthUser?> currentUser = ValueNotifier<AuthUser?>(null);
final ValueNotifier<bool> sessionNeedsVerification = ValueNotifier<bool>(false);
String? lastSelectedTenantDb;

SecureSessionStorage _defaultSecureStorage = const FlutterSecureSessionStorage();

@visibleForTesting
void setSecureSessionStorageForTesting(SecureSessionStorage storage) {
  _defaultSecureStorage = storage;
}

void syncApiClientContext(ApiClient client) {
  client.tenantDb = selectedTenant.value?.db;
  client.sessionId = currentUser.value?.sessionId;
}

Future<void> initSession({
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) async {
  final storage = secureStorage ?? _defaultSecureStorage;
  try {
    final prefs = await SharedPreferences.getInstance();
    lastSelectedTenantDb = prefs.getString(_lastTenantDbPrefsKey);

    TenantWorkspace? restoredTenant;
    final tenantJsonStr = prefs.getString(_tenantPrefsKey);
    if (tenantJsonStr != null && tenantJsonStr.isNotEmpty) {
      final decodedTenant = jsonDecode(tenantJsonStr);
      if (decodedTenant is Map<String, dynamic>) {
        final candidate = TenantWorkspace.fromJson(decodedTenant);
        if (candidate.db.isNotEmpty) {
          restoredTenant = candidate;
        }
      }
    }
    selectedTenant.value = restoredTenant;

    AuthUser? restoredUser;
    final userJsonStr = prefs.getString(_userPrefsKey);
    if (userJsonStr != null && userJsonStr.isNotEmpty) {
      final decodedUser = jsonDecode(userJsonStr);
      if (decodedUser is Map<String, dynamic>) {
        final candidateProfile = AuthUser.fromJson(decodedUser);
        final legacyPlaintextSid = candidateProfile.sessionId.trim();

        String? effectiveSid;
        bool migrationFailed = false;

        if (legacyPlaintextSid.isNotEmpty) {
          // Safe migration from legacy plaintext SharedPreferences session_id:
          // write to secure storage, verify read-back, only then scrub plaintext.
          try {
            await storage.writeSessionId(legacyPlaintextSid);
            final verifiedSid = await storage.readSessionId();
            if (verifiedSid == legacyPlaintextSid) {
              effectiveSid = verifiedSid;
              await prefs.setString(
                _userPrefsKey,
                jsonEncode(candidateProfile.toPublicProfileJson()),
              );
            } else {
              migrationFailed = true;
            }
          } catch (_) {
            migrationFailed = true;
          }
        } else {
          try {
            effectiveSid = await storage.readSessionId();
          } catch (_) {
            effectiveSid = null;
          }
        }

        final matchesTenant = !migrationFailed &&
            restoredTenant != null &&
            effectiveSid != null &&
            effectiveSid.isNotEmpty &&
            (candidateProfile.tenantDb.isEmpty ||
                candidateProfile.tenantDb == restoredTenant.db);

        if (matchesTenant) {
          restoredUser = candidateProfile.copyWith(
            sessionId: effectiveSid,
            tenantDb: candidateProfile.tenantDb.isEmpty
                ? restoredTenant.db
                : candidateProfile.tenantDb,
          );
        } else if (!migrationFailed) {
          await prefs.remove(_userPrefsKey);
          try {
            await storage.deleteSessionId();
          } catch (_) {}
        }
      }
    }

    currentUser.value = restoredUser;
    sessionNeedsVerification.value =
        restoredTenant != null && restoredUser != null;

    if (client != null) {
      syncApiClientContext(client);
    }
  } catch (e) {
    debugPrint('Gagal memuat sesi tersimpan: $e');
    selectedTenant.value = null;
    currentUser.value = null;
    sessionNeedsVerification.value = false;
  }
}

Future<void> selectWorkspace(
  TenantWorkspace workspace, {
  AuthRepository? authRepo,
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) async {
  final previousUser = currentUser.value;
  final previousTenant = selectedTenant.value;
  final outgoingSid = client?.sessionId ?? previousUser?.sessionId;
  final outgoingDb = previousTenant?.db ?? previousUser?.tenantDb;
  final switchingDifferentTenant =
      previousTenant != null && previousTenant.db != workspace.db;

  // Immediately invalidate prior local credentials before switching tenants.
  if (previousUser != null &&
      (switchingDifferentTenant ||
          previousTenant == null ||
          previousUser.tenantDb != workspace.db)) {
    await clearAuthSession(client: client, secureStorage: secureStorage);
    if (outgoingSid != null && outgoingSid.isNotEmpty) {
      try {
        await authRepo?.logout(
          sessionIdOverride: outgoingSid,
          tenantDbOverride: outgoingDb,
        );
      } catch (_) {
        // Best-effort remote revocation; local state is already cleared.
      }
    }
  }

  selectedTenant.value = workspace;
  lastSelectedTenantDb = workspace.db;
  if (client != null) {
    client.tenantDb = workspace.db;
  }

  try {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tenantPrefsKey, jsonEncode(workspace.toJson()));
    await prefs.setString(_lastTenantDbPrefsKey, workspace.db);
  } catch (e) {
    debugPrint('Gagal menyimpan workspace: $e');
  }
}

Future<void> logoutSession({
  AuthRepository? authRepo,
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) async {
  final outgoingSid = client?.sessionId ?? currentUser.value?.sessionId;
  final outgoingDb =
      client?.tenantDb ?? selectedTenant.value?.db ?? currentUser.value?.tenantDb;

  // Immediately invalidate local auth state so no in-flight UI can keep using it.
  await clearAuthSession(client: client, secureStorage: secureStorage);

  if (outgoingSid != null && outgoingSid.isNotEmpty) {
    try {
      await authRepo?.logout(
        sessionIdOverride: outgoingSid,
        tenantDbOverride: outgoingDb,
      );
    } catch (_) {
      // Remote logout failure must never restore local authentication.
    }
  }
}

Future<void> switchWorkspace({
  AuthRepository? authRepo,
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) async {
  final outgoingSid = client?.sessionId ?? currentUser.value?.sessionId;
  final outgoingDb =
      client?.tenantDb ?? selectedTenant.value?.db ?? currentUser.value?.tenantDb;

  // Immediately clear local session + active workspace before remote logout.
  await clearAuthSession(client: client, secureStorage: secureStorage);
  selectedTenant.value = null;
  if (client != null) {
    client.tenantDb = null;
  }

  try {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tenantPrefsKey);
  } catch (e) {
    debugPrint('Gagal menghapus workspace aktif: $e');
  }

  if (outgoingSid != null && outgoingSid.isNotEmpty) {
    try {
      await authRepo?.logout(
        sessionIdOverride: outgoingSid,
        tenantDbOverride: outgoingDb,
      );
    } catch (_) {
      // Best-effort remote session cleanup.
    }
  }
}

Future<void> saveSession(
  AuthUser user, {
  TenantWorkspace? workspace,
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) async {
  final storage = secureStorage ?? _defaultSecureStorage;
  final targetWorkspace = workspace ??
      selectedTenant.value ??
      (user.tenantDb.isNotEmpty
          ? TenantWorkspace(
              db: user.tenantDb,
              tenant: user.tenantDb,
              label: user.storeLabel.isNotEmpty
                  ? user.storeLabel
                  : user.tenantDb,
            )
          : null);

  final boundUser = (targetWorkspace != null && user.tenantDb.isEmpty)
      ? user.copyWith(tenantDb: targetWorkspace.db)
      : user;

  // Persist session_id only in secure storage; never write it to SharedPreferences.
  await storage.writeSessionId(boundUser.sessionId);

  if (targetWorkspace != null) {
    selectedTenant.value = targetWorkspace;
    lastSelectedTenantDb = targetWorkspace.db;
  }

  sessionNeedsVerification.value = false;
  currentUser.value = boundUser;

  if (client != null) {
    syncApiClientContext(client);
  }

  try {
    final prefs = await SharedPreferences.getInstance();
    if (targetWorkspace != null) {
      await prefs.setString(
        _tenantPrefsKey,
        jsonEncode(targetWorkspace.toJson()),
      );
      await prefs.setString(_lastTenantDbPrefsKey, targetWorkspace.db);
    }
    await prefs.setString(
      _userPrefsKey,
      jsonEncode(boundUser.toPublicProfileJson()),
    );
  } catch (e) {
    debugPrint('Gagal menyimpan profil sesi: $e');
  }
}

Future<void> clearAuthSession({
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) async {
  final storage = secureStorage ?? _defaultSecureStorage;
  sessionNeedsVerification.value = false;
  currentUser.value = null;
  if (client != null) {
    client.sessionId = null;
  }
  try {
    await storage.deleteSessionId();
  } catch (e) {
    debugPrint('Gagal menghapus kredensial aman: $e');
  }
  try {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_userPrefsKey);
  } catch (e) {
    debugPrint('Gagal menghapus profil sesi: $e');
  }
}

Future<void> clearSession({
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) =>
    clearAuthSession(client: client, secureStorage: secureStorage);

Future<String?> verifyStartupSession(
  AuthRepository repo, {
  ApiClient? client,
  SecureSessionStorage? secureStorage,
}) async {
  final tenant = selectedTenant.value;
  final user = currentUser.value;
  if (tenant == null || user == null) {
    sessionNeedsVerification.value = false;
    return null;
  }

  try {
    final verified = await repo.verifySession(expectedDb: tenant.db);
    if (verified == null) {
      await clearAuthSession(client: client, secureStorage: secureStorage);
      return null;
    }
    if (verified.tenantDb.isNotEmpty && verified.tenantDb != tenant.db) {
      await clearAuthSession(client: client, secureStorage: secureStorage);
      return null;
    }
    await saveSession(
      verified,
      workspace: tenant,
      client: client,
      secureStorage: secureStorage,
    );
    return null;
  } on AuthException catch (e) {
    if (!e.isNetworkError) {
      await clearAuthSession(client: client, secureStorage: secureStorage);
      return null;
    }
    return e.message;
  } catch (_) {
    await clearAuthSession(client: client, secureStorage: secureStorage);
    return null;
  }
}
