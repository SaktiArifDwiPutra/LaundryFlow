import 'package:material_ui/material_ui.dart';

import 'models/auth_user.dart';
import 'models/tenant_workspace.dart';
import 'repositories/repositories.dart';
import 'screens/home_screen.dart';
import 'screens/login_screen.dart';
import 'screens/workspace_selection_screen.dart';
import 'session.dart';
import 'theme/app_colors.dart';
import 'theme/app_theme.dart';
import 'theme/theme_controller.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  currentUser.addListener(() => syncApiClientContext(apiClient));
  selectedTenant.addListener(() => syncApiClientContext(apiClient));
  await Future.wait([
    initSession(client: apiClient),
    themeController.init(),
  ]);
  runApp(const LaundryFlowApp());
}

class LaundryFlowApp extends StatelessWidget {
  const LaundryFlowApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: themeController,
      builder: (context, _) {
        return MaterialApp(
          title: 'LaundryFlow',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light(),
          darkTheme: AppTheme.dark(),
          themeMode: themeController.themeMode,
          home: const _AuthFlowGate(),
        );
      },
    );
  }
}

class _AuthFlowGate extends StatefulWidget {
  const _AuthFlowGate();

  @override
  State<_AuthFlowGate> createState() => _AuthFlowGateState();
}

class _AuthFlowGateState extends State<_AuthFlowGate> {
  bool _verifying = false;
  String? _verifyError;

  @override
  void initState() {
    super.initState();
    sessionNeedsVerification.addListener(_onVerificationFlagChanged);
    _maybeVerifyStartupSession();
  }

  @override
  void dispose() {
    sessionNeedsVerification.removeListener(_onVerificationFlagChanged);
    super.dispose();
  }

  void _onVerificationFlagChanged() {
    if (sessionNeedsVerification.value && !_verifying) {
      _maybeVerifyStartupSession();
    }
  }

  Future<void> _maybeVerifyStartupSession() async {
    if (!sessionNeedsVerification.value || _verifying) return;
    setState(() {
      _verifying = true;
      _verifyError = null;
    });
    final err = await verifyStartupSession(authRepository, client: apiClient);
    if (!mounted) return;
    setState(() {
      _verifying = false;
      _verifyError = err;
    });
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<TenantWorkspace?>(
      valueListenable: selectedTenant,
      builder: (context, tenant, _) {
        if (tenant == null) {
          return const WorkspaceSelectionScreen();
        }
        return ValueListenableBuilder<AuthUser?>(
          valueListenable: currentUser,
          builder: (context, user, _) {
            if (user == null) {
              return LoginScreen(
                key: ValueKey(tenant.db),
                workspace: tenant,
              );
            }
            if (_verifying || sessionNeedsVerification.value) {
              return _SessionRestoreScreen(
                workspace: tenant,
                error: _verifyError,
                verifying: _verifying,
                onRetry: _maybeVerifyStartupSession,
                onReLogin: () => clearAuthSession(client: apiClient),
                onSwitchWorkspace: () => switchWorkspace(
                  authRepo: authRepository,
                  client: apiClient,
                ),
              );
            }
            return const HomeScreen();
          },
        );
      },
    );
  }
}

class _SessionRestoreScreen extends StatelessWidget {
  const _SessionRestoreScreen({
    required this.workspace,
    required this.error,
    required this.verifying,
    required this.onRetry,
    required this.onReLogin,
    required this.onSwitchWorkspace,
  });

  final TenantWorkspace workspace;
  final String? error;
  final bool verifying;
  final VoidCallback onRetry;
  final VoidCallback onReLogin;
  final VoidCallback onSwitchWorkspace;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 380),
              child: Container(
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.darkSurface : Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(
                    color: isDark ? AppColors.darkBorder : AppColors.lightBorder,
                  ),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.local_laundry_service_rounded,
                      size: 40,
                      color: AppColors.primaryBright,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      workspace.displayName,
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                          ),
                    ),
                    const SizedBox(height: 8),
                    if (error != null && !verifying) ...[
                      Text(
                        error!,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: AppColors.dangerText,
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        onPressed: onRetry,
                        icon: const Icon(Icons.refresh_rounded, size: 18),
                        label: const Text('Coba Lagi'),
                      ),
                      const SizedBox(height: 8),
                      TextButton(
                        onPressed: onReLogin,
                        child: const Text('Masuk Ulang ke Workspace Ini'),
                      ),
                      TextButton(
                        onPressed: onSwitchWorkspace,
                        child: const Text('Ganti Workspace'),
                      ),
                    ] else ...[
                      const SizedBox(height: 8),
                      const CircularProgressIndicator(strokeWidth: 2.6),
                      const SizedBox(height: 12),
                      const Text(
                        'Memverifikasi sesi kasir...',
                        style: TextStyle(fontSize: 13),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
