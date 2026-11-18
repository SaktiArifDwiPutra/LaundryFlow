import '../utils/json_parse.dart';

/// Pilihan kecepatan pengerjaan: `regular` atau `same_day`
/// (GET /api/laundry/service-speeds).
class ServiceSpeed {
  const ServiceSpeed({
    required this.code,
    required this.name,
    required this.available,
    required this.fee,
    this.description = '',
  });

  final String code;
  final String name;
  final bool available;

  /// Biaya tambahan. 0 berarti belum ada tarif yang dikonfirmasi di Odoo.
  final int fee;
  final String description;

  bool get isSameDay => code == 'same_day';

  factory ServiceSpeed.fromJson(Map<String, dynamic> json) {
    final code = jsonString(json['code'], 'regular');
    return ServiceSpeed(
      code: code,
      name: jsonString(json['name'], code),
      available: jsonBool(json['available'], true),
      fee: jsonInt(json['fee']),
      description: jsonString(json['description']),
    );
  }
}