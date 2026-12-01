# -*- coding: utf-8 -*-
import base64
import logging
from dateutil.relativedelta import relativedelta

from odoo import api, fields, models
from odoo.exceptions import UserError

from ..utils.phone_utils import normalize_phone_number, validate_phone_number
from ..utils.wa_formatter import clean_whatsapp_text

_logger = logging.getLogger(__name__)


class LaundryPromotion(models.Model):
    _name = "laundry.promotion"
    _description = "Promosi & News WhatsApp Terjadwal"
    _order = "next_send_date asc, id desc"

    name = fields.Char(
        string="Judul Promosi / News",
        required=True,
    )
    promo_type = fields.Selection(
        [
            ("promo", "Promosi / Diskon"),
            ("news", "Berita / Info"),
            ("announcement", "Pengumuman"),
        ],
        string="Kategori",
        default="promo",
        required=True,
    )
    message = fields.Text(
        string="Isi Pesan WhatsApp",
        required=True,
        help="Gunakan {nama} untuk menyapa nama pelanggan secara otomatis.",
    )
    image = fields.Binary(
        string="Gambar / Poster",
        attachment=True,
        help="Opsional. Gambar akan dikirim bersama pesan WhatsApp.",
    )
    image_filename = fields.Char(string="Nama File Gambar")

    state = fields.Selection(
        [
            ("draft", "Draft"),
            ("scheduled", "Terjadwal"),
            ("done", "Selesai"),
            ("cancelled", "Dibatalkan"),
        ],
        string="Status",
        default="draft",
        required=True,
        copy=False,
    )

    target_type = fields.Selection(
        [
            ("all_customers", "Semua Pelanggan"),
            ("order_customers", "Pelanggan Pernah Order"),
            ("selected_customers", "Pelanggan Tertentu"),
        ],
        string="Target Penerima",
        default="all_customers",
        required=True,
        help="Pengiriman hanya ditujukan kepada pelanggan (bukan internal user atau perusahaan).",
    )
    partner_ids = fields.Many2many(
        "res.partner",
        "laundry_promotion_partner_rel",
        "promotion_id",
        "partner_id",
        string="Pelanggan Terpilih",
        domain="[('customer_rank', '>', 0), ('is_company', '=', False)]",
    )

    schedule_date = fields.Datetime(
        string="Tanggal Jadwal Kirim",
        required=True,
        default=fields.Datetime.now,
    )
    recurrence_type = fields.Selection(
        [
            ("none", "Sekali Saja"),
            ("daily", "Harian"),
            ("weekly", "Mingguan"),
            ("monthly", "Bulanan"),
            ("yearly", "Tahunan"),
            ("custom", "Custom (Interval)"),
        ],
        string="Perulangan",
        default="none",
        required=True,
    )
    interval_number = fields.Integer(
        string="Setiap",
        default=1,
        help="Jumlah interval perulangan (digunakan saat Perulangan = Custom).",
    )
    interval_unit = fields.Selection(
        [
            ("days", "Hari"),
            ("weeks", "Minggu"),
            ("months", "Bulan"),
            ("years", "Tahun"),
        ],
        string="Satuan Interval",
        default="months",
    )
    end_date = fields.Datetime(
        string="Berakhir Pada",
        help="Opsional. Kosongkan jika promosi berulang tanpa batas waktu.",
    )

    next_send_date = fields.Datetime(
        string="Jadwal Kirim Berikutnya",
        copy=False,
    )
    last_sent_date = fields.Datetime(
        string="Terakhir Dikirim",
        readonly=True,
        copy=False,
    )
    send_count = fields.Integer(
        string="Siklus Terkirim",
        default=0,
        readonly=True,
        copy=False,
    )

    log_ids = fields.One2many(
        "laundry.promotion.log",
        "promotion_id",
        string="Riwayat Pengiriman",
        readonly=True,
    )
    recipient_preview_count = fields.Integer(
        string="Estimasi Pelanggan",
        compute="_compute_recipient_preview_count",
    )
    total_sent_count = fields.Integer(
        string="Total Berhasil / Antre",
        compute="_compute_log_stats",
    )
    total_failed_count = fields.Integer(
        string="Total Gagal",
        compute="_compute_log_stats",
    )

    @api.constrains("interval_number", "recurrence_type")
    def _check_interval_number(self):
        for record in self:
            if record.recurrence_type == "custom" and record.interval_number < 1:
                raise UserError("Interval perulangan minimal harus 1.")

    @api.constrains("end_date", "schedule_date", "recurrence_type")
    def _check_end_date(self):
        for record in self:
            if record.recurrence_type != "none" and record.end_date and record.schedule_date:
                if record.end_date < record.schedule_date:
                    raise UserError("Tanggal 'Berakhir Pada' tidak boleh lebih awal dari Tanggal Jadwal Kirim.")

    @api.depends("target_type", "partner_ids")
    def _compute_recipient_preview_count(self):
        for record in self:
            record.recipient_preview_count = len(record._get_target_partners())

    @api.depends("log_ids.status")
    def _compute_log_stats(self):
        for record in self:
            logs = record.log_ids
            record.total_sent_count = len(logs.filtered(lambda l: l.status in ("delivered", "queued")))
            record.total_failed_count = len(logs.filtered(lambda l: l.status == "failed"))

    @api.onchange("schedule_date")
    def _onchange_schedule_date(self):
        for record in self:
            if record.state == "draft" and record.schedule_date:
                record.next_send_date = record.schedule_date

    def _is_customer_partner(self, partner):
        """Pastikan partner aktif, bukan perusahaan, bukan partner company Odoo, dan bukan internal user."""
        if not partner or not partner.active or partner.is_company:
            return False
        company_partner_ids = self.env["res.company"].sudo().search([]).mapped("partner_id").ids
        if partner.id in company_partner_ids:
            return False
        internal_users = partner.user_ids.filtered(lambda u: not u.share)
        return not bool(internal_users)

    def _get_target_partners(self):
        """Ambil daftar pelanggan target sesuai target_type (khusus pelanggan saja)."""
        self.ensure_one()
        Partner = self.env["res.partner"].sudo()

        if self.target_type == "selected_customers":
            candidates = self.partner_ids
        elif self.target_type == "order_customers":
            orders = self.env["laundry.order"].sudo().search([("partner_id", "!=", False)])
            candidates = orders.mapped("partner_id")
        else:
            rank_customers = Partner.search([
                ("active", "=", True),
                ("is_company", "=", False),
                ("customer_rank", ">", 0),
            ])
            order_partners = self.env["laundry.order"].sudo().search([
                ("partner_id", "!=", False),
            ]).mapped("partner_id")
            candidates = rank_customers | order_partners

        return candidates.filtered(lambda p: self._is_customer_partner(p))

    def _get_partner_raw_phone(self, partner):
        """Ambil nomor telepon dari partner (support Odoo 20 mobile/phone)."""
        return getattr(partner, "mobile", False) or partner.phone or ""

    def _prepare_message_for_partner(self, partner):
        """Render pesan promosi dengan placeholder {nama} dan format HTML untuk outbox."""
        self.ensure_one()
        customer_name = partner.name or "Pelanggan"
        raw_text = (self.message or "").replace("{nama}", customer_name).replace("{name}", customer_name)
        cleaned = clean_whatsapp_text(raw_text)
        return f"<p>{cleaned.replace(chr(10), '<br/>')}</p>"

    def _get_image_raw_bytes(self):
        """Ekstrak raw bytes dari field Binary Odoo 20 (BinaryValueAttachment / base64)."""
        self.ensure_one()
        if not self.image:
            return b""
        if hasattr(self.image, "content") and self.image.content:
            return bytes(self.image.content)
        if hasattr(self.image, "to_base64"):
            b64 = self.image.to_base64()
            return base64.b64decode(b64) if b64 else b""
        if isinstance(self.image, (bytes, str)):
            return base64.b64decode(self.image)
        return b""

    def _prepare_attachment(self):
        """Buat ir.attachment untuk gambar promosi menggunakan field raw (Odoo 20)."""
        self.ensure_one()
        raw_bytes = self._get_image_raw_bytes()
        if not raw_bytes:
            return False
        filename = self.image_filename or f"promo_{self.id}.jpg"
        return self.env["ir.attachment"].sudo().create({
            "name": filename,
            "raw": raw_bytes,
            "res_model": self._name,
            "res_id": self.id,
            "public": True,
        })

    def _compute_next_occurrence(self, current_dt):
        """Hitung jadwal kirim berikutnya berdasarkan recurrence_type."""
        self.ensure_one()
        if not current_dt or self.recurrence_type == "none":
            return False

        delta_map = {
            "daily": relativedelta(days=1),
            "weekly": relativedelta(weeks=1),
            "monthly": relativedelta(months=1),
            "yearly": relativedelta(years=1),
        }
        if self.recurrence_type in delta_map:
            next_dt = current_dt + delta_map[self.recurrence_type]
        elif self.recurrence_type == "custom":
            step = max(1, self.interval_number or 1)
            unit = self.interval_unit or "months"
            next_dt = current_dt + relativedelta(**{unit: step})
        else:
            return False

        if self.end_date and next_dt > self.end_date:
            return False
        return next_dt

    def action_schedule(self):
        """Aktifkan jadwal pengiriman promosi."""
        for record in self:
            if not record.schedule_date:
                raise UserError("Tanggal Jadwal Kirim harus diisi sebelum menjadwalkan promosi.")
            if record.target_type == "selected_customers" and not record.partner_ids:
                raise UserError("Pilih minimal satu pelanggan untuk target 'Pelanggan Tertentu'.")
            record.write({
                "state": "scheduled",
                "next_send_date": record.next_send_date or record.schedule_date,
            })

    def action_draft(self):
        for record in self:
            record.write({
                "state": "draft",
                "next_send_date": record.schedule_date,
            })

    def action_cancel(self):
        for record in self:
            record.write({"state": "cancelled"})

    def _send_promotion_batch(self, send_immediate=False):
        """Kirim atau antrekan pesan promosi ke seluruh pelanggan target."""
        self.ensure_one()
        partners = self._get_target_partners()
        Outbox = self.env["infinys.wapi.outbox"].sudo()
        Log = self.env["laundry.promotion.log"].sudo()
        attachment = self._prepare_attachment()

        sent_or_queued = 0
        failed = 0
        now = fields.Datetime.now()

        for partner in partners:
            raw_phone = self._get_partner_raw_phone(partner)
            normalized_phone = normalize_phone_number(raw_phone)
            is_valid, err_msg = validate_phone_number(normalized_phone)

            if not is_valid:
                failed += 1
                Log.create({
                    "promotion_id": self.id,
                    "partner_id": partner.id,
                    "phone": raw_phone or "-",
                    "status": "failed",
                    "error_message": err_msg or "Nomor WhatsApp tidak valid",
                    "sent_date": now,
                })
                continue

            outbox_vals = {
                "name": f"[{dict(self._fields['promo_type'].selection).get(self.promo_type, 'Promosi')}] {self.name}",
                "phone": normalized_phone,
                "message": self._prepare_message_for_partner(partner),
                "is_queued": True,
                "scheduled_date": now,
            }
            if attachment:
                outbox_vals["attachment_id"] = [(4, attachment.id)]

            outbox = Outbox.create(outbox_vals)
            log_status = "queued"
            log_error = False

            if send_immediate:
                try:
                    outbox.send_message_immediate()
                    if outbox.is_delivered:
                        log_status = "delivered"
                        sent_or_queued += 1
                    else:
                        log_status = "failed"
                        log_error = outbox.error_msg or "Gagal mengirim melalui WAPI"
                        failed += 1
                except Exception as exc:
                    log_status = "failed"
                    log_error = str(exc)
                    failed += 1
            else:
                sent_or_queued += 1

            Log.create({
                "promotion_id": self.id,
                "partner_id": partner.id,
                "phone": normalized_phone,
                "outbox_id": outbox.id,
                "status": log_status,
                "error_message": log_error,
                "sent_date": now,
            })

        self.write({
            "last_sent_date": now,
            "send_count": self.send_count + 1,
        })
        return {"sent_or_queued": sent_or_queued, "failed": failed, "total_partners": len(partners)}

    def action_send_now(self):
        """Kirim promosi sekarang secara manual (berguna juga untuk testing di localhost)."""
        self.ensure_one()
        if self.target_type == "selected_customers" and not self.partner_ids:
            raise UserError("Pilih minimal satu pelanggan terlebih dahulu.")

        stats = self._send_promotion_batch(send_immediate=True)
        if stats["total_partners"] == 0:
            raise UserError("Tidak ada pelanggan yang memenuhi kriteria target.")

        if self.state == "draft" and self.recurrence_type == "none":
            self.write({"state": "done", "next_send_date": False})

        return {
            "type": "ir.actions.client",
            "tag": "display_notification",
            "params": {
                "title": "Pengiriman Promosi Selesai",
                "message": (
                    f"Target: {stats['total_partners']} pelanggan | "
                    f"Berhasil: {stats['sent_or_queued']} | Gagal: {stats['failed']}"
                ),
                "type": "success" if stats["failed"] == 0 else "warning",
                "sticky": False,
            },
        }

    @api.model
    def _cron_process_scheduled_promotions(self):
        """Scheduled action untuk memproses promosi WhatsApp yang sudah jatuh tempo."""
        now = fields.Datetime.now()
        due_promotions = self.search([
            ("state", "=", "scheduled"),
            ("next_send_date", "!=", False),
            ("next_send_date", "<=", now),
        ])

        for promo in due_promotions:
            try:
                base_dt = promo.next_send_date or now
                stats = promo._send_promotion_batch(send_immediate=False)
                _logger.info(
                    "LaundryPromotion '%s' (id=%s) diproses cron: %s",
                    promo.name,
                    promo.id,
                    stats,
                )

                next_dt = promo._compute_next_occurrence(base_dt)
                # Jika jadwal sempat tertinggal beberapa siklus, majukan ke masa depan
                while next_dt and next_dt <= now:
                    next_dt = promo._compute_next_occurrence(next_dt)

                if next_dt:
                    promo.write({"next_send_date": next_dt})
                else:
                    promo.write({"state": "done", "next_send_date": False})
            except Exception as exc:
                _logger.exception(
                    "Gagal memproses LaundryPromotion id=%s: %s", promo.id, exc
                )


class LaundryPromotionLog(models.Model):
    _name = "laundry.promotion.log"
    _description = "Riwayat Pengiriman Promosi WhatsApp"
    _order = "sent_date desc, id desc"

    promotion_id = fields.Many2one(
        "laundry.promotion",
        string="Promosi",
        required=True,
        ondelete="cascade",
    )
    partner_id = fields.Many2one(
        "res.partner",
        string="Pelanggan",
        ondelete="set null",
    )
    phone = fields.Char(string="Nomor WhatsApp")
    outbox_id = fields.Many2one(
        "infinys.wapi.outbox",
        string="WAPI Outbox",
        ondelete="set null",
    )
    status = fields.Selection(
        [
            ("queued", "Dalam Antrean"),
            ("delivered", "Terkirim"),
            ("failed", "Gagal"),
        ],
        string="Status",
        required=True,
        default="queued",
    )
    error_message = fields.Text(string="Keterangan Error")
    sent_date = fields.Datetime(
        string="Waktu Kirim",
        default=fields.Datetime.now,
        readonly=True,
    )
