"""Cloudflare R2 through its S3 API (boto3).

Used by document_files when the R2_* settings are present. Phones upload and download big files straight
to and from R2 on short-lived signed links, so the API never holds a video in memory.
"""

from functools import lru_cache

from app.core.config import get_settings


def enabled() -> bool:
    cfg = get_settings()
    return bool(cfg.r2_account_id and cfg.r2_access_key_id and cfg.r2_secret_access_key)


@lru_cache
def client():
    import boto3
    from botocore.config import Config

    cfg = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=cfg.r2_endpoint or f"https://{cfg.r2_account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=cfg.r2_access_key_id,
        aws_secret_access_key=cfg.r2_secret_access_key,
        region_name="auto",
        config=Config(signature_version="s3v4", retries={"max_attempts": 3}),
    )


def bucket() -> str:
    return get_settings().r2_bucket


def put(key: str, raw: bytes, content_type: str = "application/octet-stream") -> None:
    client().put_object(Bucket=bucket(), Key=key, Body=raw, ContentType=content_type)


def get(key: str) -> bytes | None:
    """The object's bytes, or None when it does not exist."""
    try:
        return client().get_object(Bucket=bucket(), Key=key)["Body"].read()
    except client().exceptions.NoSuchKey:
        return None


def head(key: str) -> dict | None:
    """Size and ETag of an object, or None when it does not exist."""
    try:
        info = client().head_object(Bucket=bucket(), Key=key)
    except client().exceptions.ClientError as exc:
        if exc.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            return None
        raise
    return {"size": int(info["ContentLength"]), "etag": str(info.get("ETag", "")).strip('"')}


def first_bytes(key: str, count: int = 64) -> bytes:
    return client().get_object(Bucket=bucket(), Key=key, Range=f"bytes=0-{count - 1}")["Body"].read()


def delete(key: str) -> None:
    client().delete_object(Bucket=bucket(), Key=key)


def delete_prefix(prefix: str) -> None:
    token = None
    while True:
        args = {"Bucket": bucket(), "Prefix": prefix}
        if token:
            args["ContinuationToken"] = token
        page = client().list_objects_v2(**args)
        keys = [{"Key": item["Key"]} for item in page.get("Contents", [])]
        if keys:
            client().delete_objects(Bucket=bucket(), Delete={"Objects": keys})
        if not page.get("IsTruncated"):
            return
        token = page.get("NextContinuationToken")


def upload_url(key: str, content_type: str) -> str:
    return client().generate_presigned_url(
        "put_object",
        Params={"Bucket": bucket(), "Key": key, "ContentType": content_type},
        ExpiresIn=get_settings().r2_upload_url_seconds,
    )


def download_url(key: str, filename: str | None = None, content_type: str | None = None, attachment: bool = False) -> str:
    params = {"Bucket": bucket(), "Key": key}
    if filename:
        safe = filename.replace('"', "").replace("\\", "")
        params["ResponseContentDisposition"] = f'{"attachment" if attachment else "inline"}; filename="{safe}"'
    if content_type:
        params["ResponseContentType"] = content_type
    return client().generate_presigned_url("get_object", Params=params, ExpiresIn=get_settings().r2_download_url_seconds)
