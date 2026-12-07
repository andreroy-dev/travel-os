import httpx

from app.services.providers import describe_failure


def test_http_failure_gives_status_and_hides_long_tokens(caplog):
    request = httpx.Request("POST", "https://example.test/rates")
    response = httpx.Response(401, request=request, text='{"error":"bad key sk_abcdefghijklmnopqrstuvwxyz0123"}')
    exc = httpx.HTTPStatusError("401", request=request, response=response)
    with caplog.at_level("WARNING"):
        assert describe_failure("liteapi", exc) == "HTTP 401"
    assert "HTTP 401" in caplog.text
    assert "sk_abcdefghijklmnopqrstuvwxyz0123" not in caplog.text
    assert "[hidden]" in caplog.text


def test_other_failure_gives_type_name():
    assert describe_failure("aviasales", ValueError("x")) == "ValueError"
