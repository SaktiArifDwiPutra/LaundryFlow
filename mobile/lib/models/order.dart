import '../utils/json_parse.dart';
import 'order_option.dart';
import 'order_status.dart';

class OrderCustomer {
  const OrderCustomer({
    required this.id,
    required this.name,
    required this.phone,
  });

  final int id;
  final String name;
  final String phone;

  factory OrderCustomer.fromJson(Map<String, dynamic> json) {
    return OrderCustomer(
      id: jsonInt(json['id']),
      name: jsonString(json['name'], 'Pelanggan'),
      phone: jsonString(json['phone']),
    );
  }
}

class OrderLine {
  const OrderLine({
    required this.serviceId,
    required this.serviceName,
    required this.qty,
    required this.unit,
    required this.unitPrice,
    required this.subtotal,
    this.itemDetails = '',
  });

  final int serviceId;
  final String serviceName;
  final double qty;
  final String unit;
  final int unitPrice;
  final int subtotal;
  final String itemDetails;

  factory OrderLine.fromJson(Map<String, dynamic> json) {
    return OrderLine(
      serviceId: jsonInt(
          json['product_id'] ?? json['service_id'] ?? json['product_template_id']),
      serviceName: jsonString(
          json['product_name'] ?? json['service_name'] ?? json['name'], 'Layanan'),
      qty: jsonDouble(json['quantity'] ?? json['qty'] ?? json['weight'], 1.0),
      unit: jsonString(json['uom'] ?? json['unit']),
      unitPrice: jsonInt(json['price_unit'] ?? json['unit_price']),
      subtotal: jsonInt(json['subtotal']),
      itemDetails: jsonString(json['item_details']),
    );
  }
}

class DeliveryInfo {
  const DeliveryInfo({
    required this.address,
    required this.fee,
    this.courierName,
  });

  final String address;
  final int fee;
  final String? courierName;

  factory DeliveryInfo.fromJson(Map<String, dynamic> json) {
    final courier = json['courier'];
    return DeliveryInfo(
      address: jsonString(json['address'] ?? json['delivery_address']),
      fee: jsonInt(json['fee'] ?? json['delivery_fee']),
      courierName: courier is Map<String, dynamic>
          ? jsonStringOrNull(courier['name'])
          : null,
    );
  }
}

class Order {
  const Order({
    required this.id,
    required this.number,
    required this.status,
    required this.nextStatus,
    required this.stages,
    required this.priority,
    required this.dueAt,
    required this.isOverdue,
    required this.fulfillment,
    required this.delivery,
    required this.customer,
    required this.lines,
    required this.expressFee,
    required this.total,
    required this.currency,
    required this.notes,
    required this.createdAt,
    required this.updatedAt,
    this.paymentStatus = 'unpaid',
    this.paymentMethod = '',
    this.amountPaid = 0,
    this.amountDue = 0,
  });

  final int id;
  final String number;
  final OrderStatus status;
  final OrderStatus? nextStatus;
  final List<OrderStatus> stages;
  final OrderPriority priority;
  final DateTime? dueAt;
  final bool isOverdue;
  final Fulfillment fulfillment;
  final DeliveryInfo? delivery;
  final OrderCustomer customer;
  final List<OrderLine> lines;
  final int expressFee;
  final int total;
  final String currency;
  final String notes;
  final DateTime createdAt;
  final DateTime updatedAt;
  final String paymentStatus;
  final String paymentMethod;
  final int amountPaid;
  final int amountDue;

  bool get isPaid => paymentStatus == 'paid';
  bool get isPartial => paymentStatus == 'partial';
  bool get isUnpaid => paymentStatus == 'unpaid' || paymentStatus.isEmpty;
  bool get isExpress => priority == OrderPriority.express;

  String get paymentLabel => switch (paymentStatus) {
        'paid' => 'Lunas',
        'partial' => 'Sebagian',
        _ => 'Belum Lunas',
      };

  Order copyWith({
    int? id,
    String? number,
    OrderStatus? status,
    OrderStatus? nextStatus,
    List<OrderStatus>? stages,
    OrderPriority? priority,
    DateTime? dueAt,
    bool? isOverdue,
    Fulfillment? fulfillment,
    DeliveryInfo? delivery,
    OrderCustomer? customer,
    List<OrderLine>? lines,
    int? expressFee,
    int? total,
    String? currency,
    String? notes,
    DateTime? createdAt,
    DateTime? updatedAt,
    String? paymentStatus,
    String? paymentMethod,
    int? amountPaid,
    int? amountDue,
  }) {
    return Order(
      id: id ?? this.id,
      number: number ?? this.number,
      status: status ?? this.status,
      nextStatus: nextStatus ?? this.nextStatus,
      stages: stages ?? this.stages,
      priority: priority ?? this.priority,
      dueAt: dueAt ?? this.dueAt,
      isOverdue: isOverdue ?? this.isOverdue,
      fulfillment: fulfillment ?? this.fulfillment,
      delivery: delivery ?? this.delivery,
      customer: customer ?? this.customer,
      lines: lines ?? this.lines,
      expressFee: expressFee ?? this.expressFee,
      total: total ?? this.total,
      currency: currency ?? this.currency,
      notes: notes ?? this.notes,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      paymentStatus: paymentStatus ?? this.paymentStatus,
      paymentMethod: paymentMethod ?? this.paymentMethod,
      amountPaid: amountPaid ?? this.amountPaid,
      amountDue: amountDue ?? this.amountDue,
    );
  }

