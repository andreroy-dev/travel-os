import uuid

import httpx

from app.core.config import get_settings
from app.services import document_files


def test_missing_bucket_is_created_and_upload_retried(monkeypatch):
    cfg = get_settings()
    monkeypatch.setattr(cfg, "supabase_url", "https://example.supabase.test")
    monkeypatch.setattr(cfg, "supabase_service_key", "service")
    calls = []

    def fake_post(url, **kwargs):
        calls.append(url)
        if url.endswith("/storage/v1/bucket"):
            return httpx.Response(200, json={"name": cfg.storage_bucket})
        object_posts = [c for c in calls if "/object/" in c]
        if len(object_posts) == 1:
            return httpx.Response(404, json={"error": "Bucket not found"})
        return httpx.Response(200, json={})

    monkeypatch.setattr(httpx, "post", fake_post)
    key, content_type, _ = document_files.save(uuid.uuid4(), b"%PDF-1.4 x", "application/pdf", "a.pdf")
    assert content_type == "application/pdf" and key.endswith(".pdf")
    assert sum(c.endswith("/storage/v1/bucket") for c in calls) == 1
    assert sum("/object/" in c for c in calls) == 2
