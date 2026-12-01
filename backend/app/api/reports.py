from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session

from app.api.dependencies import TenantContext, get_db, require_roles
from app.models.entities import Organization, PaymentRequest, Role
from app.services.alerts import detect_alerts, summarize
from app.services.audit import add_audit_event
from app.services.periods import VN_TZ, as_utc, period_bounds
from app.services.report_pdf import render_report_pdf
from app.services.reports import payment_report, report_reference

router = APIRouter(tags=["reports"])

REPORT_ROLES = (Role.OWNER, Role.APPROVER)
ALERT_ROLES = (Role.OWNER, Role.APPROVER, Role.AUDITOR)


def _organization(db: Session, context: TenantContext) -> Organization:
    organization = db.get(Organization, context.organization_id)
    if organization is None:
        raise HTTPException(404, "Organization not found")
    return organization


@router.get("/alerts")
def list_alerts(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    payment_id: uuid.UUID | None = Query(default=None),
    context: TenantContext = Depends(require_roles(*ALERT_ROLES)),
    db: Session = Depends(get_db),
):
    if payment_id:
        # Cảnh báo của một yêu cầu: xét từ lúc yêu cầu được tạo đến hiện tại.
        payment = db.get(PaymentRequest, payment_id)
        if payment is None or payment.organization_id != context.organization_id:
            raise HTTPException(404, "Payment request not found")
        start = as_utc(payment.created_at) - timedelta(days=1)
        end = datetime.now(timezone.utc) + timedelta(days=1)
    else:
        today = datetime.now(VN_TZ).date()
        start, end = period_bounds(date_from or today - timedelta(days=29), date_to or today)
    alerts = detect_alerts(db, context.organization_id, start, end)
    if payment_id:
        alerts = [a for a in alerts if a["payment_id"] == payment_id]
    return {"period": {"start": start, "end": end}, "counts": summarize(alerts), "alerts": alerts}


@router.get("/reports/payments")
def report_preview(
    date_from: date = Query(),
    date_to: date = Query(),
    context: TenantContext = Depends(require_roles(*REPORT_ROLES)),
    db: Session = Depends(get_db),
):
    start, end = period_bounds(date_from, date_to)
    return payment_report(db, _organization(db, context), start, end)


@router.get("/reports/payments/pdf")
def report_pdf(
    request: Request,
    date_from: date = Query(),
    date_to: date = Query(),
    context: TenantContext = Depends(require_roles(*REPORT_ROLES)),
    db: Session = Depends(get_db),
):
    start, end = period_bounds(date_from, date_to)
    report = payment_report(db, _organization(db, context), start, end)
    reference = report_reference(report)
    exported_at = datetime.now(timezone.utc)
    pdf = render_report_pdf(
        report,
        exported_by=f"{context.user.full_name} ({context.user.email})",
        exported_at=exported_at,
        reference=reference,
    )
    add_audit_event(
        db,
        organization_id=context.organization_id,
        actor_id=context.user.id,
        event_type="EXPORT_PAYMENT_REPORT",
        object_type="report",
        object_id=reference[:64],
        data={
            "date_from": date_from.isoformat(),
            "date_to": date_to.isoformat(),
            "payments": report["totals"]["all"]["count"],
            "reference": reference,
        },
        correlation_id=request.state.correlation_id,
    )
    db.commit()
    filename = f"payseal-bao-cao-{date_from:%Y%m%d}-{date_to:%Y%m%d}.pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Report-Reference": reference,
        },
    )
