import 'package:material_ui/material_ui.dart';

import '../config.dart';
import '../models/tenant_workspace.dart';
import '../repositories/auth_repository.dart';
import '../repositories/repositories.dart';
import '../session.dart';
import '../theme/app_colors.dart';

class WorkspaceSelectionScreen extends StatefulWidget {
  const WorkspaceSelectionScreen({
    super.key,
    this.authRepo,
    this.initialSelectedDb,
    this.onWorkspaceSelected,
  });

  final AuthRepository? authRepo;
  final String? initialSelectedDb;
  final Future<void> Function(TenantWorkspace workspace)? onWorkspaceSelected;

  @override
  State<WorkspaceSelectionScreen> createState() =>
      _WorkspaceSelectionScreenState();
}

class _WorkspaceSelectionScreenState extends State<WorkspaceSelectionScreen> {
  final _manualDbController = TextEditingController();
  bool _loading = true;
  bool _continuing = false;
  bool _listDbEnabled = true;
  bool _manualMode = false;
  String? _error;
  List<TenantWorkspace> _tenants = const [];
  TenantWorkspace? _selected;
  int _loadSeq = 0;

  AuthRepository get _repo => widget.authRepo ?? authRepository;

  @override
  void initState() {
    super.initState();
    _loadTenants();
  }

  @override
  void dispose() {
    _manualDbController.dispose();
    super.dispose();
  }

