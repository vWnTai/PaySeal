"""Dựng file PDF báo cáo giao dịch chi (tiếng Việt)."""

from __future__ import annotations

import io
import logging
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.services.periods import local, money

logger = logging.getLogger("payseal")

# Font hệ thống có đủ dấu tiếng Việt (gói fonts-dejavu-core trong image backend).
FONT_DIRS = [Path("/usr/share/fonts/truetype/dejavu")]
BRAND = colors.HexColor("#126f63")
INK = colors.HexColor("#0f172a")
MUTED = colors.HexColor("#64748b")
LINE = colors.HexColor("#e2e8f0")
SOFT = colors.HexColor("#f1f5f9")
SEVERITY_LABELS = {"critical": "Nghiêm trọng", "warning": "Cảnh báo", "info": "Lưu ý"}
DECISION_LABELS = {"APPROVED": "Duyệt", "REJECTED": "Từ chối"}


@lru_cache
def fonts() -> tuple[str, str]:
    for folder in FONT_DIRS:
        regular, bold = folder / "DejaVuSans.ttf", folder / "DejaVuSans-Bold.ttf"
        if regular.exists() and bold.exists():
            pdfmetrics.registerFont(TTFont("PaySealSans", str(regular)))
            pdfmetrics.registerFont(TTFont("PaySealSans-Bold", str(bold)))
            return "PaySealSans", "PaySealSans-Bold"
    logger.warning("Vietnamese PDF font not found; falling back to Helvetica")
    return "Helvetica", "Helvetica-Bold"


def _styles() -> dict[str, ParagraphStyle]:
    regular, bold = fonts()
    base = ParagraphStyle("base", fontName=regular, fontSize=8.5, leading=11, textColor=INK)
    return {
        "base": base,
        "muted": ParagraphStyle("muted", parent=base, textColor=MUTED, fontSize=7.5, leading=9.5),
        "right": ParagraphStyle("right", parent=base, alignment=TA_RIGHT),
        "bold": ParagraphStyle("bold", parent=base, fontName=bold),
        "bold_right": ParagraphStyle("bold_right", parent=base, fontName=bold, alignment=TA_RIGHT),
        "title": ParagraphStyle("title", parent=base, fontName=bold, fontSize=18, leading=22),
        "eyebrow": ParagraphStyle(
            "eyebrow", parent=base, fontName=bold, fontSize=8, textColor=BRAND, leading=10
        ),
        "h2": ParagraphStyle(
            "h2",
            parent=base,
            fontName=bold,
            fontSize=11.5,
            leading=14,
            spaceBefore=12,
            spaceAfter=6,
        ),
        "kpi": ParagraphStyle("kpi", parent=base, fontName=bold, fontSize=13, leading=16),
    }


def _p(text: object, style: ParagraphStyle) -> Paragraph:
    return Paragraph(escape(str(text)).replace("\n", "<br/>"), style)


def _date(value: datetime) -> str:
    return f"{local(value):%d/%m/%Y}"


def _datetime(value: datetime) -> str:
    return f"{local(value):%H:%M %d/%m/%Y}"


def _grid(data: list, widths: list[float], *, header: bool = True, zebra: bool = True) -> Table:
    _, bold = fonts()
    table = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    commands = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
    ]
    if header:
        commands += [
            ("BACKGROUND", (0, 0), (-1, 0), SOFT),
            ("FONTNAME", (0, 0), (-1, 0), bold),
            ("LINEBELOW", (0, 0), (-1, 0), 0.8, MUTED),
        ]
    if zebra:
        for row in range(2 if header else 1, len(data), 2):
            commands.append(("BACKGROUND", (0, row), (-1, row), colors.HexColor("#fafbfc")))
    table.setStyle(TableStyle(commands))
    return table


