# -*- coding: utf-8 -*-
from datetime import datetime, timedelta
from unittest.mock import patch

from odoo import fields
from odoo.exceptions import UserError
from odoo.tests.common import TransactionCase


class TestLaundryPromotion(TransactionCase):
    """Unit tests for scheduled WhatsApp promotions (laundry.promotion)."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        Partner = cls.env["res.partner"].sudo()

        cls.customer_1 = Partner.create({
            "name": "Budi Pelanggan",
            "phone": "081234560001",
            "customer_rank": 1,
            "is_company": False,
        })
        cls.customer_2 = Partner.create({
            "name": "Siti Pelanggan",
            "phone": "081234560002",
            "customer_rank": 1,
            "is_company": False,
        })
        cls.company_partner = Partner.create({
            "name": "PT Supplier Sabun",
            "phone": "081234560003",
            "customer_rank": 1,
        })
        cls.company_partner.write({"is_company": True})
        cls.non_customer_partner = Partner.create({
            "name": "Kontak Bukan Pelanggan",
            "phone": "081234560004",
            "customer_rank": 0,
            "is_company": False,
        })

        group_user = cls.env.ref("base.group_user")
        cls.internal_user = cls.env["res.users"].sudo().create({
            "name": "Staff Internal",
            "login": "staff_promo_test@laundryflow.com",
            "email": "staff_promo_test@laundryflow.com",
            "group_ids": [(6, 0, [group_user.id])],
        })
        cls.internal_user.partner_id.write({
            "phone": "081234560005",
            "customer_rank": 1,
        })

        # Order for customer_1 only
        cls.order_1 = cls.env["laundry.order"].with_context(skip_whatsapp_notification=True).create({
            "partner_id": cls.customer_1.id,
            "delivery_type": "pickup",
            "weight": 2.0,
        })

    def setUp(self):
        super().setUp()
        outbox_cls = type(self.env["infinys.wapi.outbox"])

        def _mock_send(outbox_record):
            outbox_record.write({"is_delivered": True, "error_msg": False})
            return True

        self.patcher_immediate = patch.object(
            outbox_cls, "send_message_immediate", autospec=True, side_effect=_mock_send
        )
        self.patcher_immediate.start()
        self.addCleanup(self.patcher_immediate.stop)

    def test_target_customers_only(self):
        """Target hanya mengambil pelanggan valid (bukan company, bukan non-customer, bukan internal user)."""
        promo_all = self.env["laundry.promotion"].create({
            "name": "Promo Semua Pelanggan",
            "message": "Halo {nama}, ada diskon!",
            "target_type": "all_customers",
        })
        targets_all = promo_all._get_target_partners()
        self.assertIn(self.customer_1, targets_all)
        self.assertIn(self.customer_2, targets_all)
        self.assertNotIn(self.company_partner, targets_all)
        self.assertNotIn(self.env.company.partner_id, targets_all)
        self.assertNotIn(self.non_customer_partner, targets_all)
        self.assertNotIn(self.internal_user.partner_id, targets_all)

        promo_order = self.env["laundry.promotion"].create({
            "name": "Promo Pernah Order",
            "message": "Halo {nama}!",
            "target_type": "order_customers",
        })
        targets_order = promo_order._get_target_partners()
        self.assertIn(self.customer_1, targets_order)
        self.assertNotIn(self.customer_2, targets_order)

        promo_selected = self.env["laundry.promotion"].create({
            "name": "Promo Pelanggan Terpilih",
            "message": "Halo {nama}!",
            "target_type": "selected_customers",
            "partner_ids": [(6, 0, [self.customer_2.id])],
        })
        self.assertEqual(promo_selected._get_target_partners(), self.customer_2)

    def test_send_now_creates_outbox_and_logs(self):
        """Tombol Kirim Sekarang membuat outbox dengan nomor ternormalisasi & log delivered."""
        promo = self.env["laundry.promotion"].create({
            "name": "Promo Awal Bulan",
            "promo_type": "promo",
            "message": "Halo {nama}, nikmati promo cuci 20%!",
            "target_type": "selected_customers",
            "partner_ids": [(6, 0, [self.customer_1.id])],
            "recurrence_type": "none",
        })

        res = promo.action_send_now()
        self.assertEqual(res["tag"], "display_notification")
        self.assertEqual(promo.state, "done")
        self.assertEqual(promo.send_count, 1)
        self.assertEqual(len(promo.log_ids), 1)

        log = promo.log_ids[0]
        self.assertEqual(log.partner_id, self.customer_1)
        self.assertEqual(log.phone, "6281234560001")
        self.assertEqual(log.status, "delivered")
        self.assertIn("Halo Budi Pelanggan, nikmati promo cuci 20%!", log.outbox_id.message)

    def test_recurrence_calculations(self):
        """Perhitungan jadwal berikutnya mendukung bulanan, tahunan, custom, dan batas end_date."""
        base_dt = datetime(2026, 1, 31, 9, 0, 0)

        promo_monthly = self.env["laundry.promotion"].create({
            "name": "News Bulanan",
            "message": "Info bulanan",
            "schedule_date": base_dt,
            "recurrence_type": "monthly",
        })
        self.assertEqual(
            promo_monthly._compute_next_occurrence(base_dt),
            datetime(2026, 2, 28, 9, 0, 0),
        )

        promo_yearly = self.env["laundry.promotion"].create({
            "name": "Promo Tahunan",
            "message": "Info tahunan",
            "schedule_date": base_dt,
            "recurrence_type": "yearly",
        })
        self.assertEqual(
            promo_yearly._compute_next_occurrence(base_dt),
            datetime(2027, 1, 31, 9, 0, 0),
        )

        promo_custom = self.env["laundry.promotion"].create({
            "name": "Promo 2 Minggu",
            "message": "Info 2 mingguan",
            "schedule_date": base_dt,
            "recurrence_type": "custom",
            "interval_number": 2,
            "interval_unit": "weeks",
            "end_date": datetime(2026, 2, 10, 9, 0, 0),
        })
        # 2026-01-31 + 2 weeks = 2026-02-14 > end_date -> False
        self.assertFalse(promo_custom._compute_next_occurrence(base_dt))

    def test_cron_processes_due_promotions(self):
        """Cron memproses promosi terjadwal yang jatuh tempo dan memajukan next_send_date."""
        due_dt = fields.Datetime.now() - timedelta(minutes=10)
        promo = self.env["laundry.promotion"].create({
            "name": "Promo Cron Bulanan",
            "message": "Halo {nama}, promo rutin bulanan!",
            "target_type": "selected_customers",
            "partner_ids": [(6, 0, [self.customer_1.id, self.customer_2.id])],
            "schedule_date": due_dt,
            "recurrence_type": "monthly",
        })
        promo.action_schedule()
        self.assertEqual(promo.state, "scheduled")

        self.env["laundry.promotion"]._cron_process_scheduled_promotions()

        self.assertEqual(promo.send_count, 1)
        self.assertEqual(promo.state, "scheduled")
        self.assertTrue(promo.next_send_date > fields.Datetime.now())
        self.assertEqual(len(promo.log_ids), 2)
        self.assertTrue(all(l.status == "queued" for l in promo.log_ids))

    def test_validation_errors(self):
        """Validasi interval dan end_date bekerja sesuai aturan."""
        with self.assertRaises(UserError):
            self.env["laundry.promotion"].create({
                "name": "Invalid Interval",
                "message": "Test",
                "recurrence_type": "custom",
                "interval_number": 0,
            })

        now = fields.Datetime.now()
        with self.assertRaises(UserError):
            self.env["laundry.promotion"].create({
                "name": "Invalid End Date",
                "message": "Test",
                "schedule_date": now,
                "recurrence_type": "monthly",
                "end_date": now - timedelta(days=1),
            })

    def test_image_attachment_uses_raw_bytes(self):
        """Lampiran gambar promosi tersimpan dengan raw bytes non-kosong di Odoo 20."""
        from odoo.tools.binary import BinaryBytes
        sample_bytes = b"\xff\xd8\xff\xe0dummy-jpeg-bytes"
        promo = self.env["laundry.promotion"].create({
            "name": "Promo Bergambar",
            "message": "Halo {nama}, lihat gambar!",
            "image": BinaryBytes(sample_bytes),
            "image_filename": "promo.jpg",
            "target_type": "selected_customers",
            "partner_ids": [(6, 0, [self.customer_1.id])],
        })
        att = promo._prepare_attachment()
        self.assertTrue(att)
        self.assertEqual(bytes(att.raw), sample_bytes)
