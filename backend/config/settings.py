"""Application settings for local authentication storage."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

_BASE = Path(__file__).resolve().parent.parent
load_dotenv(_BASE / ".env", override=True)


class Config:
    @staticmethod
    def _env(key: str, default: str = "") -> str:
        value = os.getenv(key, default)
        return str(value).strip() if value is not None else default

    @classmethod
    def mysql_host(cls) -> str:
        return cls._env("MYSQL_HOST", "127.0.0.1")

    @classmethod
    def mysql_port(cls) -> int:
        return int(cls._env("MYSQL_PORT", "3306"))

    @classmethod
    def mysql_user(cls) -> str:
        return cls._env("MYSQL_USER", "root")

    @classmethod
    def mysql_password(cls) -> str:
        return cls._env("MYSQL_PASSWORD")

    @classmethod
    def mysql_database(cls) -> str:
        return cls._env("MYSQL_DATABASE") or cls._env("MYSQL_DB", "agrosense_auth")
