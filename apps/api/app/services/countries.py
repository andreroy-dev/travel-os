"""Small country facts used when starting a trip: Schengen membership and local currency."""

# Schengen area members (ISO 3166 alpha-2).
SCHENGEN = frozenset(
    "AT BE BG HR CZ DK EE FI FR DE GR HU IS IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE CH".split()
)

_EURO = "AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES".split()

CURRENCY = {
    **{code: "EUR" for code in _EURO},
    "GB": "GBP", "US": "USD", "CA": "CAD", "AU": "AUD", "NZ": "NZD", "JP": "JPY",
    "CH": "CHF", "SE": "SEK", "NO": "NOK", "DK": "DKK", "PL": "PLN", "CZ": "CZK",
    "HU": "HUF", "RO": "RON", "BG": "BGN", "IS": "ISK", "TR": "TRY", "TH": "THB",
    "ID": "IDR", "VN": "VND", "SG": "SGD", "MY": "MYR", "PH": "PHP", "IN": "INR",
    "KR": "KRW", "CN": "CNY", "HK": "HKD", "AE": "AED", "MX": "MXN", "BR": "BRL",
    "AR": "ARS", "CL": "CLP", "CO": "COP", "PE": "PEN", "ZA": "ZAR", "MA": "MAD",
    "EG": "EGP", "IL": "ILS",
}


def is_schengen(country_code: str | None) -> bool:
    return bool(country_code) and country_code.upper() in SCHENGEN


def currency_for(country_code: str | None) -> str | None:
    return CURRENCY.get(country_code.upper()) if country_code else None
