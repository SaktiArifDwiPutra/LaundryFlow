import '../utils/json_parse.dart';

class Invoice {
  const Invoice({
    required this.id,
    required this.number,
    required this.state,
    required this.paymentState,
    required this.total,
    this.orderId = 0,
    this.orderNumber = '',
    this.amountPaid = 0,
    this.amountDue = 0,
    this.changeAmount = 0,
    this.paymentMethod = '',
    this.paymentDate,
    this.paymentReference,
    this.currency = 'IDR',
  });

  final int id;
  final String number;
  final String state;
  final String paymentState;
  final int total;
  final int orderId;
  final String orderNumber;
  final int amountPaid;
  final int amountDue;
  final int changeAmount;
  final String paymentMethod;
  final String? paymentDate;
  final String? paymentReference;
  final String currency;

  bool get isPaid => paymentState == 'paid';
  bool get isPartial => paymentState == 'partial';
  bool get isUnpaid =>
      paymentState == 'unpaid' ||
      paymentState == 'not_paid' ||
      paymentState.isEmpty;

  String get stateLabel => switch (state) {
        'draft' => 'Draf',
        'posted' => 'Terbit',
        'cancel' => 'Dibatalkan',
        _ => state.isEmpty ? '-' : state,
      };

  String get paymentLabel => switch (paymentState) {
        'paid' => 'Lunas',
        'unpaid' || 'not_paid' => 'Belum dibayar',
        'partial' => 'Dibayar sebagian',
        'in_payment' => 'Sedang diproses',
        'reversed' => 'Dibatalkan',
        _ => paymentState.isEmpty ? 'Belum dibayar' : paymentState,
      };

  String get methodLabel => switch (paymentMethod.toLowerCase()) {
        'cash' => 'Tunai',
        'qris' => 'QRIS',
        'transfer' => 'Transfer',
        _ => paymentMethod.isEmpty ? '-' : paymentMethod,
      };

  factory Invoice.fromJson(Map<String, dynamic> json) {
    final status = jsonStringOrNull(json['payment_status'] ?? json['payment_state']);
    return Invoice(
      id: jsonInt(json['order_id'] ?? json['id']),
      number: jsonString(json['invoice_number'] ?? json['number']),
      orderId: jsonInt(json['order_id'] ?? json['id']),
      orderNumber: jsonString(json['order_number']),
      state: jsonString(json['state'], 'posted'),
      paymentState: status ?? 'unpaid',
      total: jsonInt(json['total_amount'] ?? json['total']),
      amountPaid: jsonInt(json['amount_paid']),
      amountDue: jsonInt(json['amount_due']),
      changeAmount: jsonInt(json['change_amount']),
      paymentMethod: jsonString(json['payment_method']),
      paymentDate: jsonStringOrNull(json['payment_date']),
      paymentReference: jsonStringOrNull(json['payment_reference']),
      currency: jsonString(json['currency'], 'IDR'),
    );
  }
}
