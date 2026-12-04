"""Residence permit status. Dates are the ones the person entered; nothing is looked up or estimated."""

from datetime import date, timedelta

DEFAULT_RENEWAL_LEAD_DAYS = 90
EXPIRING_DAYS = 30


def default_renewal_opens(valid_until: date) -> date:
    return valid_until - timedelta(days=DEFAULT_RENEWAL_LEAD_DAYS)


def permit_status(valid_until: date, renewal_opens_on: date, issued_on: date | None, today: date) -> dict:
    days_left = (valid_until - today).days
    if days_left < 0:
        state = "expired"
    elif days_left <= EXPIRING_DAYS:
        state = "expiring"
    elif today >= renewal_opens_on:
        state = "renewal_open"
    else:
        state = "valid"
    progress = None
    if issued_on is not None and valid_until > issued_on:
        progress = round(min(1.0, max(0.0, (today - issued_on).days / (valid_until - issued_on).days)), 3)
    return {"state": state, "days_left": days_left, "progress": progress}


def permit_reminders(permits: list, today: date) -> list[dict]:
    notes = []
    for permit in permits:
        status = permit_status(permit.valid_until, permit.renewal_opens_on, permit.issued_on, today)
        if status["state"] == "renewal_open":
            title, body = "Renewal window is open", f"{permit.label}: you can renew now. It is valid until {permit.valid_until:%d %b %Y}."
        elif status["state"] == "expiring":
            title, body = "Permit expires soon", f"{permit.label}: {status['days_left']} days left, valid until {permit.valid_until:%d %b %Y}."
        elif status["state"] == "expired":
            title, body = "Permit has expired", f"{permit.label}: expired on {permit.valid_until:%d %b %Y}."
        else:
            continue
        notes.append({"kind": "permit", "title": title, "body": body, "when": today, "space_id": permit.travel_space_id})
    return notes
