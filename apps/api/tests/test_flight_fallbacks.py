"""Flight search widens its query when cached fares are thin."""

from datetime import date

import httpx
import pytest

from app.services import aviasales
from app.services.providers import ListingQuery

ROW = {"price": 120, "origin_airport": "LHR", "destination_airport": "IBZ", "departure_at": "2099-03-04T08:00:00+00:00", "airline": "FR", "flight_number": "1"}


def _search(monkeypatch, answers):
    calls = []

    def get(params):
        calls.append(dict(params))
        return answers(params)

    monkeypatch.setattr(aviasales.AviasalesLive, "_get", staticmethod(get))
    monkeypatch.setattr(aviasales.reference, "ensure", lambda wait=2.5: None)
    monkeypatch.setitem(aviasales.reference.airports, "LHR", {"code": "LHR", "city_code": "LON"})
    query = ListingQuery(category="flight", origin="LHR", destination="IBZ", start_date=date(2027, 6, 1), end_date=date(2027, 6, 8))
    return aviasales.AviasalesLive().search(query), calls


def test_exact_months_used_when_they_have_fares(monkeypatch):
    out, calls = _search(monkeypatch, lambda p: {"data": [ROW]})
    assert len(calls) == 1 and len(out) == 1
    assert out[0].price_label == aviasales.PRICE_LABEL
    assert "other_dates" not in out[0].details


def test_city_codes_tried_before_other_dates(monkeypatch):
    out, calls = _search(monkeypatch, lambda p: {"data": [ROW]} if p["origin"] == "LON" else {"data": []})
    assert [c["origin"] for c in calls] == ["LHR", "LHR", "LON"]
    assert calls[-1]["departure_at"] == "2027-06"
    assert out and "other_dates" not in out[0].details


def test_any_date_is_the_last_resort_and_is_labelled(monkeypatch):
    out, calls = _search(monkeypatch, lambda p: {"data": [ROW]} if "departure_at" not in p else {"data": []})
    assert len(calls) == 4 and "departure_at" not in calls[-1]
    assert out[0].price_label == aviasales.OTHER_DATES_LABEL
    assert out[0].details["other_dates"] is True


def test_nothing_anywhere_returns_empty(monkeypatch):
    out, calls = _search(monkeypatch, lambda p: {"data": []})
    assert out == [] and len(calls) == 4


def test_one_failed_step_does_not_end_the_search(monkeypatch):
    def answers(p):
        if "return_at" in p:
            raise httpx.ReadTimeout("slow")
        return {"data": [ROW]}

    out, calls = _search(monkeypatch, answers)
    assert len(calls) == 2 and len(out) == 1


def test_every_step_failing_is_an_error(monkeypatch):
    def answers(p):
        raise httpx.ReadTimeout("slow")

    with pytest.raises(httpx.HTTPError):
        _search(monkeypatch, answers)


def test_other_dates_drop_past_fares_and_put_the_nearest_first(monkeypatch):
    rows = [{**ROW, "departure_at": f"{day}T08:00:00+00:00"} for day in ("2020-06-01", "2099-12-01", "2098-01-01")]
    out, _ = _search(monkeypatch, lambda p: {"data": rows} if "departure_at" not in p else {"data": []})
    assert [x.start_at.year for x in out] == [2098, 2099]
