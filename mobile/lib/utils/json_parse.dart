/// Type-safe JSON parsing helpers for Odoo REST responses.
///
/// Odoo commonly serializes unset/empty Char, Text, Selection, Date, and
/// Many2one fields as boolean `false` instead of `null`. These helpers treat
/// non-matching types (such as `false`) safely as null or fallback values.
String? jsonStringOrNull(dynamic value) {
  if (value is String) return value;
  return null;
}

String jsonString(dynamic value, [String fallback = '']) {
  if (value is String) return value;
  return fallback;
}

int jsonInt(dynamic value, [int fallback = 0]) {
  if (value is int) return value;
  if (value is num) return value.round();
  if (value is String) return int.tryParse(value) ?? fallback;
  return fallback;
}

double jsonDouble(dynamic value, [double fallback = 0.0]) {
  if (value is double) return value;
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value) ?? fallback;
  return fallback;
}

bool jsonBool(dynamic value, [bool fallback = false]) {
  if (value is bool) return value;
  return fallback;
}

