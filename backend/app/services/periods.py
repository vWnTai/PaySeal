from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone

from fastapi import HTTPException

# Việt Nam không dùng giờ mùa hè, nên một độ lệch cố định là đủ và không phụ thuộc tzdata.
VN_TZ = timezone(timedelta(hours=7), "ICT")
MAX_PERIOD_DAYS = 366


def period_bounds(date_from: date, date_to: date) -> tuple[datetime, datetime]:
    """Từ 00:00 ngày bắt đầu đến hết ngày kết thúc (giờ Việt Nam), trả về UTC [start, end)."""
    if date_to < date_from:
        raise HTTPException(422, "date_to must not be before date_from")
    if (date_to - date_from).days >= MAX_PERIOD_DAYS:
        raise HTTPException(422, "Reporting period cannot exceed 366 days")
    start = datetime.combine(date_from, time.min, VN_TZ)
    end = datetime.combine(date_to + timedelta(days=1), time.min, VN_TZ)
    return start.astimezone(timezone.utc), end.astimezone(timezone.utc)


def as_utc(value: datetime) -> datetime:
    """SQLite trả về datetime không múi giờ; giá trị lưu luôn là UTC."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def local(value: datetime) -> datetime:
    return as_utc(value).astimezone(VN_TZ)


def money(amount_minor: int, currency: str = "VND") -> str:
    text = f"{amount_minor:,}".replace(",", ".")
    return f"{text} ₫" if currency == "VND" else f"{text} {currency}"
