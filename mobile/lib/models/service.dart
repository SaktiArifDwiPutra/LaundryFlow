import '../utils/json_parse.dart';

/// Cara menghitung harga satu layanan (dari `pricing_type` backend).
enum PricingType {
  weight('weight'), // per kg: field `weight`
  unit('unit'), // per pcs / set: field `quantity`
  area('area'); // karpet: `length` x `width` (m²)

  const PricingType(this.code);

  final String code;

  /// Kalau backend tidak mengirim pricing_type, tebak dari satuannya.
  static PricingType resolve(String? code, String uom) {
    for (final t in PricingType.values) {
      if (t.code == code) return t;
    }
    final u = uom.trim().toLowerCase();
    if (u == 'kg') return PricingType.weight;
    if (u == 'm²' || u == 'm2') return PricingType.area;
    return PricingType.unit;
  }
}

class Service {
  const Service({
    required this.id,
    required this.name,
    required this.unit,
    required this.unitPrice,
    this.pricingType = PricingType.unit,
    this.sku = '',
    this.category = '',
    this.currency = 'IDR',
    this.needsWash = true,
    this.needsDry = true,
    this.needsIron = true,
  });

  final int id;
  final String name;
  final String unit;
  final int unitPrice;
  final PricingType pricingType;
  final String sku;
  final String category;
  final String currency;

  /// Hanya dipakai "server palsu" untuk menyusun jalur status di mode mock.
  /// Backend sungguhan menentukan jalurnya sendiri.
  final bool needsWash;
  final bool needsDry;
  final bool needsIron;

  /// Bentuk item `data` pada GET /api/laundry/products.
  factory Service.fromJson(Map<String, dynamic> json) {
    final unit = jsonString(json['uom'] ?? json['unit'] ?? json['uom_name']);
    return Service(
      id: jsonInt(json['id']),
      name: jsonString(json['name'], 'Layanan'),
      unit: unit,
      unitPrice: jsonInt(json['unit_price'] ?? json['list_price'] ?? json['price']),
      pricingType:
          PricingType.resolve(jsonStringOrNull(json['pricing_type']), unit),
      sku: jsonString(json['sku']),
      category: jsonString(json['category']),
      currency: jsonString(json['currency'], 'IDR'),
      needsWash: jsonBool(json['needs_wash'], true),
      needsDry: jsonBool(json['needs_dry'], true),
      needsIron: jsonBool(json['needs_iron'], true),
    );
  }
}