# -*- coding: utf-8 -*-
from datetime import datetime, timedelta
from unittest.mock import patch

from odoo import fields
from odoo.tests.common import TransactionCase


class TestLaundryIncomeReport(TransactionCase):
    """Unit tests for owner income reports (daily/weekly via Email & WhatsApp)."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.partner = cls.env["res.partner"].sudo().create({
            "name": "Pelanggan Laporan Test",
            "phone": "081234567891",
            "customer_rank": 1,
        })
        uom_kg = cls.env["uom.uom"].search([("name", "=", "kg")], limit=1) or cls.env["uom.uom"].browse(16)
        cat = cls.env["product.category"].search([("name", "=", "Layanan Laundry")], limit=1)
        if not cat:
            cat = cls.env["product.category"].create({"name": "Layanan Laundry"})
        cls.service = cls.env["product.template"].create({
            "name": "Cuci Setrika Laporan Test",
            "type": "service",
            "list_price": 10000.0,
            "uom_id": uom_kg.id,
            "categ_id": cat.id,
            "sale_ok": True,
        })

    def setUp(self):
        super().setUp()
        outbox_cls = type(self.env["infinys.wapi.outbox"])
        mail_cls = type(self.env["mail.mail"])

        def _mock_wapi_send(outbox_record):
            outbox_record.write({"is_delivered": True, "error_msg": False})
            return True

        def _mock_mail_send(mail_records, **kwargs):
            mail_records.write({"state": "sent"})
            return True

        self.p1 = patch.object(outbox_cls, "send_message_immediate", autospec=True, side_effect=_mock_wapi_send)
        self.p2 = patch.object(mail_cls, "send", autospec=True, side_effect=_mock_mail_send)
        self.p1.start()
        self.p2.start()
        self.addCleanup(self.p1.stop)
        self.addCleanup(self.p2.stop)

    def _create_order(self, order_dt, amount, payment_status="paid", payment_method="cash", amount_paid=None, state="received"):
        order = self.env["laundry.order"].with_context(skip_whatsapp_notification=True).create({
            "partner_id": self.partner.id,
            "order_date": order_dt,
            "delivery_type": "pickup",
            "weight": 1.0,
            "line_ids": [(0, 0, {
                "product_template_id": self.service.id,
                "weight": 1.0,
                "quantity": 1.0,
                "price_unit": amount,
            })],
        })
        vals = {
            "payment_status": payment_status,
            "payment_method": payment_method,
            "state": state,
        }
        if amount_paid is not None:
            vals["amount_paid"] = amount_paid
        elif payment_status == "paid":
            vals["amount_paid"] = order.total_amount
        order.write(vals)
        return order

    def test_compute_summary_and_send_email_whatsapp(self):
        """Perhitungan omzet, metode bayar, dan pengiriman Email + WhatsApp berjalan akurat."""
        now = fields.Datetime.now()
        start = now - timedelta(hours=1)
        end = now + timedelta(hours=1)

        # 1) Cash paid: 20.000
        self._create_order(now, amount=20000.0, payment_status="paid", payment_method="cash", amount_paid=20000.0)
        # 2) QRIS paid: 30.000
        self._create_order(now, amount=30000.0, payment_status="paid", payment_method="qris", amount_paid=30000.0)
        # 3) Unpaid: 10.000
        self._create_order(now, amount=10000.0, payment_status="unpaid", payment_method="transfer", amount_paid=0.0)
        # 4) Cancelled: 50.000 (tidak masuk omzet aktif)
        self._create_order(now, amount=50000.0, payment_status="unpaid", payment_method="cash", amount_paid=0.0, state="cancelled")

        report = self.env["laundry.income.report"].create({
            "name": "Laporan Tes Harian",
            "report_type": "daily",
            "period_start": start,
            "period_end": end,
            "send_via_email": True,
            "send_via_whatsapp": True,
            "recipient_email": "owner@laundryflow.test",
            "recipient_whatsapp": "081339529934",
        })
        res = report.action_send_report(send_immediate=True)

        self.assertEqual(res["tag"], "display_notification")
        self.assertEqual(report.total_orders, 3)
        self.assertEqual(report.cancelled_orders, 1)
        self.assertEqual(report.total_revenue, 60000.0)
        self.assertEqual(report.total_paid_amount, 50000.0)
        self.assertEqual(report.total_unpaid_amount, 10000.0)
        self.assertEqual(report.cash_amount, 20000.0)
        self.assertEqual(report.qris_amount, 30000.0)
        self.assertEqual(report.transfer_amount, 0.0)
        self.assertEqual(report.email_status, "sent")
        self.assertEqual(report.whatsapp_status, "delivered")
        self.assertEqual(report.whatsapp_outbox_id.phone, "6281339529934")

    def test_cron_daily_and_weekly_deduplication(self):
        """Cron membuat laporan sesuai frekuensi dan tidak mengirim ganda di periode yang sama."""
        params = self.env["ir.config_parameter"].sudo()
        params.set_param("laundry.income_report_enabled", "True")
        params.set_param("laundry.income_report_frequency", "daily")
        params.set_param("laundry.income_report_send_email", "True")
        params.set_param("laundry.income_report_send_whatsapp", "True")
        params.set_param("laundry.owner_email", "owner@laundryflow.test")
        params.set_param("laundry.owner_whatsapp", "081339529934")

        self.env["laundry.income.report"]._cron_send_owner_income_reports()
        reports_after_first = self.env["laundry.income.report"].search([("report_type", "=", "daily")])
        self.assertEqual(len(reports_after_first), 1)
        self.assertEqual(reports_after_first.whatsapp_status, "queued")
        self.assertEqual(reports_after_first.email_status, "sent")

        # Panggil lagi di hari yang sama -> tidak duplikat
        self.env["laundry.income.report"]._cron_send_owner_income_reports()
        reports_after_second = self.env["laundry.income.report"].search([("report_type", "=", "daily")])
        self.assertEqual(len(reports_after_second), 1)

        # Ganti frekuensi ke weekly -> kirim 1 laporan mingguan
        params.set_param("laundry.income_report_frequency", "weekly")
        self.env["laundry.income.report"]._cron_send_owner_income_reports()
        weekly_reports = self.env["laundry.income.report"].search([("report_type", "=", "weekly")])
        self.assertEqual(len(weekly_reports), 1)
