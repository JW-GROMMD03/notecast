from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.entitlements import PlanTier, normalize_tier

router = APIRouter(prefix="/payments", tags=["payments"])

TERMINAL_STATUSES = {"COMPLETED", "CANCELLED", "FAILED"}


def get_db_session() -> Session:  # Replace with your actual app.db.get_db dependency
    raise NotImplementedError("Bind app.db.get_db in your router include.")


def apply_mpesa_outcome_idempotent(
    db: Session,
    *,
    checkout_request_id: str,
    result_code: int,
    result_desc: str,
    raw_payload: dict[str, Any],
    receipt_number: str | None = None,
) -> dict[str, Any]:
    """
    Persists payment outcome in Postgres (shared across Render workers) and
    grants subscription entitlement at most once per CheckoutRequestID.
    """
    row = db.execute(
        text(
            """
            SELECT id, user_id, tier, duration_days, status, entitlement_granted
            FROM payment_intents
            WHERE checkout_request_id = :cid
            FOR UPDATE
            """
        ),
        {"cid": checkout_request_id},
    ).fetchone()

    if not row:
        return {"status": "NOT_FOUND", "checkout_request_id": checkout_request_id}

    intent_id, user_id, raw_tier, duration_days, current_status, granted = row
    if current_status in TERMINAL_STATUSES and granted:
        return {"status": current_status, "idempotent_replay": True}

    now = datetime.now(timezone.utc)
    if result_code == 0:
        new_status = "COMPLETED"
        tier: PlanTier = normalize_tier(raw_tier)
        expires_at = now.replace(microsecond=0)
        from datetime import timedelta

        expires_at = now + timedelta(days=int(duration_days or 7))

        if not granted:
            db.execute(
                text(
                    """
                    INSERT INTO subscriptions (user_id, tier, status, starts_at, expires_at, ends_at, source_intent_id)
                    VALUES (:user_id, :tier, 'ACTIVE', :now, :expires_at, :expires_at, :intent_id)
                    """
                ),
                {
                    "user_id": user_id,
                    "tier": tier.value,
                    "now": now,
                    "expires_at": expires_at,
                    "intent_id": intent_id,
                },
            )
            db.execute(
                text("UPDATE users SET plan = :plan WHERE id = :user_id"),
                {"plan": tier.value, "user_id": user_id},
            )
            granted = True
    elif result_code == 1032:
        new_status = "CANCELLED"
    else:
        new_status = "FAILED"

    db.execute(
        text(
            """
            UPDATE payment_intents
            SET status = :status,
                result_code = :result_code,
                result_desc = :result_desc,
                mpesa_receipt = COALESCE(:receipt, mpesa_receipt),
                entitlement_granted = :granted,
                raw_callback = :raw_payload,
                updated_at = :now
            WHERE id = :intent_id
            """
        ),
        {
            "status": new_status,
            "result_code": result_code,
            "result_desc": result_desc,
            "receipt": receipt_number,
            "granted": bool(granted),
            "raw_payload": json.dumps(raw_payload),
            "now": now,
            "intent_id": intent_id,
        },
    )
    db.commit()
    return {"status": new_status, "checkout_request_id": checkout_request_id}


@router.post("/mpesa/callback")
async def mpesa_callback(request: Request, db: Session = Depends(get_db_session)) -> dict[str, Any]:
    payload = await request.json()
    stk = (payload.get("Body") or {}).get("stkCallback") or {}
    checkout_id = stk.get("CheckoutRequestID")
    if not checkout_id:
        raise HTTPException(status_code=400, detail="Missing CheckoutRequestID")

    result_code = int(stk.get("ResultCode", 1))
    result_desc = str(stk.get("ResultDesc", ""))

    receipt = None
    items = ((stk.get("CallbackMetadata") or {}).get("Item")) or []
    for item in items:
        if item.get("Name") == "MpesaReceiptNumber":
            receipt = item.get("Value")

    outcome = apply_mpesa_outcome_idempotent(
        db,
        checkout_request_id=checkout_id,
        result_code=result_code,
        result_desc=result_desc,
        raw_payload=payload,
        receipt_number=receipt,
    )
    # Always return 200 quickly to Safaricom so retries don't storm the worker.
    return {"ResultCode": 0, "ResultDesc": "Accepted", "data": outcome}