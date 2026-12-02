# -*- coding: utf-8 -*-
import logging
from datetime import datetime, time, timedelta

from odoo import api, fields, models
from odoo.exceptions import UserError

from ..utils.phone_utils import normalize_phone_number, validate_phone_number

_logger = logging.getLogger(__name__)


def _format_idr(amount):
    """Format angka ke string Rupiah sederhana, misal Rp 150.000."""
    val = int(round(amount or 0.0))
    return f"Rp {val:,}".replace(",", ".")


class LaundryIncomeReport(models.Model):
    _name = "laundry.income.report"
    _description = "Laporan Pemasukan Owner"
    _order = "period_end desc, id desc"

    name = fields.Char(
        string="Judul Laporan",
        required=True,
        default="Laporan Pemasukan",
    )
    report_type = fields.Selection(
        [
            ("daily", "Harian"),
            ("weekly", "Mingguan"),
        ],
        string="Periode Laporan",
        default="daily",
        required=True,
    )
    period_start = fields.Datetime(
        string="Mulai Periode",
        required=True,
        default=lambda self: self._default_period_start(),
    )
    period_end = fields.Datetime(
        string="Akhir Periode",
        required=True,
        default=fields.Datetime.now,
    )
    currency_id = fields.Many2one(
        "res.currency",
        string="Mata Uang",
        default=lambda self: self.env.company.currency_id,
    )

    # Ringkasan Statistik Pemasukan
    total_orders = fields.Integer(string="Jumlah Pesanan", readonly=True)
    cancelled_orders = fields.Integer(string="Pesanan Dibatalkan", readonly=True)
    total_revenue = fields.Monetary(
        string="Total Omzet",
        currency_field="currency_id",
        readonly=True,
    )
    total_paid_amount = fields.Monetary(
        string="Total Pemasukan Diterima",
        currency_field="currency_id",
        readonly=True,
    )
    total_unpaid_amount = fields.Monetary(
        string="Total Piutang / Belum Lunas",
        currency_field="currency_id",
        readonly=True,
    )
    paid_orders_count = fields.Integer(string="Pesanan Lunas", readonly=True)
    unpaid_orders_count = fields.Integer(string="Pesanan Belum Lunas", readonly=True)

    cash_amount = fields.Monetary(
        string="Tunai (Cash)",
        currency_field="currency_id",
        readonly=True,
    )
    qris_amount = fields.Monetary(
        string="QRIS",
        currency_field="currency_id",
        readonly=True,
    )
    transfer_amount = fields.Monetary(
        string="Transfer Bank",
        currency_field="currency_id",
        readonly=True,
    )

    # Pengiriman ke Owner
    send_via_email = fields.Boolean(string="Kirim via Email", default=True)
    send_via_whatsapp = fields.Boolean(string="Kirim via WhatsApp", default=True)
    recipient_email = fields.Char(string="Email Owner")
    recipient_whatsapp = fields.Char(string="WhatsApp Owner")

    email_status = fields.Selection(
        [
            ("not_sent", "Belum Dikirim"),
            ("sent", "Terkirim"),
            ("failed", "Gagal"),
        ],
        string="Status Email",
        default="not_sent",
        readonly=True,
    )
    whatsapp_status = fields.Selection(
        [
            ("not_sent", "Belum Dikirim"),
            ("queued", "Dalam Antrean"),
            ("delivered", "Terkirim"),
            ("failed", "Gagal"),
        ],
        string="Status WhatsApp",
        default="not_sent",
        readonly=True,
    )
    whatsapp_outbox_id = fields.Many2one(
        "infinys.wapi.outbox",
        string="WAPI Outbox",
        readonly=True,
        ondelete="set null",
    )
    sent_date = fields.Datetime(string="Waktu Kirim", readonly=True)
    error_message = fields.Text(string="Catatan / Error", readonly=True)

    summary_text = fields.Text(
        string="Preview Ringkasan",
        compute="_compute_summary_text",
    )

    @api.model
    def _default_period_start(self):
        today = fields.Date.context_today(self)
        return fields.Datetime.to_datetime(datetime.combine(today, time.min))

    @api.depends(
        "name",
        "report_type",
        "period_start",
        "period_end",
        "total_orders",
        "cancelled_orders",
        "total_revenue",
        "total_paid_amount",
        "total_unpaid_amount",
        "paid_orders_count",
        "unpaid_orders_count",
        "cash_amount",
        "qris_amount",
        "transfer_amount",
    )
    def _compute_summary_text(self):
        for record in self:
            record.summary_text = record._build_whatsapp_message()

    def action_compute_summary(self):
        """Hitung ulang ringkasan pemasukan dari laundry.order sesuai periode."""
        Order = self.env["laundry.order"].sudo()
        for record in self:
            domain_all = [
                ("order_date", ">=", record.period_start),
                ("order_date", "<=", record.period_end),
            ]
            orders = Order.search(domain_all)
            active_orders = orders.filtered(lambda o: o.state != "cancelled")
            cancelled = orders.filtered(lambda o: o.state == "cancelled")

            total_rev = sum(active_orders.mapped("total_amount"))
            total_unpaid = sum(active_orders.mapped("amount_due"))

            total_paid = 0.0
            cash_total = 0.0
            qris_total = 0.0
            transfer_total = 0.0
            paid_cnt = 0
            unpaid_cnt = 0

            for order in active_orders:
                if order.payment_status == "paid":
                    paid_cnt += 1
                    paid_val = min(order.amount_paid, order.total_amount) if order.amount_paid > 0 else order.total_amount
                else:
                    unpaid_cnt += 1
                    paid_val = min(order.amount_paid, order.total_amount) if order.amount_paid > 0 else 0.0

                total_paid += paid_val
                if order.payment_method == "cash":
                    cash_total += paid_val
                elif order.payment_method == "qris":
                    qris_total += paid_val
                elif order.payment_method == "transfer":
                    transfer_total += paid_val

            record.write({
                "total_orders": len(active_orders),
                "cancelled_orders": len(cancelled),
                "total_revenue": total_rev,
                "total_paid_amount": total_paid,
                "total_unpaid_amount": total_unpaid,
                "paid_orders_count": paid_cnt,
                "unpaid_orders_count": unpaid_cnt,
                "cash_amount": cash_total,
                "qris_amount": qris_total,
                "transfer_amount": transfer_total,
            })

    def _get_period_label(self):
        self.ensure_one()
        start_str = fields.Datetime.to_string(self.period_start)[:10] if self.period_start else "-"
        end_str = fields.Datetime.to_string(self.period_end)[:10] if self.period_end else "-"
        if start_str == end_str:
            return start_str
        return f"{start_str} s/d {end_str}"

    def _build_whatsapp_message(self):
        self.ensure_one()
        periode_label = "Harian" if self.report_type == "daily" else "Mingguan"
        company_name = self.env.company.name or "LaundryFlow"
        lines = [
            f"*{company_name} - Laporan Pemasukan {periode_label}*",
            f"Periode: {self._get_period_label()}",
            "",
            f"- Total Pesanan Aktif: {self.total_orders} order",
            f"- Pesanan Dibatalkan: {self.cancelled_orders} order",
            f"- Total Omzet: *{_format_idr(self.total_revenue)}*",
            f"- Pemasukan Diterima: *{_format_idr(self.total_paid_amount)}*",
            f"- Sisa Belum Lunas: {_format_idr(self.total_unpaid_amount)}",
            "",
            "*Rincian Pembayaran:*",
            f"- Lunas: {self.paid_orders_count} order | Belum Lunas: {self.unpaid_orders_count} order",
            f"- Tunai (Cash): {_format_idr(self.cash_amount)}",
            f"- QRIS: {_format_idr(self.qris_amount)}",
            f"- Transfer Bank: {_format_idr(self.transfer_amount)}",
        ]
        return "\n".join(lines)

    def _build_email_html(self):
        self.ensure_one()
        periode_label = "Harian" if self.report_type == "daily" else "Mingguan"
        company_name = self.env.company.name or "LaundryFlow"
        return f"""
        <div style="font-family: Arial, sans-serif; color: #222; max-width: 600px;">
            <h2 style="color: #1f4e79; margin-bottom: 4px;">{company_name} - Laporan Pemasukan {periode_label}</h2>
            <p style="color: #555; margin-top: 0;">Periode: <strong>{self._get_period_label()}</strong></p>
            <table style="width: 100%; border-collapse: collapse; margin-top: 12px;">
                <tr style="background: #f4f6f8;">
                    <td style="padding: 8px; border: 1px solid #ddd;">Total Pesanan Aktif</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right;"><strong>{self.total_orders} order</strong></td>
                </tr>
                <tr>
                    <td style="padding: 8px; border: 1px solid #ddd;">Pesanan Dibatalkan</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">{self.cancelled_orders} order</td>
                </tr>
                <tr style="background: #f4f6f8;">
                    <td style="padding: 8px; border: 1px solid #ddd;">Total Omzet</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right;"><strong>{_format_idr(self.total_revenue)}</strong></td>
                </tr>
                <tr>
                    <td style="padding: 8px; border: 1px solid #ddd;">Pemasukan Diterima</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right; color: #1b6e37;"><strong>{_format_idr(self.total_paid_amount)}</strong></td>
                </tr>
                <tr style="background: #f4f6f8;">
                    <td style="padding: 8px; border: 1px solid #ddd;">Sisa Belum Lunas</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">{_format_idr(self.total_unpaid_amount)}</td>
                </tr>
            </table>
            <h3 style="color: #1f4e79; margin-top: 18px;">Rincian Metode Pembayaran</h3>
            <table style="width: 100%; border-collapse: collapse;">
                <tr>
                    <td style="padding: 8px; border: 1px solid #ddd;">Tunai (Cash)</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">{_format_idr(self.cash_amount)}</td>
                </tr>
                <tr style="background: #f4f6f8;">
                    <td style="padding: 8px; border: 1px solid #ddd;">QRIS</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">{_format_idr(self.qris_amount)}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border: 1px solid #ddd;">Transfer Bank</td>
                    <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">{_format_idr(self.transfer_amount)}</td>
                </tr>
            </table>
            <p style="color: #777; font-size: 12px; margin-top: 16px;">
                Laporan ini dibuat otomatis oleh sistem {company_name} (Odoo).
            </p>
        </div>
        """

    def _send_email_to_owner(self):
        self.ensure_one()
        if not self.send_via_email:
            return
        if not self.recipient_email:
            self.write({"email_status": "failed"})
            return "Email owner belum diisi."

        try:
            mail_vals = {
                "subject": self.name,
                "email_to": self.recipient_email,
                "body_html": self._build_email_html(),
            }
            mail = self.env["mail.mail"].sudo().create(mail_vals)
            mail.send()
            if mail.state == "exception":
                err = mail.failure_reason or "Gagal mengirim email (SMTP error)."
                self.write({"email_status": "failed"})
                return err
            self.write({"email_status": "sent"})
            return None
        except Exception as exc:
            _logger.exception("Gagal mengirim email laporan pemasukan id=%s: %s", self.id, exc)
            self.write({"email_status": "failed"})
            return str(exc)

    def _send_whatsapp_to_owner(self, send_immediate=True):
        self.ensure_one()
        if not self.send_via_whatsapp:
            return
        if not self.recipient_whatsapp:
            self.write({"whatsapp_status": "failed"})
            return "Nomor WhatsApp owner belum diisi."

        normalized_phone = normalize_phone_number(self.recipient_whatsapp)
        is_valid, err_msg = validate_phone_number(normalized_phone)
        if not is_valid:
            self.write({"whatsapp_status": "failed"})
            return err_msg or "Nomor WhatsApp owner tidak valid."

        wa_text = self._build_whatsapp_message()
        outbox = self.env["infinys.wapi.outbox"].sudo().create({
            "name": self.name,
            "phone": normalized_phone,
            "message": f"<p>{wa_text.replace(chr(10), '<br/>')}</p>",
            "is_queued": True,
        })
        self.write({"whatsapp_outbox_id": outbox.id})

        if not send_immediate:
            self.write({"whatsapp_status": "queued"})
            return None

        try:
            outbox.send_message_immediate()
            if outbox.is_delivered:
                self.write({"whatsapp_status": "delivered"})
                return None
            self.write({"whatsapp_status": "failed"})
            return outbox.error_msg or "Gagal mengirim WhatsApp melalui WAPI."
        except Exception as exc:
            _logger.exception("Gagal mengirim WA laporan pemasukan id=%s: %s", self.id, exc)
            self.write({"whatsapp_status": "failed"})
            return str(exc)

    def action_send_report(self, send_immediate=True):
        """Hitung ulang lalu kirim laporan pemasukan ke owner via Email dan/atau WhatsApp."""
        for record in self:
            if not record.send_via_email and not record.send_via_whatsapp:
                raise UserError("Aktifkan minimal satu saluran pengiriman (Email atau WhatsApp).")

            record.action_compute_summary()
            errors = []

            if record.send_via_email:
                err = record._send_email_to_owner()
                if err:
                    errors.append(f"Email: {err}")
            if record.send_via_whatsapp:
                err = record._send_whatsapp_to_owner(send_immediate=send_immediate)
                if err:
                    errors.append(f"WhatsApp: {err}")

            record.write({
                "sent_date": fields.Datetime.now(),
                "error_message": "\n".join(errors) if errors else False,
            })

        if len(self) == 1:
            has_err = bool(self.error_message)
            return {
                "type": "ir.actions.client",
                "tag": "display_notification",
                "params": {
                    "title": "Pengiriman Laporan Pemasukan",
                    "message": (
                        f"Status Email: {self.email_status} | WhatsApp: {self.whatsapp_status}"
                        + (f" ({self.error_message})" if has_err else "")
                    ),
                    "type": "warning" if has_err else "success",
                    "sticky": False,
                },
            }

    @api.model
    def _get_owner_report_config(self):
        params = self.env["ir.config_parameter"].sudo()
        get_p = params.get_param
        return {
            "enabled": str(get_p("laundry.income_report_enabled", "False")).lower() in ("true", "1", "yes"),
            "frequency": get_p("laundry.income_report_frequency", "daily") or "daily",
            "send_email": str(get_p("laundry.income_report_send_email", "True")).lower() in ("true", "1", "yes"),
            "send_whatsapp": str(get_p("laundry.income_report_send_whatsapp", "True")).lower() in ("true", "1", "yes"),
            "owner_email": get_p("laundry.owner_email", "") or "",
            "owner_whatsapp": get_p("laundry.owner_whatsapp", "") or "",
        }

    @api.model
    def create_and_send_from_config(self, send_immediate=True):
        """Buat record laporan sesuai pengaturan owner lalu kirimkan."""
        cfg = self._get_owner_report_config()
        now = fields.Datetime.now()
        today = fields.Date.context_today(self)
        freq = cfg["frequency"] if cfg["frequency"] in ("daily", "weekly") else "daily"

        if freq == "weekly":
            start_date = today - timedelta(days=6)
            title = f"Laporan Pemasukan Mingguan ({start_date.strftime('%d/%m/%Y')} - {today.strftime('%d/%m/%Y')})"
        else:
            start_date = today
            title = f"Laporan Pemasukan Harian ({today.strftime('%d/%m/%Y')})"

        period_start = fields.Datetime.to_datetime(datetime.combine(start_date, time.min))
        report = self.create({
            "name": title,
            "report_type": freq,
            "period_start": period_start,
            "period_end": now,
            "send_via_email": cfg["send_email"],
            "send_via_whatsapp": cfg["send_whatsapp"],
            "recipient_email": cfg["owner_email"],
            "recipient_whatsapp": cfg["owner_whatsapp"],
        })
        report.action_send_report(send_immediate=send_immediate)
        return report

    @api.model
    def _cron_send_owner_income_reports(self):
        """Cron harian untuk mengirim laporan pemasukan owner (harian atau mingguan)."""
        cfg = self._get_owner_report_config()
        if not cfg["enabled"]:
            return

        freq = cfg["frequency"]
        today = fields.Date.context_today(self)
        today_start = fields.Datetime.to_datetime(datetime.combine(today, time.min))

        if freq == "weekly":
            week_ago = today_start - timedelta(days=6)
            already_sent = self.search_count([
                ("report_type", "=", "weekly"),
                ("sent_date", ">=", week_ago),
            ])
            if already_sent:
                return
        else:
            already_sent = self.search_count([
                ("report_type", "=", "daily"),
                ("sent_date", ">=", today_start),
            ])
            if already_sent:
                return

        self.create_and_send_from_config(send_immediate=False)
