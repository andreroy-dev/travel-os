"""Public share links: create, list and revoke (signed in), and the public page, JSON and images (signed out)."""

import time

from fastapi import APIRouter, File, Form, Request, Response, UploadFile
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import update

from app.api.deps import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.errors import AppError
from app.models import User
from app.models.share_links import ShareLink
from app.services import share_events, share_links, share_page

router = APIRouter()
# Mounted at the site root by app.main: /c/{share_id}, reached through the website's /c/* proxy.
page_router = APIRouter()

# Short: the same link gets a new image when the card is shared again, and a revoked link must stop showing.
IMAGE_CACHE = "public, max-age=300"
HOUR = 3600.0


def _check_create_limit(request: Request, user: User) -> None:
    limit = get_settings().rate_limit_share_links_per_hour
    limiter = request.app.state.share_link_limiter
    now = time.monotonic()
    limiter.sweep(now, HOUR)
    if not limiter.allow(f"share-links:{user.id}", limit, now, HOUR):
        raise AppError(429, "You've made a lot of share links in the last hour. Try again later.", "rate_limited")


@router.post("/share-links")
async def create_share_link(
    request: Request,
    user: CurrentUser,
    session: DbSession,
    meta: str = Form(..., max_length=4000),
    image: UploadFile = File(...),
) -> dict:
    """Upload the exported card and get its public link. The same card design reuses its link and
    replaces the image (so a confirmed draft refreshes)."""
    _check_create_limit(request, user)
    parsed = share_links.parse_meta(meta)
    raw = await image.read(share_links.MAX_IMAGE_BYTES + 1)
    link, reused = share_links.create_or_refresh(session, user, parsed, raw)
    if not reused:
        share_events.record_server("share_link_created", link.object)
    return {"shareId": link.share_id, "url": share_links.page_url(link.share_id), "reused": reused}


@router.get("/share-links")
def list_share_links(user: CurrentUser, session: DbSession) -> dict:
    return {"links": [share_links.owner_item(link) for link in share_links.active_links(session, user.id)]}


@router.delete("/share-links/{share_id}", status_code=204)
def revoke_share_link(share_id: str, user: CurrentUser, session: DbSession) -> None:
    link = share_links.find(session, share_id)
    if link is None or link.user_id != user.id:
        raise AppError(404, "Not found.")
    if link.revoked_at is not None:
        return
    keys = share_links.revoke(session, link)
    session.commit()
    share_links.delete_files(keys)
    share_events.record_server("share_link_revoked", link.object)


# ---------- public, signed out, read-only ----------

def _live(session, share_id: str):
    link = share_links.find(session, share_id)
    if link is None:
        raise AppError(404, "Not found.")
    if link.revoked_at is not None:
        raise AppError(410, "This card isn't shared any more.", "revoked")
    return link


def _count_view(session, link) -> None:
    """Access counts only: no address, agent or time of the visit is stored. Not an edit, so updated_at stays."""
    session.execute(
        update(ShareLink)
        .where(ShareLink.id == link.id)
        .values(view_count=ShareLink.view_count + 1, updated_at=ShareLink.updated_at)
    )
    session.commit()


@router.get("/public/share-links/{share_id}")
def public_share_link(share_id: str, session: DbSession, response: Response) -> dict:
    link = _live(session, share_id)
    owner = session.get(User, link.user_id)
    body = share_links.public_item(link, owner)
    _count_view(session, link)
    share_events.record_server("web_card_viewed", link.object)
    response.headers["Cache-Control"] = "public, max-age=60"
    response.headers["X-Robots-Tag"] = "noindex"
    return body


def _image(session, share_id: str, og: bool) -> Response:
    link = _live(session, share_id)
    key = link.og_key if og else link.image_key
    if not key:
        raise AppError(404, "Not found.")
    raw = share_links.read_file(key)
    return Response(
        content=raw,
        media_type="image/png" if og else link.image_type,
        headers={"Cache-Control": IMAGE_CACHE, "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/public/share-links/{share_id}/image")
def public_image(share_id: str, session: DbSession) -> Response:
    return _image(session, share_id, og=False)


@router.get("/public/share-links/{share_id}/og.png")
def public_og_image(share_id: str, session: DbSession) -> Response:
    return _image(session, share_id, og=True)


@page_router.get("/c/{share_id}", response_class=HTMLResponse, include_in_schema=False)
def public_page(share_id: str, session: DbSession) -> HTMLResponse:
    link = share_links.find(session, share_id)
    if link is None:
        return HTMLResponse(share_page.missing_page(), status_code=404, headers=share_page.headers())
    if link.revoked_at is not None:
        return HTMLResponse(share_page.gone_page(), status_code=410, headers=share_page.headers())
    owner = session.get(User, link.user_id)
    html = share_page.card_page(link, owner)
    _count_view(session, link)
    share_events.record_server("web_card_viewed", link.object)
    return HTMLResponse(html, headers=share_page.headers())


@page_router.get("/c/{share_id}/make", include_in_schema=False)
def page_make_yours(share_id: str, session: DbSession) -> RedirectResponse:
    """"Make yours" on a card page: counts the click by card type only, then goes to the beta page."""
    link = share_links.find(session, share_id)
    if link is not None:
        share_events.record_server("web_make_yours_clicked", link.object)
    return RedirectResponse(share_links.make_yours_url(), status_code=302, headers={"X-Robots-Tag": "noindex"})


@page_router.get("/c/{share_id}/image", include_in_schema=False)
def page_image(share_id: str, session: DbSession) -> Response:
    return _image(session, share_id, og=False)


@page_router.get("/c/{share_id}/og.png", include_in_schema=False)
def page_og_image(share_id: str, session: DbSession) -> Response:
    return _image(session, share_id, og=True)
