from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from enum import Enum

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session


class PlanTier(str, Enum):
    FREE = "FREE"
    QUICK_PASS = "QUICK_PASS"
    LECTURE_PASS = "LECTURE_PASS"
    MASTER_PASS = "MASTER_PASS"
    WEEKLY_SCHOLAR = "WEEKLY_SCHOLAR"
    MONTHLY_PRO = "MONTHLY_PRO"


TIER_ALIASES: dict[str, PlanTier] = {
    "FREE": PlanTier.FREE,
    "ECONOMY": PlanTier.FREE,
    "ECONOMY_NOTE": PlanTier.QUICK_PASS,
    "STARTUP": PlanTier.QUICK_PASS,
    "QUICK": PlanTier.QUICK_PASS,
    "QUICK_PASS": PlanTier.QUICK_PASS,
    "PDF_PASS": PlanTier.QUICK_PASS,
    "BASIC": PlanTier.LECTURE_PASS,
    "LECTURE": PlanTier.LECTURE_PASS,
    "LECTURE_PASS": PlanTier.LECTURE_PASS,
    "STANDARD": PlanTier.WEEKLY_SCHOLAR,
    "WEEKLY": PlanTier.WEEKLY_SCHOLAR,
    "WEEKLY_SCHOLAR": PlanTier.WEEKLY_SCHOLAR,
    "PREMIUM": PlanTier.MONTHLY_PRO,
    "MONTHLY": PlanTier.MONTHLY_PRO,
    "MONTHLY_PRO": PlanTier.MONTHLY_PRO,
    "MASTER": PlanTier.MASTER_PASS,
    "MASTER_PASS": PlanTier.MASTER_PASS,
}

SIM_PRICES_KES: dict[str, int] = {
    "STATIC": 20,
    "AI": 50,
}


@dataclass(frozen=True)
class PlanLimits:
    daily_yt_seconds: int
    daily_ai_notes: int
    daily_sims: int
    daily_downloads: int
    allow_static_sim: bool
    allow_ai_sim: bool


PLAN_LIMITS: dict[PlanTier, PlanLimits] = {
    PlanTier.FREE: PlanLimits(600, 2, 0, 1, False, False),
    PlanTier.QUICK_PASS: PlanLimits(1800, 5, 0, 3, False, False),
    PlanTier.LECTURE_PASS: PlanLimits(5400, 15, 5, 10, True, False),
    PlanTier.MASTER_PASS: PlanLimits(10800, 30, 15, 25, True, True),
    PlanTier.WEEKLY_SCHOLAR: PlanLimits(14400, 40, 20, 40, True, True),
    PlanTier.MONTHLY_PRO: PlanLimits(43200, 120, 60, 150, True, True),
}


def normalize_tier(raw_tier: str | None) -> PlanTier:
    if not raw_tier:
        return PlanTier.FREE
    key = raw_tier.strip().upper()
    return TIER_ALIASES.get(key, PlanTier.FREE)


def resolve_active_tier(db: Session, user_id: str, fallback_plan: str | None = None) -> PlanTier:
    now = datetime.now(timezone.utc)
    row = db.execute(
        text(
            """
            SELECT tier
            FROM subscriptions
            WHERE user_id = :user_id
              AND status = 'ACTIVE'
              AND COALESCE(expires_at, ends_at) > :now
            ORDER BY COALESCE(expires_at, ends_at) DESC
            LIMIT 1
            """
        ),
        {"user_id": user_id, "now": now},
    ).fetchone()
    if row and row[0]:
        return normalize_tier(str(row[0]))
    return normalize_tier(fallback_plan)


def has_simulation_unlock(db: Session, *, user_id: str, sim_kind: str, resource_key: str) -> bool:
    kind = sim_kind.strip().upper()
    key = resource_key.strip().lower()
    if not key:
        return False
    row = db.execute(
        text(
            """
            SELECT 1
            FROM simulation_unlocks
            WHERE user_id = :user_id
              AND sim_kind = :sim_kind
              AND resource_key = :resource_key
            LIMIT 1
            """
        ),
        {"user_id": user_id, "sim_kind": kind, "resource_key": key},
    ).fetchone()
    return row is not None


def grant_simulation_unlock(
    db: Session,
    *,
    user_id: str,
    sim_kind: str,
    resource_key: str,
    amount_kes: int | None = None,
    payment_intent_id: str | None = None,
) -> None:
    kind = sim_kind.strip().upper()
    key = resource_key.strip().lower()
    price = amount_kes if amount_kes is not None else SIM_PRICES_KES.get(kind, 20)
    db.execute(
        text(
            """
            INSERT INTO simulation_unlocks (user_id, sim_kind, resource_key, amount_kes, payment_intent_id, created_at)
            VALUES (:user_id, :sim_kind, :resource_key, :amount_kes, :payment_intent_id, :created_at)
            ON CONFLICT (user_id, sim_kind, resource_key) DO NOTHING
            """
        ),
        {
            "user_id": user_id,
            "sim_kind": kind,
            "resource_key": key,
            "amount_kes": price,
            "payment_intent_id": payment_intent_id,
            "created_at": datetime.now(timezone.utc),
        },
    )
    db.commit()


