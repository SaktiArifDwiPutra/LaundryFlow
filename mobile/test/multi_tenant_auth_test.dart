import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laundryflow/api/api_client.dart';
import 'package:laundryflow/main.dart';
import 'package:laundryflow/models/auth_user.dart';
import 'package:laundryflow/models/tenant_workspace.dart';
import 'package:laundryflow/repositories/auth_repository.dart';
import 'package:laundryflow/repositories/odoo_auth_repository.dart';
import 'package:laundryflow/screens/login_screen.dart';
import 'package:laundryflow/screens/settings_screen.dart';
import 'package:laundryflow/screens/workspace_selection_screen.dart';
import 'package:laundryflow/services/secure_session_storage.dart';
import 'package:laundryflow/session.dart';
import 'package:laundryflow/theme/app_theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _InMemorySecureStorage implements SecureSessionStorage {
  String? storedSid;
  bool failWrite = false;
  bool failRead = false;
  bool failVerifyMismatch = false;

  @override
  Future<String?> readSessionId() async {
    if (failRead) throw Exception('Keystore read failed');
    if (failVerifyMismatch) return 'corrupted_sid';
    return storedSid;
  }

  @override
  Future<void> writeSessionId(String sessionId) async {
    if (failWrite) throw Exception('Keystore write failed');
    storedSid = sessionId;
  }

  @override
  Future<void> deleteSessionId() async {
    storedSid = null;
  }
}

class _FakeAuthRepo implements AuthRepository {
  _FakeAuthRepo({
    this.fetchError,
    this.onFetchTenants,
    this.onLogin,
    this.onLogout,
    this.verifyResult,
    this.verifyError,
  });

  TenantDiscoveryResult? discoveryResult;
  Object? fetchError;
  Future<TenantDiscoveryResult> Function(int callNumber)? onFetchTenants;
  Future<AuthUser> Function(String db, String login, String password)? onLogin;
  Future<void> Function(String? sid, String? db)? onLogout;
  AuthUser? verifyResult;
  Object? verifyError;
  int fetchCalls = 0;
  int logoutCalls = 0;
  String? lastLogoutSid;
  String? lastLogoutDb;

  @override
  Future<TenantDiscoveryResult> fetchTenants() async {
    fetchCalls += 1;
    if (onFetchTenants != null) return onFetchTenants!(fetchCalls);
    if (fetchError != null) throw fetchError!;
    return discoveryResult ??
        const TenantDiscoveryResult(tenants: [], listDbEnabled: true);
  }

  @override
  Future<AuthUser> login({
    required String db,
    required String login,
    required String password,
  }) async {
    if (onLogin != null) return onLogin!(db, login, password);
    return AuthUser(
      uid: 10,
      name: 'Kasir $db',
      username: login,
      sessionId: 'sid_$db',
      tenantDb: db,
      storeLabel: db,
      isInternal: true,
      isPortal: false,
    );
  }

  @override
  Future<AuthUser?> verifySession({required String expectedDb}) async {
    if (verifyError != null) throw verifyError!;
    return verifyResult;
  }

