"""Báo cáo giao dịch chi theo kỳ: giao dịch nào, tổng giá trị, ai yêu cầu, ai phê duyệt."""

from __future__ import annotations

import hashlib
import json
import uuid
from collections import defaultdict
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Approval,
    AuditEvent,
    Organization,
    PaymentRequest,
    PaymentRequestVersion,
    User,
)
from app.services.alerts import detect_alerts, summarize

IN_PROGRESS = {"DRAFT", "PENDING_APPROVAL", "APPROVED"}
CLOSED = {"REJECTED", "REVOKED", "EXPIRED", "SUPERSEDED"}
STATUS_LABELS = {
    "DRAFT": "Bản nháp",
    "PENDING_APPROVAL": "Chờ phê duyệt",
    "APPROVED": "Đã phê duyệt",
    "SIGNED": "Đã ký",
    "REVOKED": "Đã thu hồi",
    "EXPIRED": "Hết hạn",
    "SUPERSEDED": "Đã thay thế",
    "REJECTED": "Bị từ chối",
}


def _person(users: dict[uuid.UUID, User], user_id: uuid.UUID | None) -> dict | None:
    user = users.get(user_id) if user_id else None
    return {"id": user.id, "name": user.full_name, "email": user.email} if user else None


def payment_report(db: Session, organization: Organization, start: datetime, end: datetime) -> dict:
    payments = list(
        db.scalars(
            select(PaymentRequest)
            .where(
                PaymentRequest.organization_id == organization.id,
                PaymentRequest.created_at >= start,
                PaymentRequest.created_at < end,
            )
            .order_by(PaymentRequest.created_at)
        )
    )
    ids = [p.id for p in payments]
    current = {p.id: p.current_version for p in payments}
    versions = {
        v.payment_request_id: v
        for v in db.scalars(
            select(PaymentRequestVersion).where(PaymentRequestVersion.payment_request_id.in_(ids))
        )
        if v.version == current[v.payment_request_id]
    }
    decisions: dict[uuid.UUID, list[Approval]] = defaultdict(list)
    for approval in db.scalars(
        select(Approval).where(Approval.payment_request_id.in_(ids)).order_by(Approval.created_at)
    ):
        decisions[approval.payment_request_id].append(approval)
    signers = {
        e.object_id: e.actor_id
        for e in db.scalars(
            select(AuditEvent).where(
                AuditEvent.organization_id == organization.id,
                AuditEvent.event_type == "SIGN_PAYMENT",
                AuditEvent.object_id.in_([str(i) for i in ids]),
            )
        )
    }
    user_ids = (
        {p.maker_id for p in payments}
        | {a.approver_id for items in decisions.values() for a in items}
        | {s for s in signers.values() if s}
    )
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids)))}

    rows = []
    totals = {
        key: {"count": 0, "amount_minor": 0} for key in ("all", "signed", "in_progress", "closed")
    }
    by_maker: dict[uuid.UUID, dict] = {}
    by_approver: dict[uuid.UUID, dict] = {}
    other_currency = 0
    for p in payments:
        v = versions[p.id]
        status = p.status.value
        vnd = v.amount_minor if v.currency == "VND" else 0
        other_currency += v.currency != "VND"
        bucket = (
            "signed" if status == "SIGNED" else "in_progress" if status in IN_PROGRESS else "closed"
        )
        for key in ("all", bucket):
            totals[key]["count"] += 1
            totals[key]["amount_minor"] += vnd
        maker = by_maker.setdefault(
            p.maker_id, {"person": _person(users, p.maker_id), "count": 0, "amount_minor": 0}
        )
        maker["count"] += 1
        maker["amount_minor"] += vnd
        approvals = []
        for a in decisions[p.id]:
            approvals.append(
                {
                    "person": _person(users, a.approver_id),
                    "decision": a.decision,
                    "at": a.created_at,
                }
            )
            if a.decision == "APPROVED":
                entry = by_approver.setdefault(
                    a.approver_id,
                    {"person": _person(users, a.approver_id), "count": 0, "amount_minor": 0},
                )
                entry["count"] += 1
                entry["amount_minor"] += vnd
        rows.append(
            {
                "id": p.id,
                "created_at": p.created_at,
                "invoice_reference": v.invoice_reference,
                "beneficiary_name": v.beneficiary_name,
                "bank_code": v.bank_code,
                "account_masked": "*" * 6 + v.account_last4,
                "amount_minor": v.amount_minor,
                "currency": v.currency,
                "status": status,
                "status_label": STATUS_LABELS.get(status, status),
                "maker": _person(users, p.maker_id),
                "approvals": approvals,
                "signed_by": _person(users, signers.get(str(p.id))),
                "signed_at": p.signed_at,
            }
        )

    alerts = detect_alerts(db, organization.id, start, end)
    rank = lambda item: (-item["amount_minor"], -item["count"])  # noqa: E731
    return {
        "organization": {
            "id": organization.id,
            "name": organization.name,
            "tax_id": organization.tax_id,
        },
        "period": {"start": start, "end": end},
        "totals": totals,
        "other_currency_count": other_currency,
        "by_maker": sorted(by_maker.values(), key=rank),
        "by_approver": sorted(by_approver.values(), key=rank),
        "payments": rows,
        "alerts": alerts,
        "alert_counts": summarize(alerts),
    }


def report_reference(report: dict) -> str:
    """Dấu vân tay SHA-256 của nội dung báo cáo, in trên PDF và ghi vào nhật ký kiểm toán."""
    body = json.dumps(report, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(body.encode()).hexdigest()
