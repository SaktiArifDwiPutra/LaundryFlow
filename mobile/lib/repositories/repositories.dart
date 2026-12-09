import 'dart:async';

import '../api/api_client.dart';
import '../config.dart';
import '../session.dart';
import 'auth_repository.dart';
import 'customer_repository.dart';
import 'invoice_repository.dart';
import 'odoo_auth_repository.dart';
import 'odoo_customer_repository.dart';
import 'odoo_invoice_repository.dart';
import 'odoo_order_repository.dart';
import 'odoo_service_repository.dart';
import 'odoo_whatsapp_repository.dart';
import 'order_repository.dart';
import 'service_repository.dart';
import 'whatsapp_repository.dart';

final ApiClient apiClient = ApiClient(
  baseUrl: baseUrl,
  onUnauthorized: _handleUnauthorized,
);

void _handleUnauthorized() {
  unawaited(clearAuthSession(client: apiClient));
}

final AuthRepository authRepository = OdooAuthRepository(apiClient);
final CustomerRepository customerRepository =
    OdooCustomerRepository(apiClient);

final OdooInvoiceRepository _odooInvoiceRepo = OdooInvoiceRepository(apiClient);
final OrderRepository orderRepository = OdooOrderRepository(
  apiClient,
  invoiceRepository: _odooInvoiceRepo,
);
final ServiceRepository serviceRepository = OdooServiceRepository(apiClient);
final InvoiceRepository invoiceRepository = _odooInvoiceRepo;
final WhatsAppRepository whatsappRepository =
    OdooWhatsAppRepository(apiClient);