  factory Order.fromJson(Map<String, dynamic> json) {
    final status =
        OrderStatus.fromCode(jsonStringOrNull(json['state'] ?? json['status']));
    final nextCode =
        jsonStringOrNull(json['next_status'] ?? json['next_state']);

    final customerRaw = json['customer'];
    final customer = customerRaw is Map<String, dynamic>
        ? OrderCustomer.fromJson(customerRaw)
        : OrderCustomer(
            id: jsonInt(json['partner_id']),
            name: jsonString(json['partner_name'], 'Pelanggan'),
            phone: jsonString(json['partner_phone'] ?? json['phone']),
          );

    final rawStages = json['stages'] as List<dynamic>?;
    final List<OrderStatus> stages;
    if (rawStages != null && rawStages.isNotEmpty) {
      stages = [
        for (final s in rawStages) OrderStatus.fromCode(jsonStringOrNull(s))
      ];
    } else {
      stages = const [
        OrderStatus.received,
        OrderStatus.washing,
        OrderStatus.drying,
        OrderStatus.ironing,
        OrderStatus.ready,
        OrderStatus.completed,
      ];
    }

    final dateStr = jsonStringOrNull(json['order_date'] ?? json['created_at']);
    final createdAt = dateStr != null
        ? DateTime.tryParse(dateStr)?.toLocal() ?? DateTime.now()
        : DateTime.now();

    final updateStr = jsonStringOrNull(json['updated_at']);
    final updatedAt = updateStr != null
        ? DateTime.tryParse(updateStr)?.toLocal() ?? createdAt
        : createdAt;

    final dueStr = jsonStringOrNull(json['due_at']);
    final dueAt = dueStr != null ? DateTime.tryParse(dueStr)?.toLocal() : null;

    final isOverdue = json['is_overdue'] is bool
        ? json['is_overdue'] as bool
        : (dueAt != null &&
            DateTime.now().isAfter(dueAt) &&
            status != OrderStatus.completed);

    final orderId = jsonInt(json['id']);
    final deliveryMap = json['delivery'];
    final deliveryAddr = jsonString(json['delivery_address'] ?? json['address']);
    final deliveryFee = jsonInt(json['delivery_fee'] ?? json['fee']);

    return Order(
      id: orderId,
      number: jsonString(json['name'] ?? json['number'], 'LF-$orderId'),
      status: status,
      nextStatus: json.containsKey('next_status')
          ? (nextCode == null ? null : OrderStatus.fromCode(nextCode))
          : status.next,
      stages: stages,
      priority: OrderPriority.fromCode(
          jsonStringOrNull(json['service_speed'] ?? json['priority'])),
      dueAt: dueAt,
      isOverdue: isOverdue,
      fulfillment: Fulfillment.fromCode(
          jsonStringOrNull(json['delivery_type'] ?? json['fulfillment'])),
      delivery: deliveryMap is Map<String, dynamic>
          ? DeliveryInfo.fromJson(deliveryMap)
          : ((json['delivery_type'] == 'delivery' ||
                  deliveryFee > 0 ||
                  deliveryAddr.trim().isNotEmpty)
              ? DeliveryInfo(
                  address: deliveryAddr,
                  fee: deliveryFee,
                )
              : null),
      customer: customer,
      lines: (json['lines'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(OrderLine.fromJson)
          .toList(),
      expressFee: jsonInt(json['service_speed_fee'] ?? json['express_fee']),
      total: jsonInt(json['total_amount'] ?? json['total']),
      currency: jsonString(json['currency'], 'IDR'),
      notes: jsonString(json['notes']),
      createdAt: createdAt,
      updatedAt: updatedAt,
      paymentStatus: jsonString(json['payment_status'], 'unpaid'),
      paymentMethod: jsonString(json['payment_method']),
      amountPaid: jsonInt(json['amount_paid']),
      amountDue: jsonInt(
          json['amount_due'] ?? json['total_amount'] ?? json['total']),
    );
  }
}