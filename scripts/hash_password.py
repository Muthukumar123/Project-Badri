#!/usr/bin/env python3
"""Generate a PBKDF2-HMAC-SHA256 password hash for BADRI_USERS_JSON (never prints the password)."""
import base64
import getpass
import hashlib
import secrets

pw = getpass.getpass("New password: ")
confirm = getpass.getpass("Confirm password: ")
if not pw or pw != confirm:
    raise SystemExit("Passwords missing or do not match.")
salt = secrets.token_bytes(24)
iterations = 250000
digest = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), salt, iterations, dklen=32)
print("pbkdf2:%s:%s:%s" % (
    iterations, base64.b64encode(salt).decode("ascii"), base64.b64encode(digest).decode("ascii")))
