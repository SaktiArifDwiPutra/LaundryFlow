import '../utils/json_parse.dart';

class AuthUser {
  const AuthUser({
    required this.uid,
    required this.name,
    required this.username,
    required this.sessionId,
    this.tenantDb = '',
    this.storeLabel = '',
    this.companyName = '',
    this.isInternal,
    this.isPortal,
  });

  final int uid;
  final String name;
  final String username;
  final String sessionId;
  final String tenantDb;
  final String storeLabel;
  final String companyName;
  final bool? isInternal;
  final bool? isPortal;

  AuthUser copyWith({
    int? uid,
    String? name,
    String? username,
    String? sessionId,
    String? tenantDb,
    String? storeLabel,
    String? companyName,
    bool? isInternal,
    bool? isPortal,
  }) {
    return AuthUser(
      uid: uid ?? this.uid,
      name: name ?? this.name,
      username: username ?? this.username,
      sessionId: sessionId ?? this.sessionId,
      tenantDb: tenantDb ?? this.tenantDb,
      storeLabel: storeLabel ?? this.storeLabel,
      companyName: companyName ?? this.companyName,
      isInternal: isInternal ?? this.isInternal,
      isPortal: isPortal ?? this.isPortal,
    );
  }

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    final db = jsonString(json['db']);
    final tenant = jsonString(json['tenant']);
    return AuthUser(
      uid: jsonInt(json['uid']),
      name: jsonString(json['name']),
      username: jsonString(json['username']),
      sessionId: jsonString(json['session_id']),
      tenantDb: db.isNotEmpty ? db : tenant,
      storeLabel: jsonString(json['store_label']),
      companyName: jsonString(json['company_name']),
      isInternal:
          json['is_internal'] is bool ? json['is_internal'] as bool : null,
      isPortal: json['is_portal'] is bool ? json['is_portal'] as bool : null,
    );
  }

  /// Non-sensitive profile metadata safe for SharedPreferences (never includes session_id).
  Map<String, dynamic> toPublicProfileJson() => {
        'uid': uid,
        'name': name,
        'username': username,
        if (tenantDb.isNotEmpty) 'db': tenantDb,
        if (storeLabel.isNotEmpty) 'store_label': storeLabel,
        if (companyName.isNotEmpty) 'company_name': companyName,
        if (isInternal != null) 'is_internal': isInternal,
        if (isPortal != null) 'is_portal': isPortal,
      };

  Map<String, dynamic> toJson() => {
        ...toPublicProfileJson(),
        'session_id': sessionId,
      };
}
