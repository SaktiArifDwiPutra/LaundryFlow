import '../utils/json_parse.dart';

class TenantWorkspace {
  const TenantWorkspace({
    required this.db,
    String? tenant,
    String? label,
  })  : tenant = tenant ?? db,
        label = label ?? db;

  final String db;
  final String tenant;
  final String label;

  String get displayName => label.trim().isNotEmpty ? label.trim() : db;

  factory TenantWorkspace.fromJson(Map<String, dynamic> json) {
    final rawDb = jsonString(json['db']);
    final rawTenant = jsonString(json['tenant']);
    final resolvedDb = rawDb.isNotEmpty ? rawDb : rawTenant;
    final rawLabel = jsonString(json['label']);
    return TenantWorkspace(
      db: resolvedDb,
      tenant: rawTenant.isNotEmpty ? rawTenant : resolvedDb,
      label: rawLabel.isNotEmpty ? rawLabel : resolvedDb,
    );
  }

  Map<String, dynamic> toJson() => {
        'db': db,
        'tenant': tenant,
        'label': label,
      };

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is TenantWorkspace &&
          runtimeType == other.runtimeType &&
          db == other.db;

  @override
  int get hashCode => db.hashCode;
}

class TenantDiscoveryResult {
  const TenantDiscoveryResult({
    required this.tenants,
    required this.listDbEnabled,
    this.currentDb,
  });

  final List<TenantWorkspace> tenants;
  final bool listDbEnabled;
  final String? currentDb;
}

