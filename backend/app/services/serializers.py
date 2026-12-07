from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import Approval, Beneficiary, PaymentRequest, User
from app.services.payments import current_version


def beneficiary_dict(value: Beneficiary) -> dict:
    return {
        "id": value.id,
        "organization_id": value.organization_id,
        "name": value.name,
        "bank_code": value.bank_code,
        "account_masked": "*" * 6 + value.account_last4,
        "status": value.status.value,
        "verified_at": value.verified_at,
        "created_at": value.created_at,
    }


def payment_dict(db: Session, value: PaymentRequest) -> dict:
    version = current_version(db, value)
    approved_by = list(
        db.scalars(
            select(Approval.approver_id)
            .where(Approval.payment_request_id == value.id, Approval.decision == "APPROVED")
            .order_by(Approval.created_at)
        )
    )
    maker = db.get(User, value.maker_id)
    return {
        "id": value.id,
        "organization_id": value.organization_id,
        "status": value.status.value,
        "current_version": value.current_version,
        "invoice_reference": version.invoice_reference,
        "currency": version.currency,
        "amount_minor": version.amount_minor,
        "beneficiary_id": version.beneficiary_id,
        "beneficiary_name": version.beneficiary_name,
        "bank_code": version.bank_code,
        "account_masked": "*" * 6 + version.account_last4,
        "expires_at": version.expires_at,
        "created_at": value.created_at,
        "approvals_required": value.approvals_required,
        "approvals_completed": len(approved_by),
        "approved_by": approved_by,
        "maker_id": value.maker_id,
        "maker_name": maker.full_name if maker else None,
        "recent_mfa_required": value.recent_mfa_required,
        "public_url": f"{settings.public_verify_base_url.rstrip('/')}/{value.public_token}"
        if value.public_token
        else None,
    }