def enforce_and_consume_quota(
    db: Session,
    *,
    user_id: str,
    action: str,
    tier: PlanTier,
    units: int = 1,
    resource_id: str | None = None,
    sim_kind: str | None = None,
    commit: bool = True,
) -> dict[str, int | str]:
    limits = PLAN_LIMITS[tier]
    window_start = datetime.now(timezone.utc) - timedelta(hours=24)

    if action in ("LAUNCH_STATIC_SIM", "GENERATE_AI_SIM"):
        kind = (sim_kind or ("AI" if action == "GENERATE_AI_SIM" else "STATIC")).upper()
        price_kes = SIM_PRICES_KES.get(kind, 20)
        plan_allows = limits.allow_ai_sim if kind == "AI" else limits.allow_static_sim
        unlocked = bool(resource_id and has_simulation_unlock(db, user_id=user_id, sim_kind=kind, resource_key=resource_id))

        if not plan_allows and not unlocked:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail={
                    "code": "SIM_PAY_PER_USE_REQUIRED",
                    "message": f"Pay KES {price_kes} to unlock this {'AI' if kind == 'AI' else 'static'} simulation.",
                    "sim_kind": kind,
                    "price_kes": price_kes,
                    "resource_key": resource_id,
                    "current_tier": tier.value,
                },
            )

    action_caps: dict[str, int] = {
        "GENERATE_YT_NOTES": limits.daily_yt_seconds,
        "GENERATE_AI_NOTES": limits.daily_ai_notes,
        "LAUNCH_STATIC_SIM": max(limits.daily_sims, 1),
        "GENERATE_AI_SIM": max(limits.daily_sims, 1),
        "DOWNLOAD_DOCUMENT": limits.daily_downloads,
    }
    cap = action_caps.get(action)
    if cap is None:
        raise HTTPException(status_code=400, detail=f"Unsupported entitlement action: {action}")

    if action not in ("LAUNCH_STATIC_SIM", "GENERATE_AI_SIM") or limits.daily_sims > 0:
        used_row = db.execute(
            text(
                """
                SELECT COALESCE(SUM(units), 0)
                FROM usage_events
                WHERE user_id = :user_id
                  AND action = :action
                  AND created_at >= :window_start
                """
            ),
            {"user_id": user_id, "action": action, "window_start": window_start},
        ).fetchone()
        used = int(used_row[0] or 0) if used_row else 0

        if action not in ("LAUNCH_STATIC_SIM", "GENERATE_AI_SIM") and used + units > cap:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail={
                    "code": "USAGE_EXCEEDED",
                    "message": f"Daily limit reached for {action}.",
                    "action": action,
                    "used": used,
                    "limit": cap,
                    "current_tier": tier.value,
                    "upgrade_url": "/pricing",
                },
            )
    else:
        used = 0

    db.execute(
        text(
            """
            INSERT INTO usage_events (user_id, action, units, resource_id, created_at)
            VALUES (:user_id, :action, :units, :resource_id, :created_at)
            """
        ),
        {
            "user_id": user_id,
            "action": action,
            "units": units,
            "resource_id": resource_id,
            "created_at": datetime.now(timezone.utc),
        },
    )
    if commit:
        db.commit()

    return {
        "tier": tier.value,
        "action": action,
        "used": used + units,
        "limit": cap,
        "remaining": max(0, cap - (used + units)),
    }


def check_entitlement_readonly(
    db: Session,
    *,
    user_id: str,
    action: str,
    tier: PlanTier,
    resource_id: str | None = None,
    sim_kind: str | None = None,
    units: int = 1,
) -> dict[str, object]:
    limits = PLAN_LIMITS[tier]
    if action in ("LAUNCH_STATIC_SIM", "GENERATE_AI_SIM"):
        kind = (sim_kind or ("AI" if action == "GENERATE_AI_SIM" else "STATIC")).upper()
        price_kes = SIM_PRICES_KES.get(kind, 20)
        plan_allows = limits.allow_ai_sim if kind == "AI" else limits.allow_static_sim
        unlocked = bool(resource_id and has_simulation_unlock(db, user_id=user_id, sim_kind=kind, resource_key=resource_id))
        return {
            "allowed": plan_allows or unlocked,
            "requires_payment": not (plan_allows or unlocked),
            "sim_kind": kind,
            "price_kes": price_kes,
            "tier": tier.value,
        }

    window_start = datetime.now(timezone.utc) - timedelta(hours=24)
    action_caps = {
        "GENERATE_YT_NOTES": limits.daily_yt_seconds,
        "GENERATE_AI_NOTES": limits.daily_ai_notes,
        "DOWNLOAD_DOCUMENT": limits.daily_downloads,
    }
    cap = action_caps.get(action, 0)
    used_row = db.execute(
        text(
            """
            SELECT COALESCE(SUM(units), 0)
            FROM usage_events
            WHERE user_id = :user_id
              AND action = :action
              AND created_at >= :window_start
            """
        ),
        {"user_id": user_id, "action": action, "window_start": window_start},
    ).fetchone()
    used = int(used_row[0] or 0) if used_row else 0
    return {
        "allowed": (used + units) <= cap,
        "tier": tier.value,
        "action": action,
        "used": used,
        "limit": cap,
    }