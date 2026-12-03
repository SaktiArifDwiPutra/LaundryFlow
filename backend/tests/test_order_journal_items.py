# -*- coding: utf-8 -*-
from odoo.tests.common import TransactionCase


class TestOrderJournalItems(TransactionCase):
    """Unit tests for SO-style Invoice & Journal Items integration on laundry.order."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.partner = cls.env["res.partner"].sudo().create({
            "name": "Pelanggan Jurnal Test",
            "phone": "081234569911",
            "customer_rank": 1,
        })
        uom_kg = cls.env["uom.uom"].search([("name", "=", "kg")], limit=1) or cls.env["uom.uom"].browse(16)
        cat = cls.env["product.category"].search([("name", "=", "Layanan Laundry")], limit=1)
        if not cat:
            cat = cls.env["product.category"].create({"name": "Layanan Laundry"})
        cls.service = cls.env["product.template"].create({
            "name": "Cuci Komplit Jurnal Test",
            "type": "service",
            "list_price": 15000.0,
            "uom_id": uom_kg.id,
            "categ_id": cat.id,
            "sale_ok": True,
        })

    def _make_order(self, price_unit=25000.0):
        return self.env["laundry.order"].with_context(skip_whatsapp_notification=True).create({
            "partner_id": self.partner.id,
            "delivery_type": "pickup",
            "weight": 1.0,
            "line_ids": [(0, 0, {
                "product_template_id": self.service.id,
                "weight": 1.0,
                "quantity": 1.0,
                "price_unit": price_unit,
            })],
        })

    def test_create_invoice_populates_journal_items(self):
        """Create Invoice membentuk account.move posted dan mengisi Journal Items di pesanan."""
        order = self._make_order(price_unit=25000.0)
        self.assertEqual(order.invoice_count, 0)
        self.assertEqual(order.journal_item_count, 0)

        order.action_create_invoice_ui()
        order.invalidate_recordset(["invoice_count", "journal_item_ids", "journal_item_count", "invoice_payment_state"])

        self.assertTrue(order.invoice_id)
        self.assertEqual(order.invoice_id.state, "posted")
        self.assertEqual(order.invoice_count, 1)
        self.assertGreaterEqual(order.journal_item_count, 2)
        self.assertAlmostEqual(
            sum(order.journal_item_ids.mapped("debit")),
            sum(order.journal_item_ids.mapped("credit")),
        )
        self.assertAlmostEqual(sum(order.journal_item_ids.mapped("debit")), 25000.0)

        inv_action = order.action_view_invoice()
        self.assertEqual(inv_action["res_model"], "account.move")
        self.assertEqual(inv_action["res_id"], order.invoice_id.id)

        aml_action = order.action_view_journal_items()
        self.assertEqual(aml_action["res_model"], "account.move.line")

    def test_record_payment_creates_invoice_and_payment_journal_items(self):
        """Pencatatan pembayaran otomatis melunasi invoice dan menambahkan baris jurnal pembayaran."""
        order = self._make_order(price_unit=30000.0)
        order.action_record_payment(payment_method="cash", amount_paid=30000.0)
        order.invalidate_recordset(["invoice_count", "journal_item_ids", "journal_item_count", "invoice_payment_state"])

        self.assertTrue(order.invoice_id)
        self.assertIn(order.invoice_id.payment_state, ("paid", "in_payment"))
        # Minimal 2 baris jurnal invoice + 2 baris jurnal pembayaran = 4 baris
        self.assertGreaterEqual(order.journal_item_count, 4)
        self.assertAlmostEqual(
            sum(order.journal_item_ids.mapped("debit")),
            sum(order.journal_item_ids.mapped("credit")),
        )