  Future<void> _loadTenants() async {
    final seq = ++_loadSeq;
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final result = await _repo.fetchTenants();
      if (!mounted || seq != _loadSeq) return;

      final preferredDb =
          (widget.initialSelectedDb ?? lastSelectedTenantDb ?? '').trim();

      TenantWorkspace? initialSelection;
      if (preferredDb.isNotEmpty) {
        for (final t in result.tenants) {
          if (t.db == preferredDb) {
            initialSelection = t;
            break;
          }
        }
      }
      if (initialSelection == null && result.tenants.length == 1) {
        initialSelection = result.tenants.first;
      }

      setState(() {
        _tenants = result.tenants;
        _listDbEnabled = result.listDbEnabled;
        _selected = initialSelection;
        _manualMode = result.tenants.isEmpty && !result.listDbEnabled;
        if (_manualMode && preferredDb.isNotEmpty) {
          _manualDbController.text = preferredDb;
        }
        _loading = false;
      });
    } on AuthException catch (e) {
      if (!mounted || seq != _loadSeq) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted || seq != _loadSeq) return;
      setState(() {
        _error = 'Gagal memuat daftar workspace dari server.';
        _loading = false;
      });
    }
  }

  Future<void> _continue() async {
    if (_continuing) return;

    TenantWorkspace? chosen = _selected;
    if (_manualMode) {
      final typedDb = _manualDbController.text.trim();
      if (typedDb.isEmpty) {
        setState(() {
          _error = 'Masukkan nama database workspace terlebih dahulu.';
        });
        return;
      }
      chosen = TenantWorkspace(db: typedDb, tenant: typedDb, label: typedDb);
    }

    if (chosen == null) {
      setState(() {
        _error = 'Silakan pilih salah satu workspace untuk melanjutkan.';
      });
      return;
    }

    setState(() {
      _continuing = true;
      _error = null;
    });

    try {
      if (widget.onWorkspaceSelected != null) {
        await widget.onWorkspaceSelected!(chosen);
      } else {
        await selectWorkspace(chosen, authRepo: _repo, client: apiClient);
      }
    } finally {
      if (mounted) {
        setState(() => _continuing = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      body: Stack(
        children: [
          Container(
            height: 270,
            decoration: BoxDecoration(
              gradient: AppColors.heroGradient(isDark: isDark),
              borderRadius: const BorderRadius.vertical(
                bottom: Radius.circular(36),
              ),
            ),
          ),
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding:
                    const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 440),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Center(
                        child: Container(
                          width: 68,
                          height: 68,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: Colors.white.withValues(alpha: 0.3),
                              width: 1.5,
                            ),
                          ),
                          child: const Icon(
                            Icons.storefront_rounded,
                            size: 36,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      const Text(
                        'Pilih Workspace Toko',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 24,
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                          letterSpacing: -0.4,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Pilih database / outlet Odoo sebelum masuk ke sesi kasir',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                          color: Color(0xFFDBEAFE),
                        ),
                      ),
                      const SizedBox(height: 22),

                      Container(
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: isDark ? AppColors.darkSurface : Colors.white,
                          borderRadius: BorderRadius.circular(22),
                          border: Border.all(
                            color: isDark
                                ? AppColors.darkBorder
                                : AppColors.lightBorder,
                            width: 1.2,
                          ),
                          boxShadow: [
                            BoxShadow(
                              color:
                                  (isDark ? Colors.black : AppColors.primary)
                                      .withValues(alpha: isDark ? 0.5 : 0.12),
                              blurRadius: 24,
                              offset: const Offset(0, 10),
                            ),
                          ],
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 32,
                                  height: 32,
                                  decoration: BoxDecoration(
                                    color: AppColors.primaryBright
                                        .withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(9),
                                  ),
                                  child: const Icon(
                                    Icons.dns_rounded,
                                    size: 18,
                                    color: AppColors.primaryBright,
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    'Daftar Workspace Tersedia',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: textTheme.titleMedium?.copyWith(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 15.5,
                                    ),
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'Muat ulang workspace',
                                  onPressed: _loadTenants,
                                  icon: const Icon(Icons.refresh_rounded),
                                ),
                              ],
                            ),
                            const SizedBox(height: 14),

                            if (_loading)
                              const Padding(
                                padding: EdgeInsets.symmetric(vertical: 28),
                                child: Column(
                                  children: [
                                    CircularProgressIndicator(strokeWidth: 2.6),
                                    SizedBox(height: 12),
                                    Text(
                                      'Memuat workspace dari server...',
                                      style: TextStyle(fontSize: 13),
                                    ),
                                  ],
                                ),
                              )
                            else if (_error != null && _tenants.isEmpty && !_manualMode)
                              _ErrorBanner(
                                message: _error!,
                                onRetry: _loadTenants,
                              )
                            else ...[
                              if (_error != null) ...[
                                _ErrorBanner(
                                  message: _error!,
                                  onRetry: null,
                                ),
                                const SizedBox(height: 12),
                              ],

                              if (_tenants.isEmpty && !_manualMode) ...[
                                Container(
                                  padding: const EdgeInsets.all(16),
                                  decoration: BoxDecoration(
                                    color: isDark
                                        ? AppColors.darkSurfaceElevated
                                        : AppColors.lightSurfaceElevated,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: Column(
                                    children: [
                                      const Icon(
                                        Icons.inbox_outlined,
                                        size: 32,
                                        color: AppColors.neutral,
                                      ),
                                      const SizedBox(height: 8),
                                      Text(
                                        'Belum ada workspace ditemukan',
                                        textAlign: TextAlign.center,
                                        style: textTheme.titleSmall?.copyWith(
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        _listDbEnabled
                                            ? 'Pastikan database toko sudah tersedia pada server Odoo.'
                                            : 'Server menonaktifkan daftar database otomatis. Anda dapat memasukkan nama database secara manual.',
                                        textAlign: TextAlign.center,
                                        style: textTheme.bodySmall,
                                      ),
                                      const SizedBox(height: 12),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        alignment: WrapAlignment.center,
                                        children: [
                                          OutlinedButton.icon(
                                            onPressed: _loadTenants,
                                            icon: const Icon(
                                                Icons.refresh_rounded,
                                                size: 16),
                                            label: const Text('Coba Lagi'),
                                          ),
                                          TextButton(
                                            onPressed: () => setState(
                                              () => _manualMode = true,
                                            ),
                                            child: const Text('Input Manual'),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              ] else if (_manualMode) ...[
                                if (!_listDbEnabled) ...[
                                  Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: AppColors.warningLight,
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: const Text(
                                      'Server menonaktifkan daftar database publik (list_db=False). Masukkan nama database workspace secara manual.',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: AppColors.warningText,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                ],
                                TextField(
                                  controller: _manualDbController,
                                  autocorrect: false,
                                  decoration: const InputDecoration(
                                    labelText: 'Nama Database Workspace',
                                    hintText: 'Contoh: nama_database_toko',
                                    prefixIcon: Icon(Icons.storage_rounded),
                                  ),
                                  onSubmitted: (_) => _continue(),
                                ),
                              ] else ...[
                                ..._tenants.map(
                                  (workspace) => Padding(
                                    padding: const EdgeInsets.only(bottom: 10),
                                    child: _WorkspaceCard(
                                      workspace: workspace,
                                      selected: _selected?.db == workspace.db,
                                      isDark: isDark,
                                      onTap: () => setState(() {
                                        _selected = workspace;
                                        _error = null;
                                      }),
                                    ),
                                  ),
                                ),
                              ],

                              if (_tenants.isNotEmpty || _manualMode) ...[
                                const SizedBox(height: 12),
                                Container(
                                  height: 50,
                                  decoration: BoxDecoration(
                                    gradient: AppColors.primaryActionGradient,
                                    borderRadius: BorderRadius.circular(14),
                                    boxShadow: AppColors.glowShadow(
                                      AppColors.primaryBright,
                                      isDark: isDark,
                                    ),
                                  ),
                                  child: FilledButton(
                                    onPressed: (_continuing ||
                                            (!_manualMode && _selected == null))
                                        ? null
                                        : _continue,
                                    style: FilledButton.styleFrom(
                                      backgroundColor: Colors.transparent,
                                      disabledBackgroundColor: Colors.transparent,
                                      shadowColor: Colors.transparent,
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                    ),
                                    child: _continuing
                                        ? const SizedBox(
                                            width: 22,
                                            height: 22,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2.5,
                                              color: Colors.white,
                                            ),
                                          )
                                        : const Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.center,
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              Flexible(
                                                child: Text(
                                                  'Lanjutkan',
                                                  maxLines: 1,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                  style: TextStyle(
                                                    fontSize: 15,
                                                    fontWeight: FontWeight.w800,
                                                  ),
                                                ),
                                              ),
                                              SizedBox(width: 8),
                                              Icon(
                                                Icons.arrow_forward_rounded,
                                                size: 18,
                                              ),
                                            ],
                                          ),
                                  ),
                                ),
                              ],
                            ],
                          ],
                        ),
                      ),

                      const SizedBox(height: 20),
                      Center(
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: isDark
                                ? AppColors.darkSurfaceElevated
                                : AppColors.lightSurfaceElevated,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(
                                Icons.cloud_done_outlined,
                                size: 14,
                                color: AppColors.teal,
                              ),
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  'Odoo 20 • $baseUrl',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                    color: isDark
                                        ? AppColors.darkTextSecondary
                                        : AppColors.lightTextSecondary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _WorkspaceCard extends StatelessWidget {
  const _WorkspaceCard({
    required this.workspace,
    required this.selected,
    required this.isDark,
    required this.onTap,
  });

  final TenantWorkspace workspace;
  final bool selected;
  final bool isDark;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final borderColor = selected
        ? AppColors.primaryBright
        : (isDark ? AppColors.darkBorder : AppColors.lightBorder);
    final bgColor = selected
        ? AppColors.primaryBright.withValues(alpha: isDark ? 0.18 : 0.08)
        : (isDark
            ? AppColors.darkSurfaceElevated
            : AppColors.lightSurfaceElevated);

    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
          decoration: BoxDecoration(
            color: bgColor,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: borderColor,
              width: selected ? 1.8 : 1.1,
            ),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: selected
                      ? AppColors.primaryBright
                      : (isDark
                          ? AppColors.darkSurface
                          : Colors.white),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(
                  Icons.store_rounded,
                  size: 20,
                  color: selected
                      ? Colors.white
                      : AppColors.primaryBright,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      workspace.displayName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                        color: isDark
                            ? AppColors.darkTextPrimary
                            : AppColors.lightTextPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'DB: ${workspace.db}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: isDark
                            ? AppColors.darkTextSecondary
                            : AppColors.lightTextSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(
                selected
                    ? Icons.check_circle_rounded
                    : Icons.radio_button_unchecked_rounded,
                size: 22,
                color: selected
                    ? AppColors.primaryBright
                    : AppColors.neutral,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({
    required this.message,
    required this.onRetry,
  });

  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.dangerLight,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: AppColors.danger.withValues(alpha: 0.35),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(
                Icons.error_outline_rounded,
                color: AppColors.danger,
                size: 20,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  message,
                  style: const TextStyle(
                    color: AppColors.dangerText,
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          if (onRetry != null) ...[
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.tonalIcon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh_rounded, size: 16),
                label: const Text('Coba Lagi'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

