import sys
from getpass import getpass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from dotenv import set_key
from app.marketing.router import hash_password

ENV_FILE = ROOT / ".env"


def main() -> None:
    print("Clarioft Marketing Studio — local administrator setup")
    print("This writes only to backend/.env, which must remain untracked.")
    email = input("Administrator email: ").strip().lower()
    if "@" not in email or len(email) > 254:
        raise SystemExit("Enter a valid administrator email address.")

    password = getpass("Choose a password (at least 14 characters): ")
    confirmation = getpass("Confirm password: ")
    if len(password) < 14:
        raise SystemExit("Password must be at least 14 characters.")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")

    ENV_FILE.touch(exist_ok=True)
    set_key(str(ENV_FILE), "MARKETING_DATABASE_URL", "sqlite:///./marketing_studio_local.db")
    set_key(str(ENV_FILE), "MARKETING_ADMIN_EMAIL", email)
    set_key(str(ENV_FILE), "MARKETING_ADMIN_PASSWORD_HASH", hash_password(password))
    set_key(str(ENV_FILE), "MARKETING_COOKIE_SECURE", "false")
    print("Administrator configured. Password was stored only as a salted PBKDF2 hash.")
    print("Local database: marketing_studio_local.db")
    print("Restart the local API server so it loads the new administrator settings.")
    print("Do not use this local SQLite configuration for production.")


if __name__ == "__main__":
    main()
