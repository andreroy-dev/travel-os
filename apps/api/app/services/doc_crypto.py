"""Per-user encryption for identity documents (passport scans, numbers).

Each user gets their own key, derived from the server's master key with HKDF and the user's id.
Files and document numbers are stored as ciphertext, so a leaked bucket or database dump is
unreadable without the master key, and one user's key never opens another user's data.
Master key: TOKEN_ENCRYPTION_KEY, or JWT_SECRET when that is unset (development only).
"""

import base64
import uuid

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.core.config import get_settings
from app.core.errors import AppError

# Files written before encryption existed have no marker and are read as they are.
MARKER = b"TOSENC1:"


def _fernet(user_id: uuid.UUID) -> Fernet:
    cfg = get_settings()
    master = (cfg.token_encryption_key or cfg.jwt_secret).encode()
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"travelos-documents-v1", info=user_id.bytes).derive(master)
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_bytes(user_id: uuid.UUID, raw: bytes) -> bytes:
    return MARKER + _fernet(user_id).encrypt(raw)


def decrypt_bytes(user_id: uuid.UUID, blob: bytes) -> bytes:
    if not blob.startswith(MARKER):
        return blob
    try:
        return _fernet(user_id).decrypt(blob[len(MARKER):])
    except InvalidToken as exc:
        raise AppError(500, "This file could not be decrypted.") from exc


def encrypt_text(user_id: uuid.UUID, value: str) -> str:
    return _fernet(user_id).encrypt(value.encode()).decode()


def decrypt_text(user_id: uuid.UUID, value: str) -> str:
    try:
        return _fernet(user_id).decrypt(value.encode()).decode()
    except InvalidToken as exc:
        raise AppError(500, "This value could not be decrypted.") from exc


def mask(value: str) -> str:
    """Show only the last four characters: '•••• 1234'."""
    tail = value.strip()[-4:]
    return f"•••• {tail}" if tail else ""
