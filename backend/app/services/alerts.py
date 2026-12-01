"""Phát hiện dấu hiệu bất thường trong quy trình duyệt chi (nhóm C) và bảo mật tài khoản (nhóm D).

Cảnh báo được tính lại từ dữ liệu sẵn có (yêu cầu, lượt duyệt, nhật ký kiểm toán) mỗi lần truy vấn,
nên không cần bảng riêng và luôn khớp với nhật ký. Cảnh báo chỉ để người dùng chú ý,
không chặn thao tác nào.
"""

from __future__ import annotations

import uuid
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Approval,
    AuditEvent,
    PaymentRequest,
    PaymentRequestVersion,
    PaymentStatus,
    User,
)
from app.services.periods import as_utc, local, money

# Ngưỡng phát hiện. Chỉnh ở đây, không rải trong code.
FAST_APPROVAL_SECONDS = 60
WORK_START_HOUR, WORK_END_HOUR = 7, 20  # giờ Việt Nam, Thứ 2 – Thứ 6
STALE_PENDING = timedelta(hours=48)
EXPIRING_SOON = timedelta(hours=24)
CONCENTRATION_MIN_APPROVALS = 5
APPROVER_SHARE_LIMIT = 0.9
PAIR_SHARE_LIMIT = 0.8
LARGE_AMOUNT = 10_000_000  # từ Mức 2 trở lên (backend/app/services/policy.py)
MFA_FAILURE_LIMIT = 3
SECURITY_LOOKBACK = timedelta(hours=24)
APPROVING_ROLES = {"OWNER", "APPROVER"}

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}
ROLE_LABELS = {"OWNER": "Chủ doanh nghiệp", "APPROVER": "Người duyệt"}
ACTION_VERBS = {
    "CREATE_PAYMENT": "lập",
    "SUBMIT_PAYMENT": "gửi duyệt",
    "APPROVE_PAYMENT": "duyệt",
    "SIGN_PAYMENT": "ký",
}
WEEKDAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]


@dataclass
class Alert:
    code: str
    group: str  # PROCESS (nhóm C) | SECURITY (nhóm D)
    severity: str  # critical | warning | info
    title: str
    detail: str
    occurred_at: datetime
    payment_id: uuid.UUID | None = None
    invoice_reference: str | None = None
    user_id: uuid.UUID | None = None
    user_name: str | None = None
    key: str = ""

    def as_dict(self) -> dict:
        return {
            "id": f"{self.code}:{self.key or self.payment_id or self.user_id}",
            "code": self.code,
            "group": self.group,
            "severity": self.severity,
            "title": self.title,
            "detail": self.detail,
            "occurred_at": self.occurred_at,
            "payment_id": self.payment_id,
            "invoice_reference": self.invoice_reference,
            "user_id": self.user_id,
            "user_name": self.user_name,
        }


def _when(value: datetime) -> str:
    moment = local(value)
    return f"{moment:%H:%M} {WEEKDAYS[moment.weekday()]} {moment:%d/%m/%Y}"


