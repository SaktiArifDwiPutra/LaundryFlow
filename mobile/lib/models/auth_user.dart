import '../utils/json_parse.dart';

class AuthUser {
  const AuthUser({
    required this.uid,
    required this.name,
    required this.username,
    required this.sessionId,
  });

  final int uid;
  final String name;
  final String username;
  final String sessionId;

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      uid: jsonInt(json['uid']),
      name: jsonString(json['name']),
      username: jsonString(json['username']),
      sessionId: jsonString(json['session_id']),
    );
  }

  Map<String, dynamic> toJson() => {
        'uid': uid,
        'name': name,
        'username': username,
        'session_id': sessionId,
      };
}