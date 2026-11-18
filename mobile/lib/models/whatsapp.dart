import '../utils/json_parse.dart';

class WhatsAppHistoryItem {
  const WhatsAppHistoryItem({
    required this.id,
    required this.name,
    required this.phone,
    required this.isDelivered,
    required this.isQueued,
    this.sentDate,
    this.createDate,
    this.errorMsg,
    this.messagePreview,
  });

  final int id;
  final String name;
  final String phone;
  final bool isDelivered;
  final bool isQueued;
  final String? sentDate;
  final String? createDate;
  final String? errorMsg;
  final String? messagePreview;

  factory WhatsAppHistoryItem.fromJson(Map<String, dynamic> json) {
    return WhatsAppHistoryItem(
      id: jsonInt(json['id']),
      name: jsonString(json['name']),
      phone: jsonString(json['phone']),
      isDelivered: jsonBool(json['is_delivered']),
      isQueued: jsonBool(json['is_queued']),
      sentDate: jsonStringOrNull(json['sent_date']),
      createDate: jsonStringOrNull(json['create_date']),
      errorMsg: jsonStringOrNull(json['error_msg']),
      messagePreview: jsonStringOrNull(json['message_preview']),
    );
  }
}

class WhatsAppStatus {
  const WhatsAppStatus({
    required this.orderId,
    required this.orderNumber,
    required this.status,
    required this.phone,
    required this.isSent,
    this.lastSent,
    this.outboxCount = 0,
    this.history = const [],
  });

  final int orderId;
  final String orderNumber;
  final String status;
  final String phone;
  final bool isSent;
  final String? lastSent;
  final int outboxCount;
  final List<WhatsAppHistoryItem> history;

  factory WhatsAppStatus.fromJson(Map<String, dynamic> json) {
    final historyList = (json['history'] as List<dynamic>? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(WhatsAppHistoryItem.fromJson)
        .toList();

    return WhatsAppStatus(
      orderId: jsonInt(json['order_id']),
      orderNumber: jsonString(json['order_number']),
      status: jsonString(json['whatsapp_status'], 'none'),
      phone: jsonString(json['whatsapp_phone']),
      isSent: jsonBool(json['whatsapp_sent']),
      lastSent: jsonStringOrNull(json['whatsapp_last_sent']),
      outboxCount: jsonInt(json['outbox_count']),
      history: historyList,
    );
  }
}

class WhatsAppPreview {
  const WhatsAppPreview({
    required this.orderId,
    required this.orderNumber,
    required this.customerName,
    required this.template,
    required this.recipientPhone,
    required this.message,
    this.characterCount = 0,
  });

  final int orderId;
  final String orderNumber;
  final String customerName;
  final String template;
  final String recipientPhone;
  final String message;
  final int characterCount;

  factory WhatsAppPreview.fromJson(Map<String, dynamic> json) {
    return WhatsAppPreview(
      orderId: jsonInt(json['order_id']),
      orderNumber: jsonString(json['order_number']),
      customerName: jsonString(json['customer_name']),
      template: jsonString(json['template']),
      recipientPhone: jsonString(json['recipient_phone']),
      message: jsonString(json['message']),
      characterCount: jsonInt(json['character_count']),
    );
  }
}