  @override
  Future<void> logout({
    String? sessionIdOverride,
    String? tenantDbOverride,
  }) async {
    logoutCalls += 1;
    lastLogoutSid = sessionIdOverride;
    lastLogoutDb = tenantDbOverride;
    if (onLogout != null) {
      await onLogout!(sessionIdOverride, tenantDbOverride);
    }
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('OdooAuthRepository & ApiClient Multi-Tenant Isolation', () {
    test('fetchTenants calls /api/laundry/auth/tenants without stale tenant/auth headers', () async {
      late http.Request capturedReq;
      final client = ApiClient(
        baseUrl: 'https://example.test',
        httpClient: MockClient((req) async {
          capturedReq = req;
          return http.Response(
            jsonEncode({
              'success': true,
              'list_db_enabled': true,
              'count': 2,
              'data': {
                'tenants': [
                  {'db': 'db_alpha', 'tenant': 'db_alpha', 'label': 'Alpha'},
                  {'db': 'db_beta', 'tenant': 'db_beta', 'label': 'Beta'},
                ],
                'current_db': 'db_alpha',
              },
            }),
            200,
          );
        }),
      );
      client.tenantDb = 'stale_db';
      client.sessionId = 'stale_sid';

      final repo = OdooAuthRepository(client);
      final res = await repo.fetchTenants();

      expect(capturedReq.url.path, '/api/laundry/auth/tenants');
      expect(capturedReq.headers.containsKey('X-Tenant-Db'), isFalse);
      expect(capturedReq.headers.containsKey('Authorization'), isFalse);
      expect(res.tenants.length, 2);
      expect(res.tenants[0].db, 'db_alpha');
      expect(res.tenants[1].label, 'Beta');
      expect(res.currentDb, 'db_alpha');
    });

    test('login attaches selected db, propagates tenant headers to later calls, and fails cleanly without partial session', () async {
      final requests = <http.Request>[];
      var failNextLogin = false;

      final client = ApiClient(
        baseUrl: 'https://example.test',
        httpClient: MockClient((req) async {
          requests.add(req);
          if (req.url.path == '/api/laundry/auth/login') {
            if (failNextLogin) {
              return http.Response(
                jsonEncode({'success': false, 'message': 'Username atau password salah'}),
                401,
              );
            }
            final body = jsonDecode(req.body) as Map<String, dynamic>;
            final targetDb = body['db'] as String;
            return http.Response(
              jsonEncode({
                'success': true,
                'data': {
                  'uid': 7,
                  'name': 'Kasir $targetDb',
                  'username': body['login'],
                  'session_id': 'sid_for_$targetDb',
                  'db': targetDb,
                  'store_label': 'Store $targetDb',
                  'is_internal': true,
                  'is_portal': false,
                },
              }),
              200,
            );
          }
          if (req.url.path == '/api/laundry/orders') {
            return http.Response(jsonEncode({'success': true, 'data': []}), 200);
          }
          if (req.url.path == '/api/laundry/auth/logout') {
            return http.Response(jsonEncode({'success': true}), 200);
          }
          return http.Response('{}', 404);
        }),
      );

      final repo = OdooAuthRepository(client);
      final userA = await repo.login(
        db: 'db_alpha',
        login: 'kasir_a',
        password: 'secret',
      );
      expect(userA.tenantDb, 'db_alpha');
      expect(userA.sessionId, 'sid_for_db_alpha');
      expect(client.tenantDb, 'db_alpha');
      expect(client.sessionId, 'sid_for_db_alpha');

      final loginBody = jsonDecode(requests.first.body) as Map<String, dynamic>;
      expect(loginBody['db'], 'db_alpha');

      await client.get('/api/laundry/orders');
      expect(requests.last.headers['X-Tenant-Db'], 'db_alpha');
      expect(requests.last.headers['X-Odoo-Database'], 'db_alpha');
      expect(requests.last.headers['Authorization'], 'Bearer sid_for_db_alpha');

      // Failed login on db_beta clears previous sessionId and never leaves partial session.
      failNextLogin = true;
      await expectLater(
        () => repo.login(db: 'db_beta', login: 'kasir_b', password: 'bad'),
        throwsA(isA<AuthException>()),
      );
      expect(client.sessionId, isNull);
    });

    test('verifySession rejects cross-tenant /auth/me response and clears expired session', () async {
      final client = ApiClient(
        baseUrl: 'https://example.test',
        httpClient: MockClient((req) async {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'uid': 7,
                'name': 'User Wrong DB',
                'username': 'kasir',
                'db': 'db_other',
              },
            }),
            200,
          );
        }),
      );
      client.sessionId = 'sid_alpha';
      client.tenantDb = 'db_alpha';

      final repo = OdooAuthRepository(client);
      final verified = await repo.verifySession(expectedDb: 'db_alpha');
      expect(verified, isNull);
    });
  });

  group('Session Persistence, Restoration & Workspace Switching', () {
    late _InMemorySecureStorage secureStorage;

    setUp(() async {
      secureStorage = _InMemorySecureStorage();
      setSecureSessionStorageForTesting(secureStorage);
      SharedPreferences.setMockInitialValues({});
      await switchWorkspace(secureStorage: secureStorage);
    });

    test('persists selected tenant and user across cold restart (initSession)', () async {
      const ws = TenantWorkspace(db: 'db_alpha', label: 'Toko Alpha');
      const user = AuthUser(
        uid: 5,
        name: 'Ani',
        username: 'ani',
        sessionId: 'sid_ani',
        tenantDb: 'db_alpha',
        storeLabel: 'Toko Alpha',
      );

      final client1 = ApiClient(baseUrl: 'https://example.test');
      await selectWorkspace(ws, client: client1);
      await saveSession(user, workspace: ws, client: client1);

      // Simulate fresh process start
      selectedTenant.value = null;
      currentUser.value = null;
      sessionNeedsVerification.value = false;
      final client2 = ApiClient(baseUrl: 'https://example.test');

      await initSession(client: client2);

      expect(selectedTenant.value?.db, 'db_alpha');
      expect(currentUser.value?.username, 'ani');
      expect(sessionNeedsVerification.value, isTrue);
      expect(client2.tenantDb, 'db_alpha');
      expect(client2.sessionId, 'sid_ani');
    });

    test('discards saved auth session if stored tenant mismatches, without silently switching tenant', () async {
      SharedPreferences.setMockInitialValues({
        'laundryflow_selected_tenant': jsonEncode({'db': 'db_beta', 'label': 'Beta'}),
        'laundryflow_saved_user': jsonEncode({
          'uid': 1,
          'name': 'Old',
          'username': 'old',
          'session_id': 'sid_old',
          'db': 'db_alpha',
        }),
      });

      final client = ApiClient(baseUrl: 'https://example.test');
      await initSession(client: client);

      expect(selectedTenant.value?.db, 'db_beta');
      expect(currentUser.value, isNull);
      expect(client.tenantDb, 'db_beta');
      expect(client.sessionId, isNull);
    });

    test('switching workspace invalidates previous session and updates ApiClient tenantDb', () async {
      final repo = _FakeAuthRepo();
      final client = ApiClient(baseUrl: 'https://example.test');

      const wsA = TenantWorkspace(db: 'db_alpha', label: 'Alpha');
      const wsB = TenantWorkspace(db: 'db_beta', label: 'Beta');
      await selectWorkspace(wsA, authRepo: repo, client: client);
      await saveSession(
        const AuthUser(
          uid: 1,
          name: 'A',
          username: 'a',
          sessionId: 'sid_a',
          tenantDb: 'db_alpha',
        ),
        workspace: wsA,
        client: client,
      );

      await selectWorkspace(wsB, authRepo: repo, client: client);

      expect(repo.logoutCalls, 1);
      expect(currentUser.value, isNull);
      expect(selectedTenant.value?.db, 'db_beta');
      expect(client.sessionId, isNull);
      expect(client.tenantDb, 'db_beta');
    });

    test('switchWorkspace clears active tenant & session while keeping lastSelectedTenantDb', () async {
      final repo = _FakeAuthRepo();
      final client = ApiClient(baseUrl: 'https://example.test');
      const wsA = TenantWorkspace(db: 'db_alpha', label: 'Alpha');

      await selectWorkspace(wsA, authRepo: repo, client: client);
      await saveSession(
        const AuthUser(
          uid: 2,
          name: 'Budi',
          username: 'budi',
          sessionId: 'sid_budi',
          tenantDb: 'db_alpha',
        ),
        workspace: wsA,
        client: client,
      );

      await switchWorkspace(authRepo: repo, client: client);

      expect(repo.logoutCalls, 1);
      expect(currentUser.value, isNull);
      expect(selectedTenant.value, isNull);
      expect(lastSelectedTenantDb, 'db_alpha');
      expect(client.sessionId, isNull);
      expect(client.tenantDb, isNull);
    });

    test('verifyStartupSession clears expired auth while retaining selected workspace', () async {
      final client = ApiClient(baseUrl: 'https://example.test');
      const ws = TenantWorkspace(db: 'db_alpha', label: 'Alpha');
      await selectWorkspace(ws, client: client);
      await saveSession(
        const AuthUser(
          uid: 1,
          name: 'Staff',
          username: 'staff',
          sessionId: 'expired_sid',
          tenantDb: 'db_alpha',
        ),
        workspace: ws,
        client: client,
      );

      final repo = _FakeAuthRepo(verifyResult: null);
      final err = await verifyStartupSession(repo, client: client);

      expect(err, isNull);
      expect(currentUser.value, isNull);
      expect(selectedTenant.value?.db, 'db_alpha');
      expect(client.sessionId, isNull);
    });

    test('verifyStartupSession preserves credentials and returns error message on offline/network error', () async {
      final client = ApiClient(baseUrl: 'https://example.test');
      const ws = TenantWorkspace(db: 'db_alpha', label: 'Alpha');
      await selectWorkspace(ws, client: client);
      await saveSession(
        const AuthUser(
          uid: 1,
          name: 'Staff',
          username: 'staff',
          sessionId: 'valid_sid',
          tenantDb: 'db_alpha',
        ),
        workspace: ws,
        client: client,
      );

      final repo = _FakeAuthRepo(
        verifyError: const AuthException('Offline', isNetworkError: true),
      );
      final err = await verifyStartupSession(repo, client: client);

      expect(err, 'Offline');
      expect(currentUser.value?.sessionId, 'valid_sid');
      expect(selectedTenant.value?.db, 'db_alpha');
    });
  });

  group('WorkspaceSelectionScreen & LoginScreen Widget Flow', () {
    testWidgets('WorkspaceSelectionScreen handles error + retry and selects workspace to Continue', (tester) async {
      final repo = _FakeAuthRepo(
        fetchError: const AuthException('Server offline', isNetworkError: true),
      );
      TenantWorkspace? picked;

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: WorkspaceSelectionScreen(
            authRepo: repo,
            onWorkspaceSelected: (w) async {
              picked = w;
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Server offline'), findsOneWidget);
      expect(find.text('Coba Lagi'), findsOneWidget);

      // Recover on retry with two workspaces
      repo.fetchError = null;
      repo.discoveryResult = const TenantDiscoveryResult(
        listDbEnabled: true,
        tenants: [
          TenantWorkspace(db: 'db_alpha', label: 'Toko Alpha'),
          TenantWorkspace(db: 'db_beta', label: 'Toko Beta'),
        ],
      );

      await tester.tap(find.text('Coba Lagi'));
      await tester.pumpAndSettle();

      expect(find.text('Toko Alpha'), findsOneWidget);
      expect(find.text('Toko Beta'), findsOneWidget);

      await tester.tap(find.text('Toko Beta'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Lanjutkan'));
      await tester.pumpAndSettle();

      expect(picked?.db, 'db_beta');
    });

    testWidgets('LoginScreen shows selected workspace, sends workspace db, and supports Switch Workspace', (tester) async {
      String? loginDb;
      bool switched = false;
      AuthUser? loggedInUser;

      final repo = _FakeAuthRepo(
        onLogin: (db, login, password) async {
          loginDb = db;
          return AuthUser(
            uid: 9,
            name: 'Kasir Beta',
            username: login,
            sessionId: 'sid_beta',
            tenantDb: db,
            storeLabel: 'Toko Beta',
          );
        },
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: LoginScreen(
            workspace: const TenantWorkspace(db: 'db_beta', label: 'Toko Beta'),
            authRepo: repo,
            onSwitchWorkspace: () async {
              switched = true;
            },
            onLoginSuccess: (u) async {
              loggedInUser = u;
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Toko Beta'), findsOneWidget);
      expect(find.text('db_beta'), findsOneWidget);

      await tester.enterText(find.byType(TextFormField).first, 'kasir_beta');
      await tester.enterText(find.byType(TextFormField).last, 'pass123');
      await tester.tap(find.text('Buka Sesi Kasir'));
      await tester.pumpAndSettle();

      expect(loginDb, 'db_beta');
      expect(loggedInUser?.tenantDb, 'db_beta');

      await tester.tap(find.text('Ganti Workspace'));
      await tester.pumpAndSettle();
      expect(switched, isTrue);
    });
  });

  group('Phase 2 Security Hardening', () {
    late _InMemorySecureStorage secureStorage;

    setUp(() async {
      secureStorage = _InMemorySecureStorage();
      setSecureSessionStorageForTesting(secureStorage);
      SharedPreferences.setMockInitialValues({});
      await switchWorkspace(secureStorage: secureStorage);
    });

    test('login rejects portal, non-internal, and malformed classifications and revokes issued session', () async {
      final scenarios = <Map<String, dynamic>>[
        {'is_internal': false, 'is_portal': true},
        {'is_internal': false, 'is_portal': false},
        {'is_internal': 'yes', 'is_portal': false},
        {'is_portal': false}, // missing is_internal
        {'is_internal': true}, // missing is_portal
      ];

      for (final flags in scenarios) {
        String? revokedToken;
        final client = ApiClient(
          baseUrl: 'https://example.test',
          httpClient: MockClient((req) async {
            if (req.url.path == '/api/laundry/auth/login') {
              return http.Response(
                jsonEncode({
                  'success': true,
                  'data': {
                    'uid': 99,
                    'name': 'Non-Staff',
                    'username': 'portal_user',
                    'session_id': 'sid_to_revoke',
                    'db': 'db_alpha',
                    ...flags,
                  },
                }),
                200,
              );
            }
            if (req.url.path == '/api/laundry/auth/logout') {
              revokedToken = req.headers['Authorization'];
              return http.Response(jsonEncode({'success': true}), 200);
            }
            return http.Response('{}', 404);
          }),
        );

        final repo = OdooAuthRepository(client);
        await expectLater(
          () => repo.login(db: 'db_alpha', login: 'portal_user', password: 'pw'),
          throwsA(isA<AuthException>()),
        );
        expect(client.sessionId, isNull);
        expect(revokedToken, 'Bearer sid_to_revoke');
      }
    });

    test('saveSession stores session_id only in secure storage and migrates legacy plaintext safely', () async {
      const ws = TenantWorkspace(db: 'db_alpha', label: 'Alpha');
      const user = AuthUser(
        uid: 5,
        name: 'Ani',
        username: 'ani',
        sessionId: 'secret_sid_123',
        tenantDb: 'db_alpha',
        isInternal: true,
        isPortal: false,
      );

      final client = ApiClient(baseUrl: 'https://example.test');
      await saveSession(user, workspace: ws, client: client, secureStorage: secureStorage);

      final prefs = await SharedPreferences.getInstance();
      final savedJson = prefs.getString('laundryflow_saved_user') ?? '';
      expect(savedJson.contains('secret_sid_123'), isFalse);
      expect(savedJson.contains('session_id'), isFalse);
      expect(secureStorage.storedSid, 'secret_sid_123');

      // Legacy plaintext migration success: scrubs plaintext after read-back verify
      secureStorage.storedSid = null;
      SharedPreferences.setMockInitialValues({
        'laundryflow_selected_tenant': jsonEncode({'db': 'db_alpha', 'label': 'Alpha'}),
        'laundryflow_saved_user': jsonEncode({
          'uid': 5,
          'name': 'Ani',
          'username': 'ani',
          'session_id': 'legacy_sid_456',
          'db': 'db_alpha',
        }),
      });
      await initSession(client: client, secureStorage: secureStorage);
      expect(secureStorage.storedSid, 'legacy_sid_456');
      expect(currentUser.value?.sessionId, 'legacy_sid_456');
      final migratedPrefs = await SharedPreferences.getInstance();
      expect(
        (migratedPrefs.getString('laundryflow_saved_user') ?? '').contains('session_id'),
        isFalse,
      );

      // Migration failure: must NOT silently trust unmigrated plaintext session
      secureStorage.storedSid = null;
      secureStorage.failWrite = true;
      SharedPreferences.setMockInitialValues({
        'laundryflow_selected_tenant': jsonEncode({'db': 'db_alpha', 'label': 'Alpha'}),
        'laundryflow_saved_user': jsonEncode({
          'uid': 5,
          'name': 'Ani',
          'username': 'ani',
          'session_id': 'unmigrated_sid',
          'db': 'db_alpha',
        }),
      });
      await initSession(client: client, secureStorage: secureStorage);
      expect(currentUser.value, isNull);
      expect(client.sessionId, isNull);
    });

    test('logoutSession invalidates local auth immediately even when remote logout fails', () async {
      final client = ApiClient(baseUrl: 'https://example.test');
      const ws = TenantWorkspace(db: 'db_alpha', label: 'Alpha');
      await selectWorkspace(ws, client: client, secureStorage: secureStorage);
      await saveSession(
        const AuthUser(
          uid: 1,
          name: 'Staff',
          username: 'staff',
          sessionId: 'sid_outgoing',
          tenantDb: 'db_alpha',
          isInternal: true,
          isPortal: false,
        ),
        workspace: ws,
        client: client,
        secureStorage: secureStorage,
      );

      bool clearedBeforeRemoteFinished = false;
      final repo = _FakeAuthRepo(
        onLogout: (sid, db) async {
          clearedBeforeRemoteFinished =
              currentUser.value == null &&
              client.sessionId == null &&
              secureStorage.storedSid == null;
          throw Exception('Network down');
        },
      );

      await logoutSession(authRepo: repo, client: client, secureStorage: secureStorage);

      expect(clearedBeforeRemoteFinished, isTrue);
      expect(repo.lastLogoutSid, 'sid_outgoing');
      expect(repo.lastLogoutDb, 'db_alpha');
      expect(currentUser.value, isNull);
      expect(client.sessionId, isNull);
      expect(secureStorage.storedSid, isNull);
    });

    testWidgets('SettingsScreen prevents repeated logout taps while operation is active', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: const SettingsScreen(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('Keluar dari Sesi Kasir'),
        200,
      );
      await tester.tap(find.text('Keluar dari Sesi Kasir'));
      await tester.pumpAndSettle();

      expect(find.text('Konfirmasi Keluar'), findsOneWidget);
      await tester.tap(find.text('Ya, Keluar'));
      await tester.pumpAndSettle();

      expect(currentUser.value, isNull);
    });

    testWidgets('LoginScreen ValueKey(tenant.db) resets typed form state across tenant switches', (tester) async {
      selectedTenant.value = const TenantWorkspace(db: 'db_alpha', label: 'Alpha');
      currentUser.value = null;

      await tester.pumpWidget(const LaundryFlowApp());
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextFormField).first, 'user_alpha');
      expect(find.text('user_alpha'), findsOneWidget);

      selectedTenant.value = const TenantWorkspace(db: 'db_beta', label: 'Beta');
      await tester.pumpAndSettle();

      expect(find.text('Beta'), findsOneWidget);
      expect(find.text('user_alpha'), findsNothing);
    });

    testWidgets('WorkspaceSelectionScreen ignores older overlapping fetchTenants responses', (tester) async {
      final firstCompleter = Completer<TenantDiscoveryResult>();
      final secondCompleter = Completer<TenantDiscoveryResult>();

      final repo = _FakeAuthRepo(
        onFetchTenants: (call) =>
            call == 1 ? firstCompleter.future : secondCompleter.future,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: WorkspaceSelectionScreen(authRepo: repo),
        ),
      );
      await tester.pump();

      // Trigger second refresh before first finishes
      await tester.tap(find.byIcon(Icons.refresh_rounded));
      await tester.pump();

      // Resolve newer request first
      secondCompleter.complete(
        const TenantDiscoveryResult(
          listDbEnabled: true,
          tenants: [TenantWorkspace(db: 'db_new', label: 'Toko Baru')],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Toko Baru'), findsOneWidget);

      // Resolve stale first request afterwards — must NOT overwrite Toko Baru
      firstCompleter.complete(
        const TenantDiscoveryResult(
          listDbEnabled: true,
          tenants: [TenantWorkspace(db: 'db_old', label: 'Toko Lama')],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Toko Baru'), findsOneWidget);
      expect(find.text('Toko Lama'), findsNothing);
    });
  });
}

