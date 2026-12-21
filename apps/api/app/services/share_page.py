"""The public page for a share link, GET /c/{share_id} (share cards spec 12.1).

Server-rendered, no script, no cookies. Every value that came from a person goes through html.escape.
The stylesheet is inline and allowed by its hash in this response's own Content-Security-Policy, so the
page looks the same whether it is reached through the website's /c/* proxy or on the API host.
"""

import base64
import hashlib
from datetime import UTC
from html import escape

from app.models import User
from app.models.share_links import ShareLink
from app.services import share_links

CSS = """
:root{--paper:#F5F2EA;--card:#fff;--ink:#0F1A18;--stone:#4F5D59;--line:#E3DCCD;--teal:#1D7463;--deep:#176B61;
--sans:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
a{color:inherit}
.top{display:flex;align-items:center;justify-content:space-between;padding:14px 17px;max-width:1120px;margin:0 auto}
.brand img{height:26px;width:auto;display:block}
.ghost{font-size:15px;font-weight:600;text-decoration:none;padding:8px 14px;border-radius:999px;color:var(--deep)}
.ghost:hover{background:rgba(29,116,99,.08)}
main{max-width:1120px;margin:0 auto;padding:4px 17px 40px}
.card{margin:0}
.card img{display:block;width:100%;height:auto;border-radius:14px;box-shadow:0 2px 6px rgba(16,40,35,.06),0 18px 40px rgba(16,40,35,.16)}
.details{padding-top:22px}
.who{display:flex;align-items:center;gap:10px;margin:0 0 10px;color:var(--stone);font-size:15px}
.avatar{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;
background:var(--teal);color:#fff;font-weight:700;font-size:14px}
h1{font-size:30px;line-height:1.1;font-weight:800;letter-spacing:-.01em;margin:0 0 8px;font-stretch:87.5%}
.draft{display:inline-block;font-size:13px;font-weight:600;color:var(--stone);border:1px solid var(--line);
border-radius:999px;padding:2px 10px;margin:0 0 10px}
.stats{margin:0 0 22px;color:var(--stone)}
.make{display:inline-flex;align-items:center;gap:10px;font-weight:700;text-decoration:none;color:var(--deep);
border:1.5px solid var(--deep);border-radius:999px;padding:11px 20px}
.make:hover{background:var(--deep);color:#fff}
.mark{width:12px;height:12px;border-radius:50%;background:#F2B04E;display:inline-block}
.fine{margin:26px 0 0;font-size:13px;color:var(--stone)}
.gone{max-width:560px;margin:12vh auto 0;text-align:center}
.gone h1{margin-bottom:22px}
@media (min-width:1024px){
main.share{display:grid;grid-template-columns:454px 1fr;gap:64px;align-items:center;padding-top:32px}
.details{padding-top:0}
h1{font-size:52px}
}
""".strip()

_CSS_HASH = base64.b64encode(hashlib.sha256(CSS.encode()).digest()).decode()


def headers(max_age: int = 60) -> dict[str, str]:
    web = share_links._web()
    return {
        "Content-Security-Policy": (
            f"default-src 'none'; img-src 'self' {web}; style-src 'sha256-{_CSS_HASH}'; "
            "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        ),
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex",
        "Cache-Control": f"public, max-age={max_age}",
    }


def _head(title: str, extra: str = "") -> str:
    web = escape(share_links._web())
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<meta name="robots" content="noindex">'
        f"<title>{escape(title)}</title>"
        f'<link rel="icon" href="{web}/assets/brand/icon-64.png" type="image/png">'
        f"{extra}<style>{CSS}</style></head><body>"
    )


def _top() -> str:
    web = escape(share_links._web())
    make = escape(share_links.make_yours_url())
    return (
        f'<header class="top"><a class="brand" href="{web}/" aria-label="Vyago home">'
        f'<img src="{web}/assets/brand/lockup-light.webp" alt="Vyago" width="96" height="26"></a>'
        f'<a class="ghost" href="{make}">Get the app</a></header>'
    )


def _make_yours(href: str | None = None) -> str:
    """href: a counting redirect (/c/{id}/make) on a live card page; the plain beta link elsewhere."""
    return (f'<a class="make" href="{escape(href or share_links.make_yours_url())}">'
            '<span class="mark" aria-hidden="true"></span>Make yours</a>')


def _fine() -> str:
    web = escape(share_links._web())
    return ('<p class="fine">Vyago cards show countries and cities only, never addresses or exact places. '
            f'No account needed to view. · <a href="{web}/privacy/">Privacy</a> · '
            '<a href="mailto:support@vyago.app?subject=Report%20a%20shared%20card">Report</a></p>')


def card_page(link: ShareLink, owner: User | None) -> str:
    name = share_links.first_name(owner)
    title = share_links.og_title(link, name)
    description = share_links.og_description(link, name)
    page = share_links.page_url(link.share_id)
    og = share_links.og_url(link)
    alt = share_links.alt_text(link)
    meta = "".join(
        f'<meta property="{escape(k)}" content="{escape(v)}">'
        for k, v in (
            ("og:type", "website"), ("og:site_name", "Vyago"), ("og:title", title),
            ("og:description", description), ("og:url", page), ("og:image", og),
            ("og:image:type", "image/png"), ("og:image:width", "1200"), ("og:image:height", "630"),
            ("og:image:alt", alt),
        )
    ) + "".join(
        f'<meta name="{k}" content="{escape(v)}">'
        for k, v in (
            ("description", description), ("twitter:card", "summary_large_image"), ("twitter:title", title),
            ("twitter:description", description), ("twitter:image", og), ("twitter:image:alt", alt),
        )
    )
    created = link.created_at.replace(tzinfo=link.created_at.tzinfo or UTC)
    shared_on = f"{created.day} {share_links.MONTHS[created.month - 1][:3]} {created.year}"
    who = escape(share_links.heading(link, name))
    initial = escape(name[0].upper()) if name != share_links.NO_NAME else "V"
    draft = '<p class="draft">Draft trip</p>' if link.is_draft else ""
    stats = f'<p class="stats">{escape(link.summary)}</p>' if link.summary else ""
    return (
        _head(f"{title} · Vyago", meta) + _top()
        + '<main class="share">'
        + f'<figure class="card"><img src="{escape(share_links.image_url(link))}" alt="{escape(alt)}"></figure>'
        + '<section class="details">'
        + f'<p class="who"><span class="avatar" aria-hidden="true">{initial}</span>'
        + f'<span>{who} · shared <time datetime="{created.date().isoformat()}">{shared_on}</time></span></p>'
        + f"<h1>{escape(link.title)}</h1>{draft}{stats}{_make_yours(f"/c/{link.share_id}/make")}{_fine()}"
        + "</section></main></body></html>"
    )


def gone_page() -> str:
    return (_head("Not shared any more · Vyago") + _top()
            + '<main class="gone"><h1>This card isn\'t shared any more.</h1>' + _make_yours() + "</main></body></html>")


def missing_page() -> str:
    return (_head("Card not found · Vyago") + _top()
            + '<main class="gone"><h1>We couldn\'t find this card.</h1>' + _make_yours() + "</main></body></html>")