def render_report_pdf(
    report: dict, *, exported_by: str, exported_at: datetime, reference: str
) -> bytes:
    s = _styles()
    regular, _ = fonts()
    page = landscape(A4)
    margin = 14 * mm
    width = page[0] - 2 * margin
    org = report["organization"]
    start = report["period"]["start"]
    last_day = report["period"]["end"] - timedelta(seconds=1)
    totals = report["totals"]

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont(regular, 7)
        canvas.setFillColor(MUTED)
        canvas.drawString(
            margin,
            8 * mm,
            f"PaySeal · Báo cáo giao dịch chi · {org['name']} · Mã tham chiếu {reference[:16]}",
        )
        canvas.drawRightString(page[0] - margin, 8 * mm, f"Trang {doc.page}")
        canvas.restoreState()

    story: list = [
        _p("PAYSEAL · BÁO CÁO", s["eyebrow"]),
        Spacer(1, 3),
        _p("Báo cáo giao dịch chi", s["title"]),
        Spacer(1, 4),
        _p(f"{org['name']} · Mã số thuế {org['tax_id'] or '—'}", s["base"]),
        Spacer(1, 8),
    ]
    meta = [
        [
            _p("Kỳ báo cáo", s["muted"]),
            _p("Thời điểm xuất", s["muted"]),
            _p("Người xuất", s["muted"]),
            _p("Mã tham chiếu (SHA-256)", s["muted"]),
        ],
        [
            _p(f"{_date(start)} – {_date(last_day)}", s["bold"]),
            _p(_datetime(exported_at), s["bold"]),
            _p(exported_by, s["bold"]),
            _p(reference, s["base"]),
        ],
    ]
    story.append(
        _grid(
            meta, [width * 0.17, width * 0.15, width * 0.2, width * 0.48], header=False, zebra=False
        )
    )

    story.append(_p("Tổng quan", s["h2"]))
    kpis = [
        ("Tổng số giao dịch", totals["all"]),
        ("Đã ký", totals["signed"]),
        ("Đang xử lý", totals["in_progress"]),
        ("Từ chối / thu hồi / hết hạn", totals["closed"]),
    ]
    story.append(
        _grid(
            [
                [_p(label, s["muted"]) for label, _ in kpis],
                [_p(money(item["amount_minor"]), s["kpi"]) for _, item in kpis],
                [_p(f"{item['count']} giao dịch", s["muted"]) for _, item in kpis],
            ],
            [width / 4] * 4,
            header=False,
            zebra=False,
        )
    )
    if report["other_currency_count"]:
        story.append(
            _p(
                f"{report['other_currency_count']} giao dịch ngoại tệ không cộng vào tổng VND.",
                s["muted"],
            )
        )

    story.append(_p("Chi tiết giao dịch", s["h2"]))
    if not report["payments"]:
        story.append(_p("Không có giao dịch nào được tạo trong kỳ.", s["muted"]))
    else:
        head = [
            "#",
            "Ngày tạo",
            "Mã hóa đơn",
            "Người thụ hưởng",
            "Số tiền",
            "Trạng thái",
            "Người yêu cầu",
            "Người phê duyệt",
            "Người ký",
        ]
        rows = [[_p(h, s["bold"]) for h in head]]
        for index, item in enumerate(report["payments"], 1):
            approvals = (
                "\n".join(
                    f"{a['person']['name'] if a['person'] else '—'} · "
                    f"{DECISION_LABELS.get(a['decision'], a['decision'])} {_datetime(a['at'])}"
                    for a in item["approvals"]
                )
                or "—"
            )
            signer = (
                f"{item['signed_by']['name']}\n{_datetime(item['signed_at'])}"
                if item["signed_by"] and item["signed_at"]
                else "—"
            )
            rows.append(
                [
                    _p(index, s["muted"]),
                    _p(_datetime(item["created_at"]), s["base"]),
                    _p(item["invoice_reference"], s["bold"]),
                    _p(
                        f"{item['beneficiary_name']}\n{item['bank_code']} · {item['account_masked']}",
                        s["base"],
                    ),
                    _p(money(item["amount_minor"], item["currency"]), s["bold_right"]),
                    _p(item["status_label"], s["base"]),
                    _p(item["maker"]["name"] if item["maker"] else "—", s["base"]),
                    _p(approvals, s["base"]),
                    _p(signer, s["base"]),
                ]
            )
        rows.append(
            [
                _p("", s["base"]),
                _p("", s["base"]),
                _p("Tổng cộng", s["bold"]),
                _p("", s["base"]),
                _p(money(totals["all"]["amount_minor"]), s["bold_right"]),
                _p(f"{totals['all']['count']} giao dịch", s["muted"]),
                "",
                "",
                "",
            ]
        )
        ratios = [0.03, 0.085, 0.125, 0.16, 0.11, 0.095, 0.1, 0.175, 0.12]
        table = _grid(rows, [width * r for r in ratios])
        table.setStyle(TableStyle([("LINEABOVE", (0, -1), (-1, -1), 0.8, MUTED)]))
        story.append(table)

    def people_table(title: str, entries: list[dict], unit: str) -> None:
        story.append(_p(title, s["h2"]))
        if not entries:
            story.append(_p("Không có dữ liệu trong kỳ.", s["muted"]))
            return
        data = [
            [
                _p("Người", s["bold"]),
                _p("Email", s["bold"]),
                _p(unit, s["bold_right"]),
                _p("Tổng giá trị", s["bold_right"]),
            ]
        ]
        for entry in entries:
            person = entry["person"] or {"name": "—", "email": "—"}
            data.append(
                [
                    _p(person["name"], s["base"]),
                    _p(person["email"], s["muted"]),
                    _p(entry["count"], s["right"]),
                    _p(money(entry["amount_minor"]), s["bold_right"]),
                ]
            )
        table = _grid(data, [width * 0.3, width * 0.35, width * 0.15, width * 0.2])
        # Giữ tiêu đề đi cùng bảng, không để tiêu đề nằm lẻ cuối trang.
        story.append(KeepTogether([story.pop(), table]))

    people_table("Theo người yêu cầu", report["by_maker"], "Số yêu cầu")
    people_table("Theo người phê duyệt", report["by_approver"], "Số lượt duyệt")

    story.append(_p("Cảnh báo trong kỳ", s["h2"]))
    counts = report["alert_counts"]
    story.append(
        _p(
            f"{counts['critical']} nghiêm trọng · {counts['warning']} cảnh báo · {counts['info']} lưu ý. "
            "Cảnh báo là dấu hiệu cần xem lại, không phải kết luận vi phạm.",
            s["muted"],
        )
    )
    if report["alerts"]:
        data = [
            [
                _p("Mức", s["bold"]),
                _p("Thời điểm", s["bold"]),
                _p("Cảnh báo", s["bold"]),
                _p("Chi tiết", s["bold"]),
            ]
        ]
        for alert in report["alerts"][:50]:
            data.append(
                [
                    _p(SEVERITY_LABELS[alert["severity"]], s["bold"]),
                    _p(_datetime(alert["occurred_at"]), s["base"]),
                    _p(
                        alert["title"]
                        + (f"\n{alert['invoice_reference']}" if alert["invoice_reference"] else ""),
                        s["base"],
                    ),
                    _p(alert["detail"], s["base"]),
                ]
            )
        story.append(_grid(data, [width * 0.11, width * 0.13, width * 0.22, width * 0.54]))
        if len(report["alerts"]) > 50:
            story.append(_p(f"Chỉ hiển thị 50/{len(report['alerts'])} cảnh báo.", s["muted"]))

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=page,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=16 * mm,
        title="Báo cáo giao dịch chi",
        author="PaySeal",
        subject=f"{org['name']} {_date(start)} - {_date(last_day)}",
    )
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()
