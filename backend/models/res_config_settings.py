from odoo import fields, models


class ResConfigSettings(models.TransientModel):
    _inherit = "res.config.settings"

    laundry_same_day_available = fields.Boolean(
        string="Same Day Service Tersedia",
        config_parameter="laundry.same_day_available",
        default=True,
        help="Aktifkan agar pelanggan dapat memilih opsi pengerjaan Same Day Service pada pesanan.",
    )
    laundry_same_day_surcharge = fields.Float(
        string="Biaya Tambahan Same Day Service",
        config_parameter="laundry.same_day_surcharge",
        default=0.0,
        help="Biaya tambahan untuk jenis pengerjaan Same Day Service jika sudah dikonfirmasi secara operasional. Default 0.",
    )
    laundry_expiring_soon_days = fields.Integer(
        string="Batas Hari Segera Kedaluwarsa",
        config_parameter="laundry.expiring_soon_days",
        default=30,
        help="Batas jumlah hari tersisa sebelum tanggal kedaluwarsa untuk dikategorikan sebagai 'Segera Kedaluwarsa' (expiring_soon).",
    )
    currency_id = fields.Many2one(
        "res.currency",
        string="Mata Uang",
        default=lambda self: self.env.company.currency_id,
    )

    # -------------------------------------------------------------------------
    # Pengaturan Laporan Pemasukan Owner (Email & WhatsApp)
    # -------------------------------------------------------------------------
    laundry_income_report_enabled = fields.Boolean(
        string="Aktifkan Laporan Pemasukan Otomatis",
        config_parameter="laundry.income_report_enabled",
        default=False,
        help="Jika aktif, sistem akan mengirim laporan pemasukan secara berkala ke owner.",
    )
    laundry_income_report_frequency = fields.Selection(
        [
            ("daily", "Harian (Per Hari)"),
            ("weekly", "Mingguan (Per Minggu)"),
        ],
        string="Frekuensi Laporan",
        config_parameter="laundry.income_report_frequency",
        default="daily",
    )
    laundry_income_report_send_email = fields.Boolean(
        string="Kirim via Email",
        config_parameter="laundry.income_report_send_email",
        default=True,
    )
    laundry_income_report_send_whatsapp = fields.Boolean(
        string="Kirim via WhatsApp",
        config_parameter="laundry.income_report_send_whatsapp",
        default=True,
    )
    laundry_owner_email = fields.Char(
        string="Email Owner",
        config_parameter="laundry.owner_email",
        help="Alamat email owner penerima laporan pemasukan.",
    )
    laundry_owner_whatsapp = fields.Char(
        string="Nomor WhatsApp Owner",
        config_parameter="laundry.owner_whatsapp",
        help="Nomor WhatsApp owner penerima laporan pemasukan (misal 0813xxxx atau 62813xxxx).",
    )

    def action_send_owner_income_report_now(self):
        """Simpan pengaturan lalu kirim laporan pemasukan owner sekarang."""
        self.ensure_one()
        self.execute()
        report = self.env["laundry.income.report"].create_and_send_from_config(send_immediate=True)
        has_err = bool(report.error_message)
        return {
            "type": "ir.actions.client",
            "tag": "display_notification",
            "params": {
                "title": "Laporan Pemasukan Owner",
                "message": (
                    f"{report.name} | Email: {report.email_status} | WhatsApp: {report.whatsapp_status}"
                    + (f" ({report.error_message})" if has_err else "")
                ),
                "type": "warning" if has_err else "success",
                "sticky": False,
            },
        }