def _duration(delta: timedelta) -> str:
    minutes = int(delta.total_seconds() // 60)
    return f"{minutes} phút" if minutes < 120 else f"{minutes // 60} giờ"


def is_off_hours(value: datetime) -> bool:
    moment = local(value)
    return moment.weekday() >= 5 or not (WORK_START_HOUR <= moment.hour < WORK_END_HOUR)


def detect_alerts(
    db: Session,
    organization_id: uuid.UUID,
    start: datetime,
    end: datetime,
    now: datetime | None = None,
) -> list[dict]:
    """Cảnh báo phát sinh trong khoảng [start, end) (UTC)."""
    now = now or datetime.now(timezone.utc)
    alerts: list[Alert] = []

    payments = {
        p.id: p
        for p in db.scalars(
            select(PaymentRequest).where(PaymentRequest.organization_id == organization_id)
        )
    }
    versions = {
        v.payment_request_id: v
        for v in db.scalars(
            select(PaymentRequestVersion).where(
                PaymentRequestVersion.payment_request_id.in_(list(payments))
            )
        )
        if v.version == payments[v.payment_request_id].current_version
    }

    def amount(payment_id: uuid.UUID) -> int:
        version = versions.get(payment_id)
        return version.amount_minor if version and version.currency == "VND" else 0

    def invoice(payment_id: uuid.UUID) -> str | None:
        version = versions.get(payment_id)
        return version.invoice_reference if version else None

    approvals = [
        a
        for a in db.scalars(
            select(Approval)
            .where(
                Approval.payment_request_id.in_(list(payments)),
                Approval.decision == "APPROVED",
                Approval.created_at >= start,
                Approval.created_at < end,
            )
            .order_by(Approval.created_at)
        )
    ]
    org_events = list(
        db.scalars(
            select(AuditEvent)
            .where(
                AuditEvent.organization_id == organization_id,
                AuditEvent.created_at >= start - SECURITY_LOOKBACK,
                AuditEvent.created_at < end,
            )
            .order_by(AuditEvent.created_at)
        )
    )
    submitted_at = {
        uuid.UUID(e.object_id): as_utc(e.created_at)
        for e in db.scalars(
            select(AuditEvent).where(
                AuditEvent.organization_id == organization_id,
                AuditEvent.event_type == "SUBMIT_PAYMENT",
            )
        )
    }
    approver_ids = {a.approver_id for a in approvals}
    mfa_failures = list(
        db.scalars(
            select(AuditEvent).where(
                AuditEvent.event_type == "MFA_FAILED",
                AuditEvent.actor_id.in_(approver_ids),
                AuditEvent.created_at >= start - SECURITY_LOOKBACK,
                AuditEvent.created_at < end,
            )
        )
    )
    user_ids = (
        approver_ids
        | {p.maker_id for p in payments.values()}
        | {e.actor_id for e in org_events if e.actor_id}
    )
    names = {u.id: u.full_name for u in db.scalars(select(User).where(User.id.in_(user_ids)))}

    def in_period(value: datetime) -> bool:
        return start <= as_utc(value) < end

    # C1. Duyệt quá nhanh sau khi gửi.
    for a in approvals:
        submitted = submitted_at.get(a.payment_request_id)
        if submitted is None:
            continue
        seconds = (as_utc(a.created_at) - submitted).total_seconds()
        if 0 <= seconds < FAST_APPROVAL_SECONDS:
            alerts.append(
                Alert(
                    code="FAST_APPROVAL",
                    group="PROCESS",
                    severity="warning",
                    title="Duyệt quá nhanh",
                    detail=(
                        f"{names.get(a.approver_id, 'Người duyệt')} duyệt {int(seconds)} giây sau khi "
                        "yêu cầu được gửi, quá ngắn để đối chiếu hóa đơn và người nhận."
                    ),
                    occurred_at=a.created_at,
                    payment_id=a.payment_request_id,
                    invoice_reference=invoice(a.payment_request_id),
                    user_id=a.approver_id,
                    user_name=names.get(a.approver_id),
                    key=str(a.id),
                )
            )

    # C2, C3. Quyền duyệt tập trung vào một người hoặc một cặp lập – duyệt.
    if len(approvals) >= CONCENTRATION_MIN_APPROVALS:
        total = len(approvals)
        latest = approvals[-1].created_at
        approver, count = Counter(a.approver_id for a in approvals).most_common(1)[0]
        if count / total >= APPROVER_SHARE_LIMIT:
            alerts.append(
                Alert(
                    code="APPROVER_CONCENTRATION",
                    group="PROCESS",
                    severity="warning",
                    title="Một người duyệt gần như toàn bộ",
                    detail=(
                        f"{names.get(approver, 'Một người')} duyệt {count}/{total} yêu cầu "
                        f"({round(count / total * 100)}%) trong kỳ. Kiểm soát bốn mắt đang phụ "
                        "thuộc vào một người."
                    ),
                    occurred_at=latest,
                    user_id=approver,
                    user_name=names.get(approver),
                    key=str(approver),
                )
            )
        pairs = Counter((payments[a.payment_request_id].maker_id, a.approver_id) for a in approvals)
        (maker, pair_approver), count = pairs.most_common(1)[0]
        if count / total >= PAIR_SHARE_LIMIT:
            alerts.append(
                Alert(
                    code="FIXED_PAIR",
                    group="PROCESS",
                    severity="warning",
                    title="Cặp lập – duyệt lặp lại",
                    detail=(
                        f"{names.get(maker, 'Một người')} lập và {names.get(pair_approver, 'một người')} "
                        f"duyệt {count}/{total} yêu cầu ({round(count / total * 100)}%) trong kỳ. "
                        "Nên luân phiên người duyệt để giảm rủi ro thông đồng."
                    ),
                    occurred_at=latest,
                    user_id=pair_approver,
                    user_name=names.get(pair_approver),
                    key=f"{maker}:{pair_approver}",
                )
            )

    # C4. Thao tác ngoài giờ làm việc. Gộp các thao tác của cùng một người trên cùng một
    # yêu cầu (ví dụ "lập và gửi duyệt") để không nhân đôi cảnh báo.
    off_hours: dict[tuple[uuid.UUID, uuid.UUID | None], list[AuditEvent]] = {}
    for e in org_events:
        if e.event_type not in ACTION_VERBS or not in_period(e.created_at):
            continue
        if is_off_hours(as_utc(e.created_at)):
            off_hours.setdefault((uuid.UUID(e.object_id), e.actor_id), []).append(e)
    for (payment_id, actor_id), events in off_hours.items():
        verbs = list(dict.fromkeys(ACTION_VERBS[e.event_type] for e in events))
        decisive = any(e.event_type in {"APPROVE_PAYMENT", "SIGN_PAYMENT"} for e in events)
        alerts.append(
            Alert(
                code="OFF_HOURS",
                group="PROCESS",
                severity="warning" if decisive else "info",
                title="Thao tác ngoài giờ làm việc",
                detail=(
                    f"{names.get(actor_id, 'Một người')} {' và '.join(verbs)} yêu cầu "
                    f"lúc {_when(events[0].created_at)}."
                ),
                occurred_at=events[0].created_at,
                payment_id=payment_id,
                invoice_reference=invoice(payment_id),
                user_id=actor_id,
                user_name=names.get(actor_id),
                key=f"{payment_id}:{actor_id}",
            )
        )

    # C5. Tồn đọng: chỉ có nghĩa khi kỳ xem bao gồm hiện tại.
    if end > now:
        for p in payments.values():
            if p.status == PaymentStatus.PENDING_APPROVAL:
                since = submitted_at.get(p.id, as_utc(p.updated_at))
                if now - since >= STALE_PENDING:
                    alerts.append(
                        Alert(
                            code="STALE_PENDING",
                            group="PROCESS",
                            severity="info",
                            title="Chờ duyệt quá lâu",
                            detail=f"Yêu cầu đã chờ duyệt {_duration(now - since)}.",
                            occurred_at=since,
                            payment_id=p.id,
                            invoice_reference=invoice(p.id),
                            key=str(p.id),
                        )
                    )
            version = versions.get(p.id)
            if p.status == PaymentStatus.SIGNED and version:
                remaining = as_utc(version.expires_at) - now
                if timedelta(0) < remaining <= EXPIRING_SOON:
                    alerts.append(
                        Alert(
                            code="EXPIRING_SOON",
                            group="PROCESS",
                            severity="info",
                            title="Chứng từ sắp hết hạn",
                            detail=(
                                "Chứng từ đã ký hết hiệu lực lúc "
                                f"{_when(version.expires_at)} (còn {_duration(remaining)})."
                            ),
                            occurred_at=now,
                            payment_id=p.id,
                            invoice_reference=invoice(p.id),
                            key=str(p.id),
                        )
                    )

    # D1. Sai MFA nhiều lần rồi duyệt lệnh lớn.
    for a in approvals:
        value = amount(a.payment_request_id)
        if value < LARGE_AMOUNT:
            continue
        approved_at = as_utc(a.created_at)
        failures = [
            f
            for f in mfa_failures
            if f.actor_id == a.approver_id
            and approved_at - SECURITY_LOOKBACK <= as_utc(f.created_at) <= approved_at
        ]
        if len(failures) >= MFA_FAILURE_LIMIT:
            alerts.append(
                Alert(
                    code="MFA_FAILURES_BEFORE_APPROVAL",
                    group="SECURITY",
                    severity="critical",
                    title="Sai MFA nhiều lần trước khi duyệt",
                    detail=(
                        f"{names.get(a.approver_id, 'Người duyệt')} nhập sai mã MFA {len(failures)} lần "
                        f"trong 24 giờ trước khi duyệt khoản {money(value)}. Cần xác nhận lại "
                        "tài khoản không bị người khác sử dụng."
                    ),
                    occurred_at=a.created_at,
                    payment_id=a.payment_request_id,
                    invoice_reference=invoice(a.payment_request_id),
                    user_id=a.approver_id,
                    user_name=names.get(a.approver_id),
                    key=str(a.id),
                )
            )

    # D2. Vừa được cấp quyền duyệt rồi duyệt lệnh lớn.
    grants = []
    for e in org_events:
        data = e.event_data or {}
        if e.event_type == "ADD_MEMBER" and data.get("role") in APPROVING_ROLES:
            grants.append((e, data.get("user_id"), data["role"]))
        elif (
            e.event_type == "CHANGE_MEMBER_ROLE"
            and data.get("new_role") in APPROVING_ROLES
            and data.get("old_role") not in APPROVING_ROLES
        ):
            grants.append((e, data.get("user_id"), data["new_role"]))
    for a in approvals:
        value = amount(a.payment_request_id)
        if value < LARGE_AMOUNT:
            continue
        approved_at = as_utc(a.created_at)
        for event, user_id, role in grants:
            granted_at = as_utc(event.created_at)
            if user_id == str(a.approver_id) and timedelta(0) <= approved_at - granted_at <= (
                SECURITY_LOOKBACK
            ):
                alerts.append(
                    Alert(
                        code="NEW_APPROVER_LARGE_PAYMENT",
                        group="SECURITY",
                        severity="critical",
                        title="Vừa được cấp quyền đã duyệt khoản lớn",
                        detail=(
                            f"{names.get(a.approver_id, 'Một người')} được cấp quyền "
                            f"{ROLE_LABELS.get(role, role)} lúc {_when(event.created_at)} và duyệt "
                            f"khoản {money(value)} chỉ {_duration(approved_at - granted_at)} sau đó."
                        ),
                        occurred_at=a.created_at,
                        payment_id=a.payment_request_id,
                        invoice_reference=invoice(a.payment_request_id),
                        user_id=a.approver_id,
                        user_name=names.get(a.approver_id),
                        key=str(a.id),
                    )
                )
                break

    # D3. Thay đổi khóa ký của tổ chức.
    for e in org_events:
        if not in_period(e.created_at):
            continue
        data = e.event_data or {}
        if e.event_type == "ROTATE_KEY":
            severity, title, text = "info", "Xoay vòng khóa ký", "đã xoay vòng khóa ký của tổ chức"
        elif e.event_type == "REVOKE_KEY" and data.get("status") == "COMPROMISED":
            severity, title, text = (
                "critical",
                "Khóa ký bị đánh dấu lộ",
                "đánh dấu khóa ký là đã bị lộ. Chứng từ ký sau thời điểm lộ không còn đáng tin",
            )
        elif e.event_type == "REVOKE_KEY":
            severity, title, text = "warning", "Khóa ký bị thu hồi", "đã thu hồi một khóa ký"
        else:
            continue
        alerts.append(
            Alert(
                code="SIGNING_KEY_" + e.event_type.removesuffix("_KEY"),
                group="SECURITY",
                severity=severity,
                title=title,
                detail=f"{names.get(e.actor_id, 'Chủ doanh nghiệp')} {text} lúc {_when(e.created_at)}.",
                occurred_at=e.created_at,
                user_id=e.actor_id,
                user_name=names.get(e.actor_id),
                key=str(e.id),
            )
        )

    alerts.sort(key=lambda a: as_utc(a.occurred_at), reverse=True)
    alerts.sort(key=lambda a: SEVERITY_ORDER[a.severity])
    return [a.as_dict() for a in alerts]


def summarize(alerts: list[dict]) -> dict[str, int]:
    counts = Counter(a["severity"] for a in alerts)
    return {severity: counts.get(severity, 0) for severity in SEVERITY_ORDER}
