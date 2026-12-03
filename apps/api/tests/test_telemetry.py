import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.core import observability  # noqa: E402
from app.main import create_app  # noqa: E402

API = "/api/v1"


def test_client_error_is_accepted_and_needs_sign_in(caplog):
    with TestClient(create_app()) as client:
        assert client.post(f"{API}/client-errors", json={"message": "boom"}).status_code in (401, 403)
        r = client.post(f"{API}/auth/dev-login", json={"email": "tele@travelos.test", "display_name": "T"}).json()
        h = {"Authorization": f"Bearer {r['access_token']}"}
        with caplog.at_level("ERROR", logger="travel_os"):
            ok = client.post(f"{API}/client-errors", headers=h, json={"message": "boom", "stack": "at x", "app_version": "1.0"})
        assert ok.status_code == 202 and "boom" in caplog.text
        assert client.post(f"{API}/client-errors", headers=h, json={"message": ""}).status_code == 422


def test_tracking_is_off_without_dsn_and_scrubs_requests():
    assert observability.init_error_tracking() is False
    event = {"request": {"data": "secret", "headers": {"Authorization": "x"}, "url": "https://a"}}
    assert observability._scrub(event, None)["request"] == {"url": "https://a"}
