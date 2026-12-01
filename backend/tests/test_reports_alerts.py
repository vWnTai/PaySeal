import time
import uuid
from datetime import date, datetime, timedelta, timezone

import pyotp
import pytest
from app.models.entities import (
    Approval,
    AuditEvent,
    Membership,
    Organization,
    PaymentRequest,
    PaymentRequestVersion,
    PaymentStatus,
    Role,
    User,
)
from app.security.auth import create_access_token
from app.services.alerts import detect_alerts
from app.services.audit import add_audit_event
from app.services.periods import VN_TZ
from app.services.report_pdf import fonts
from sqlalchemy import select

from tests.test_operations import actors, signed_payment  # noqa: F401

# Thứ 3, 01/12/2026, 10:00 giờ Việt Nam.
NOW = datetime(2026, 12, 1, 3, 0, tzinfo=timezone.utc)
START, END = NOW - timedelta(days=7), NOW + timedelta(days=1)


@pytest.fixture()
def world(db_session):
    org = Organization(name="Alert Ltd", tax_id="ALR-001", domain="alert.test")
    db_session.add(org)
    people = {}
    for name in ("maker", "approver", "approver2"):
        user = User(email=f"{name}@alert.test", full_name=name.title(), password_hash="x")
        db_session.add(user)
        people[name] = user
    db_session.flush()
    return db_session, org, people


def make_payment(db, org, maker, *, amount=5_000_000, status=PaymentStatus.SIGNED, created=NOW):
    payment = PaymentRequest(
        organization_id=org.id, maker_id=maker.id, status=status, created_at=created
    )
    db.add(payment)
    db.flush()
    db.add(
        PaymentRequestVersion(
            payment_request_id=payment.id,
            version=1,
            invoice_reference="INV-" + uuid.uuid4().hex[:6],
            currency="VND",
            amount_minor=amount,
            beneficiary_id=uuid.uuid4(),
            beneficiary_name="Supplier",
            bank_code="VCB",
            account_ciphertext=b"x",
            account_last4="6789",
            expires_at=NOW + timedelta(days=5),
            nonce=uuid.uuid4().hex,
        )
    )
    return payment


def event(db, org_id, actor, event_type, at, object_id="x", data=None):
    item = add_audit_event(
        db,
        organization_id=org_id,
        actor_id=actor.id,
        event_type=event_type,
        object_type="payment_request",
        object_id=str(object_id),
        data=data or {},
        correlation_id="test",
    )
    item.created_at = at
    db.flush()
    return item


def approve(db, payment, approver, at):
    db.add(
        Approval(
            payment_request_id=payment.id,
            approver_id=approver.id,
            decision="APPROVED",
            created_at=at,
        )
    )
    db.flush()


def codes(db, org, now=NOW):
    db.commit()
    return [a["code"] for a in detect_alerts(db, org.id, START, END, now=now)]


