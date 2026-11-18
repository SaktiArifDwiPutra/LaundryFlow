import '../utils/json_parse.dart';

class Customer {
  const Customer({
    required this.id,
    required this.name,
    required this.phone,
    this.email = '',
    this.street = '',
    this.city = '',
    this.rawAddress,
  });

  final int id;
  final String name;
  final String phone;
  final String email;
  final String street;
  final String city;
  final String? rawAddress;

  String get address {
    if (rawAddress != null && rawAddress!.isNotEmpty) {
      return rawAddress!;
    }
    return [street, city].where((s) => s.isNotEmpty).join(', ');
  }

  factory Customer.fromJson(Map<String, dynamic> json) {
    final addr = jsonString(json['address']);
    return Customer(
      id: jsonInt(json['id']),
      name: jsonString(json['name']),
      phone: jsonString(json['phone']),
      email: jsonString(json['email']),
      street: jsonString(json['street']),
      city: jsonString(json['city']),
      rawAddress: addr.isNotEmpty ? addr : null,
    );
  }
}