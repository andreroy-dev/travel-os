from datetime import date
from decimal import Decimal

from app.core.config import get_settings
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, ProviderRegistry, rank


class Fake:
    def __init__(self, id="fake", category="stay", regions=(), needs_key=None, items=None, boom=False):
        self.record = ProviderRecord(id=id, name=id, category=category, kind="live", regions=regions, needs_key=needs_key, cache_ttl=60)
        self.items = items or []
        self.boom = boom
        self.calls = 0

    def search(self, query):
        self.calls += 1
        if self.boom:
            raise RuntimeError("down")
        return self.items


def L(name, price, rating=None, reviews=None, provider="fake"):
    return NormalizedListing(provider=provider, external_id=name, name=name, category="stay",
                             price_amount=Decimal(price), rating=rating, review_count=reviews)


Q = ListingQuery(category="stay", query="Rome", country="IT")


def test_search_returns_ranked_listings_and_caches():
    t = [0.0]
    reg = ProviderRegistry(clock=lambda: t[0])
    fake = Fake(items=[L("A", "100", 9.0, 500), L("B", "300", 9.5, 400)])
    reg.register(fake)
    assert [x.name for x in reg.search(Q, "price")] == ["A", "B"]
    reg.search(Q)
    assert fake.calls == 1
    t[0] = 61
    reg.search(Q)
    assert fake.calls == 2


def test_rating_damped_by_review_count():
    few, many = L("few", "100", 10.0, 1), L("many", "100", 9.0, 800)
    assert rank([few, many])[0].name == "many"


def test_missing_key_disables_provider(monkeypatch):
    reg = ProviderRegistry()
    reg.register(Fake(needs_key="no_such_key_setting", items=[L("A", "1")]))
    assert reg.search(Q) == []
    assert reg.names() == []


def test_region_filter():
    reg = ProviderRegistry()
    reg.register(Fake(regions=("IN",), items=[L("A", "1")]))
    assert reg.search(Q) == []
    assert len(reg.search(ListingQuery(category="stay", query="Goa", country="IN"))) == 1


def test_failure_is_isolated():
    reg = ProviderRegistry()
    reg.register(Fake(id="bad", boom=True))
    reg.register(Fake(id="good", items=[L("A", "1")]))
    assert [x.name for x in reg.search(Q)] == ["A"]
    assert reg.errors == {"bad": "RuntimeError"}


def test_dedupe_prefers_priced():
    reg = ProviderRegistry()
    reg.register(Fake(id="x", items=[NormalizedListing(provider="x", external_id="1", name="Hotel", category="stay")]))
    reg.register(Fake(id="y", items=[L("Hotel", "90")]))
    out = reg.search(Q)
    assert len(out) == 1 and out[0].price_amount == Decimal("90")


def test_link_cards_endpoint(client_factory=None):
    from app.services.providers import registry
    import app.services.provider_links  # noqa: F401
    cards = registry.cards(ListingQuery(category="stay", query="Rome", destination="Rome", start_date=date(2027, 1, 1), end_date=date(2027, 1, 4)))
    assert {"Booking.com", "Airbnb", "Google Hotels"} <= {c["provider"] for c in cards}
    assert all(c["url"].startswith("https://") and "doesn't make the booking" in c["disclosure"] for c in cards)
    assert registry.cards(ListingQuery(category="stay", query="")) == []


def test_more_link_providers_and_region_gates():
    import app.services.provider_links  # noqa: F401
    from app.services.providers import registry
    stay = ListingQuery(category="stay", destination="Goa", query="Goa", country="IN", start_date=date(2027, 1, 1), end_date=date(2027, 1, 4))
    names = {c["provider"] for c in registry.cards(stay)}
    assert {"Agoda", "Trip.com", "Hostelworld", "MakeMyTrip", "Cleartrip"} <= names
    assert "MakeMyTrip" not in {c["provider"] for c in registry.cards(ListingQuery(**{**stay.__dict__, "country": "US"}))}
    ground = ListingQuery(category="ground", origin="Vienna", destination="Prague", start_date=date(2027, 1, 1))
    assert {c["provider"] for c in registry.cards(ground)} == {"Omio", "12Go"}
    assert {"Skyscanner", "Google Flights"} <= {c["provider"] for c in registry.cards(ListingQuery(category="flight", origin="VIE", destination="PRG"))}
    assert registry.cards(ListingQuery(category="ground", destination="Prague")) == []