def test_normal_daytime_review_raises_no_alert(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"])
    event(db, org.id, p["maker"], "SUBMIT_PAYMENT", NOW - timedelta(hours=2), payment.id)
    approve(db, payment, p["approver"], NOW - timedelta(hours=1))
    assert codes(db, org) == []


def test_fast_approval_after_submission(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"])
    event(db, org.id, p["maker"], "SUBMIT_PAYMENT", NOW - timedelta(hours=1), payment.id)
    approve(db, payment, p["approver"], NOW - timedelta(hours=1) + timedelta(seconds=20))
    assert codes(db, org) == ["FAST_APPROVAL"]


def test_off_hours_approval_is_a_warning(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"])
    late = datetime(2026, 11, 30, 23, 15, tzinfo=VN_TZ).astimezone(timezone.utc)
    event(db, org.id, p["approver"], "APPROVE_PAYMENT", late, payment.id)
    db.commit()
    alerts = detect_alerts(db, org.id, START, END, now=NOW)
    assert [(a["code"], a["severity"]) for a in alerts] == [("OFF_HOURS", "warning")]
    assert "23:15" in alerts[0]["detail"]


def test_approval_concentration_and_fixed_pair(world):
    db, org, p = world
    for hours in range(5):
        payment = make_payment(db, org, p["maker"])
        approve(db, payment, p["approver"], NOW - timedelta(hours=hours + 1))
    assert sorted(codes(db, org)) == ["APPROVER_CONCENTRATION", "FIXED_PAIR"]


def test_shared_approvals_do_not_trigger_concentration(world):
    db, org, p = world
    for hours in range(6):
        payment = make_payment(db, org, p["maker"])
        approver = p["approver"] if hours % 2 else p["approver2"]
        approve(db, payment, approver, NOW - timedelta(hours=hours + 1))
    assert codes(db, org) == []


def test_stale_pending_only_when_period_includes_now(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"], status=PaymentStatus.PENDING_APPROVAL)
    event(
        db, org.id, p["maker"], "SUBMIT_PAYMENT", NOW - timedelta(days=4), payment.id
    )  # Thứ 6, 10:00
    assert codes(db, org) == ["STALE_PENDING"]
    db.commit()
    past = detect_alerts(db, org.id, START, NOW - timedelta(days=1), now=NOW)
    assert past == []


def test_mfa_failures_before_large_approval_are_critical(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"], amount=50_000_000)
    for minutes in (30, 20, 10):
        event(db, None, p["approver"], "MFA_FAILED", NOW - timedelta(minutes=minutes))
    approve(db, payment, p["approver"], NOW - timedelta(minutes=5))
    db.commit()
    alerts = detect_alerts(db, org.id, START, END, now=NOW)
    assert [(a["code"], a["severity"]) for a in alerts] == [
        ("MFA_FAILURES_BEFORE_APPROVAL", "critical")
    ]


def test_few_mfa_failures_or_small_amount_do_not_alert(world):
    db, org, p = world
    big = make_payment(db, org, p["maker"], amount=50_000_000)
    small = make_payment(db, org, p["maker"], amount=5_000_000)
    for minutes in (30, 20):
        event(db, None, p["approver"], "MFA_FAILED", NOW - timedelta(minutes=minutes))
    approve(db, big, p["approver"], NOW - timedelta(minutes=5))
    for minutes in (19, 18, 17):
        event(db, None, p["approver2"], "MFA_FAILED", NOW - timedelta(minutes=minutes))
    approve(db, small, p["approver2"], NOW - timedelta(minutes=4))
    assert codes(db, org) == []


def test_new_approver_large_payment_is_critical(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"], amount=150_000_000)
    event(
        db,
        org.id,
        p["maker"],
        "CHANGE_MEMBER_ROLE",
        NOW - timedelta(hours=2),
        data={"user_id": str(p["approver"].id), "old_role": "VIEWER", "new_role": "APPROVER"},
    )
    approve(db, payment, p["approver"], NOW - timedelta(hours=1))
    assert codes(db, org) == ["NEW_APPROVER_LARGE_PAYMENT"]


def test_old_role_grant_does_not_alert(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"], amount=150_000_000)
    event(
        db,
        org.id,
        p["maker"],
        "ADD_MEMBER",
        NOW - timedelta(days=3),
        data={"user_id": str(p["approver"].id), "role": "APPROVER"},
    )
    approve(db, payment, p["approver"], NOW - timedelta(hours=1))
    assert codes(db, org) == []


def test_compromised_signing_key_is_critical(world):
    db, org, p = world
    event(
        db,
        org.id,
        p["maker"],
        "REVOKE_KEY",
        NOW - timedelta(hours=3),
        data={"status": "COMPROMISED"},
    )
    event(db, org.id, p["maker"], "ROTATE_KEY", NOW - timedelta(hours=4))
    db.commit()
    alerts = detect_alerts(db, org.id, START, END, now=NOW)
    assert [(a["code"], a["severity"]) for a in alerts] == [
        ("SIGNING_KEY_REVOKE", "critical"),
        ("SIGNING_KEY_ROTATE", "info"),
    ]


# --- Ghi nhật ký cho dữ liệu cảnh báo cần ----------------------------------------------------


def test_wrong_mfa_on_approval_is_audited(client, db_session, actors):  # noqa: F811
    people, _ = actors
    maker, checker = people["maker"]["headers"], people["approver"]["headers"]
    totp = pyotp.TOTP(people["approver"]["secret"])
    valid = {totp.at(time.time() + offset) for offset in (-30, 0, 30)}
    wrong = next(f"{n:06d}" for n in range(10) if f"{n:06d}" not in valid)
    beneficiary = client.post(
        "/api/v1/beneficiaries",
        headers=maker,
        json={"name": "Big", "bank_code": "VCB", "account_number": "987654321"},
    ).json()
    big = client.post(
        "/api/v1/payment-requests",
        headers=maker,
        json={
            "invoice_reference": "BIG-1",
            "amount_minor": 50_000_000,
            "currency": "VND",
            "beneficiary_id": beneficiary["id"],
            "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        },
    ).json()
    client.post(f"/api/v1/payment-requests/{big['id']}/submit", headers=maker)
    failed = client.post(
        f"/api/v1/payment-requests/{big['id']}/approve", headers=checker, json={"totp_code": wrong}
    )
    assert failed.status_code == 401
    assert failed.json() == {"detail": "Invalid MFA code"}
    logged = db_session.scalars(
        select(AuditEvent).where(AuditEvent.event_type == "MFA_FAILED")
    ).all()
    assert [e.actor_id for e in logged] == [people["approver"]["user"].id]


def test_member_role_change_is_audited(client, db_session, actors):  # noqa: F811
    people, org = actors
    member = db_session.scalar(
        select(Membership).where(Membership.user_id == people["approver"]["user"].id)
    )
    response = client.patch(
        f"/api/v1/organizations/{org.id}/members/{member.id}",
        headers=people["maker"]["headers"],
        json={"role": "VIEWER"},
    )
    assert response.status_code == 200
    logged = db_session.scalar(
        select(AuditEvent).where(AuditEvent.event_type == "CHANGE_MEMBER_ROLE")
    )
    assert logged.event_data == {
        "user_id": str(people["approver"]["user"].id),
        "old_role": "APPROVER",
        "new_role": "VIEWER",
    }


# --- Báo cáo -------------------------------------------------------------------------------


def period(day: date | None = None) -> dict[str, str]:
    day = day or datetime.now(VN_TZ).date()
    return {"date_from": day.isoformat(), "date_to": day.isoformat()}


def test_report_lists_payments_totals_and_people(client, actors):  # noqa: F811
    people, _ = actors
    signed_payment(client, actors, verified=False)
    response = client.get(
        "/api/v1/reports/payments", headers=people["approver"]["headers"], params=period()
    )
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["totals"]["all"] == {"count": 1, "amount_minor": 5_000_000}
    assert report["totals"]["signed"] == {"count": 1, "amount_minor": 5_000_000}
    row = report["payments"][0]
    assert row["maker"]["name"] == "maker"
    assert [(a["person"]["name"], a["decision"]) for a in row["approvals"]] == [
        ("approver", "APPROVED")
    ]
    assert row["signed_by"]["name"] == "approver"
    assert report["by_approver"][0]["count"] == 1

    yesterday = datetime.now(VN_TZ).date() - timedelta(days=1)
    empty = client.get(
        "/api/v1/reports/payments",
        headers=people["approver"]["headers"],
        params=period(yesterday),
    ).json()
    assert empty["totals"]["all"]["count"] == 0


def test_report_pdf_is_vietnamese_and_audited(client, db_session, actors):  # noqa: F811
    people, _ = actors
    signed_payment(client, actors, verified=False)
    response = client.get(
        "/api/v1/reports/payments/pdf", headers=people["maker"]["headers"], params=period()
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF-")
    reference = response.headers["x-report-reference"]
    logged = db_session.scalar(
        select(AuditEvent).where(AuditEvent.event_type == "EXPORT_PAYMENT_REPORT")
    )
    assert logged.event_data["reference"] == reference
    assert fonts()[0] == "PaySealSans", "fonts-dejavu-core must be installed in the image"


def test_report_is_limited_to_owner_and_approver(client, db_session, actors):  # noqa: F811
    people, org = actors
    for role in (Role.MAKER, Role.AUDITOR):
        user = User(email=f"{role.value}@ops.test", full_name=role.value, password_hash="x")
        db_session.add(user)
        db_session.flush()
        db_session.add(Membership(organization_id=org.id, user_id=user.id, role=role))
        db_session.commit()
        headers = {
            "Authorization": "Bearer " + create_access_token(user.id),
            "X-Organization-ID": str(org.id),
        }
        assert (
            client.get("/api/v1/reports/payments", headers=headers, params=period()).status_code
            == 403
        )
        assert (
            client.get("/api/v1/reports/payments/pdf", headers=headers, params=period()).status_code
            == 403
        )
        alerts = client.get("/api/v1/alerts", headers=headers)
        assert alerts.status_code == (200 if role == Role.AUDITOR else 403)
    outsider = {**people["outsider"]["headers"]}
    assert client.get(
        "/api/v1/reports/payments", headers=outsider, params=period()
    ).status_code in (
        403,
        404,
    )


def test_report_period_is_validated(client, actors):  # noqa: F811
    people, _ = actors
    headers = people["approver"]["headers"]
    backwards = {"date_from": "2026-12-10", "date_to": "2026-12-01"}
    too_long = {"date_from": "2025-01-01", "date_to": "2026-12-31"}
    assert (
        client.get("/api/v1/reports/payments", headers=headers, params=backwards).status_code == 422
    )
    assert (
        client.get("/api/v1/reports/payments", headers=headers, params=too_long).status_code == 422
    )


def test_payment_alerts_endpoint_filters_by_payment(client, actors):  # noqa: F811
    people, _ = actors
    payment = signed_payment(client, actors, verified=False)
    response = client.get(
        "/api/v1/alerts",
        headers=people["approver"]["headers"],
        params={"payment_id": payment["id"]},
    )
    assert response.status_code == 200
    assert all(a["payment_id"] == payment["id"] for a in response.json()["alerts"])


def test_off_hours_actions_on_one_payment_are_grouped(world):
    db, org, p = world
    payment = make_payment(db, org, p["maker"])
    late = datetime(2026, 11, 30, 22, 41, tzinfo=VN_TZ).astimezone(timezone.utc)
    event(db, org.id, p["maker"], "CREATE_PAYMENT", late, payment.id)
    event(db, org.id, p["maker"], "SUBMIT_PAYMENT", late + timedelta(seconds=30), payment.id)
    db.commit()
    alerts = detect_alerts(db, org.id, START, END, now=NOW)
    assert [(a["code"], a["severity"]) for a in alerts] == [("OFF_HOURS", "info")]
    assert "lập và gửi duyệt yêu cầu lúc 22:41" in alerts[0]["detail"]
