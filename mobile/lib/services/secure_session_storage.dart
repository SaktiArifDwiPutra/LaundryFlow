import 'package:flutter_secure_storage/flutter_secure_storage.dart';

abstract class SecureSessionStorage {
  Future<String?> readSessionId();
  Future<void> writeSessionId(String sessionId);
  Future<void> deleteSessionId();
}

class FlutterSecureSessionStorage implements SecureSessionStorage {
  const FlutterSecureSessionStorage({
    FlutterSecureStorage? storage,
  }) : _storage = storage ?? const FlutterSecureStorage();

  static const String _sessionKey = 'laundryflow_secure_session_id';
  final FlutterSecureStorage _storage;

  @override
  Future<String?> readSessionId() => _storage.read(key: _sessionKey);

  @override
  Future<void> writeSessionId(String sessionId) =>
      _storage.write(key: _sessionKey, value: sessionId);

  @override
  Future<void> deleteSessionId() => _storage.delete(key: _sessionKey);
}

