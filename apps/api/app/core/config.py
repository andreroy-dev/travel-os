from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Pasted dashboard values often carry a stray space or newline; Google then rejects the client ID.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", str_strip_whitespace=True)

    environment: str = "development"
    database_url: str = "sqlite:///./travelos.db"
    jwt_secret: str = "dev-only-change-me"
    jwt_ttl_days: int = 30
    token_encryption_key: str | None = None
    cors_origins: str = "*"

    supabase_jwt_secret: str | None = None
    supabase_url: str | None = None
    # Dev email-only sign-in. Turned off automatically in production.
    dev_login_enabled: bool = True
    # Forwarding import. Both must be set before the app shows a forwarding address:
    # the domain must receive mail through an inbound provider that posts to
    # /api/v1/emails/inbound with the X-Inbound-Secret header.
    # Affiliate IDs for provider search links (optional; disclosed in the app).
    booking_affiliate_id: str | None = None
    inbound_email_domain: str | None = None
    inbound_email_secret: str | None = None
    # Optional: the authserv-id the receiving provider writes in Authentication-Results
    # (e.g. "mx.cloudflare.net"). When set, only that header's verdicts are trusted.
    inbound_authserv_id: str | None = None

    google_client_id: str | None = None
    google_client_secret: str | None = None
    google_redirect_uri: str = "http://localhost:8000/api/v1/integrations/gmail/callback"

    # Viator Partner API key (affiliate). The live activity provider stays off while empty.
    viator_api_key: str | None = None
    viator_base_url: str = "https://api.viator.com/partner"
    # LiteAPI (stays, live rates; booking hands off to the hosted page). Off while empty.
    liteapi_api_key: str | None = None
    liteapi_base_url: str = "https://api.liteapi.travel/v3.0"
    # Optional white-label booking domain from the LiteAPI dashboard, e.g. "trips.example.com".
    liteapi_booking_domain: str | None = None
    # Travelpayouts: the API token turns on Aviasales flight prices (cached fares, shown as
    # "Recent price, check live"); the marker tags every affiliate link. TRS is the project id.
    travelpayouts_token: str | None = None
    travelpayouts_marker: str | None = None
    travelpayouts_trs: str | None = None
    # Travelpayouts programme ids (the "p" value in a tp.media link), one per partner.
    # A partner whose id is empty keeps its plain link.
    tp_program_booking: str | None = None
    tp_program_agoda: str | None = None
    tp_program_trip_com: str | None = None
    tp_program_hostelworld: str | None = None
    tp_program_omio: str | None = None
    tp_program_12go: str | None = None
    tp_program_getyourguide: str | None = None
    tp_program_klook: str | None = None
    # Google Places API (New) for places and restaurants, and Google place photos. Off unless
    # google_places_enabled is true AND the key is set, so a stray key never runs up a Google bill.
    google_places_api_key: str | None = None
    google_places_enabled: bool = False
    # Apple Maps Server API place search (free up to 25k calls a day). Off until all three are set.
    # The private key is the .p8 file's contents; set it only in the host's environment.
    apple_maps_team_id: str | None = None
    apple_maps_key_id: str | None = None
    apple_maps_private_key: str | None = None
    # Place photos at $0 (docs/DISCOVER_COSTS.md 4.3): monthly caps kept 10% under Google's
    # free allowance (Place Photos 1,000, Text Search Pro 5,000). The server stops calling
    # Google once a cap is reached.
    google_photos_monthly_cap: int = 900
    google_photo_lookups_monthly_cap: int = 4500
    google_photos_per_place: int = 4
    # Maps Embed API key (free, unlimited) for in-app Street View. It reaches the phone inside
    # the embed URL, so restrict it to the Maps Embed API only. Off while empty.
    google_maps_embed_key: str | None = None
    # Price watch: how often (minutes) a price saved on a trip is checked again, and the
    # smallest change (percent) that is worth telling the group about.
    price_watch_minutes: int = 60
    price_watch_min_change_pct: float = 1.0
    # Per-provider time limit for one search, in seconds.
    provider_timeout_seconds: float = 10.0

    openai_api_key: str | None = None
    openai_model: str = "gpt-4o-mini"
    # Free-plan limits are sized so one free person costs at most about $0.03 a month in the worst
    # case: $0.015 of model spend plus 1 GB of stored originals (1 GB at $0.015 per GB-month).
    ai_daily_request_limit: int = 8
    # Model gateway (PRD v4 A8): per-user monthly request cap, per-user monthly spend cap
    # in US dollars, a global kill switch, an optional fallback model, and price overrides
    # (US dollars per million tokens) for models missing from the built-in table.
    ai_monthly_request_limit: int = 40
    # Free-plan itinerary drafts per month (the planner's draft call). Premium is unlimited.
    free_monthly_drafts: int = 3
    ai_monthly_spend_cap_usd: float = 0.015
    ai_kill_switch: bool = False
    # Global ceilings across every user, in US dollars. When today's (or this month's) total model
    # spend reaches one, all AI calls stop with a 429 until the window rolls over, the same as the
    # kill switch but automatic. 0 turns a ceiling off. Sized for launch: raise them as usage grows.
    ai_global_daily_spend_cap_usd: float = 5.0
    ai_global_monthly_spend_cap_usd: float = 15.0
    # HTTP rate limits (requests per minute) kept in memory per server process.
    # Per client address, per signed-in token, and a tighter one for routes that call paid
    # outside services (AI, Discover search, link previews). 0 turns a limit off.
    rate_limit_ip_per_minute: int = 240
    rate_limit_user_per_minute: int = 120
    rate_limit_costly_per_minute: int = 20
    # Photo and file routes (thumbnails, uploads, place photos) per signed-in token, instead of the two above.
    rate_limit_media_per_minute: int = 600
    # Public share links: new links (or refreshes) per signed-in person per hour, and public page,
    # JSON and image requests per client address per minute. 0 turns a limit off.
    rate_limit_share_links_per_hour: int = 30
    rate_limit_public_share_per_minute: int = 120
    # Share card analytics batches (POST /share-cards/events) per signed-in person per minute. 0 turns it off.
    rate_limit_share_events_per_minute: int = 30
    # The public website (Cloudflare Workers static assets). Share links are {public_web_url}/c/{share_id}.
    public_web_url: str = "https://vyago.app"
    # Where "Make yours" on a shared card page goes. Empty: the website's beta section.
    share_make_yours_url: str | None = None
    sentry_dsn: str | None = None
    ai_fallback_model: str | None = None
    ai_price_input_per_m: float | None = None
    ai_price_output_per_m: float | None = None
    # Anthropic route. When anthropic_api_key is set it serves every plan (free included) and the
    # OpenAI-style routes below become the fallback. Prices are US dollars per million tokens,
    # checked 2026-12-21 for Claude Haiku 5.5 (prompts of 100K tokens or fewer); cache reads cost
    # 0.1x input and 5-minute cache writes 1.25x input.
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-haiku-5-5"
    anthropic_price_input_per_m: float = 0.10
    anthropic_price_output_per_m: float = 0.50
    anthropic_max_tokens: int = 1500
    # Effort for Haiku 5.5's adaptive thinking (low | medium | high). Low keeps output tokens cheap.
    anthropic_effort: str = "low"
    # Base URL of the main model vendor (OpenAI, or any service with the same /chat/completions API).
    openai_base_url: str = "https://api.openai.com/v1"
    # Free-plan model route: an open-weights model on a hosted provider (Groq, Together, Fireworks,
    # DeepInfra, OpenRouter...). When free_ai_api_key is set, free users are served only by this
    # route and never fall back to the paid vendor: if it is down they get the rules-based answer.
    # Set the prices (US dollars per million tokens) so the spend cap counts correctly; an
    # unpriced model is costed at the high default and the cap would stop it after a few calls.
    free_ai_api_key: str | None = None
    free_ai_base_url: str = "https://api.groq.com/openai/v1"
    # Defaults match Groq's published price for gpt-oss-20b (checked 2026-12-15); override all three
    # together if you change the model. The fallback has no default because it has its own price.
    free_ai_model: str | None = "openai/gpt-oss-20b"
    free_ai_fallback_model: str | None = None
    free_ai_price_input_per_m: float | None = 0.17
    free_ai_price_output_per_m: float | None = 0.36
    # Price of the fallback model, if it differs from the main one. Unset: the main model's price is used.
    free_ai_fallback_price_input_per_m: float | None = None
    free_ai_fallback_price_output_per_m: float | None = None

    # Plans (PRD v4 A11). Free limits are the settings above; premium limits are these.
    # The webhook (and the cost view) are off until a secret is set; a payment provider such as
    # RevenueCat calls the webhook with it after a purchase.
    plan_webhook_secret: str | None = None
    free_max_spaces: int = 5
    premium_ai_daily_request_limit: int = 150
    premium_ai_monthly_request_limit: int = 3000
    premium_ai_monthly_spend_cap_usd: float = 1.5
    premium_photo_quota_bytes: int = 100 * 1024**3
    # Memory Keeper: a storage-and-memories add-on (no extra AI). Same price as Premium's storage tier lacks the planner and AI.
    keeper_photo_quota_bytes: int = 75 * 1024**3
    # Trip Pass: one person buys it and the whole trip benefits. Dedicated trip storage and length by tier.
    trip_pass_weekend_bytes: int = 8 * 1024**3
    trip_pass_week_bytes: int = 18 * 1024**3
    trip_pass_month_bytes: int = 30 * 1024**3
    trip_pass_weekend_days: int = 10
    trip_pass_week_days: int = 21
    trip_pass_month_days: int = 45
    # The free trip film is a short teaser; paid plans get the full film.
    film_teaser_clips: int = 8

    upload_dir: str = "./var/uploads"
    # Private Supabase Storage bucket for wallet files. Set both to store files off-server.
    supabase_service_key: str | None = None
    # Email sign-in codes, sent by us (Resend) from our own address instead of by Supabase.
    resend_api_key: str | None = None
    email_from: str = "Vyago <login@vyago.app>"
    email_code_ttl_minutes: int = 10
    email_code_max_attempts: int = 5
    email_code_resend_seconds: int = 45
    email_code_per_hour: int = 6
    storage_bucket: str = "documents"
    # Cloudflare R2 (S3 API). When all four are set it replaces Supabase Storage for new files; files still
    # in Supabase stay readable until app.jobs.migrate_storage_to_r2 has copied them.
    r2_account_id: str | None = None
    r2_access_key_id: str | None = None
    r2_secret_access_key: str | None = None
    r2_bucket: str = "vyago-media"
    r2_endpoint: str | None = None  # override for tests or a custom domain; default is the account endpoint
    # How long a direct upload or download link works.
    r2_upload_url_seconds: int = 3600
    r2_download_url_seconds: int = 900
    # Shared trip photos: bytes each person may keep stored (originals plus previews), and the largest single photo.
    photo_quota_bytes: int = 1024**3
    photo_max_bytes: int = 40 * 1024 * 1024
    # Largest single video by plan. A Trip Pass on the trip raises a free person to the pass size.
    video_max_free_bytes: int = 100 * 1024**2
    video_max_pass_bytes: int = 1024**3
    video_max_keeper_bytes: int = 2 * 1024**3
    video_max_premium_bytes: int = 5 * 1024**3
    # What this server can take in one request today (the whole file is held in memory). Raise it only
    # when videos upload straight to storage; until then it caps every plan.
    video_server_ceiling_bytes: int = 250 * 1024**2
    # After a Trip Pass ends, members have this many days to download the trip's media before
    # anything over their own plan's storage is removed.
    trip_media_grace_days: int = 30
    gmail_sync_limit: int = 100
    # Nightly sync trigger: a scheduled GitHub Actions workflow in this repository
    # ("owner/name") calls POST /api/v1/jobs/daily-sync with its GitHub OIDC token.
    # Unset, the endpoint is off. No shared secret is needed.
    daily_sync_repository: str | None = None
    # Send phone push notifications through Expo. Off in tests; on by default elsewhere.
    push_enabled: bool = True

    def cors_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]

    def ensure_production_safe(self) -> None:
        # Hosts like Render wipe the local disk on every deploy, so a SQLite file would lose all data.
        if self.environment == "production" and self.database_url.startswith("sqlite"):
            raise RuntimeError("Set DATABASE_URL to the Postgres connection string before running in production.")
        if self.environment == "production" and self.jwt_secret == "dev-only-change-me":
            raise RuntimeError("Set JWT_SECRET before running in production.")
        if self.environment == "production" and not (self.supabase_url or self.supabase_jwt_secret):
            raise RuntimeError("Set SUPABASE_URL (or SUPABASE_JWT_SECRET) before running in production.")
        r2 = bool(self.r2_account_id and self.r2_access_key_id and self.r2_secret_access_key)
        if self.environment == "production" and not (r2 or (self.supabase_url and self.supabase_service_key)):
            raise RuntimeError("Set the R2_* settings (or SUPABASE_URL and SUPABASE_SERVICE_KEY) so uploads survive deploys.")


@lru_cache
def get_settings() -> Settings:
    return Settings()
