from __future__ import annotations

from config.settings import Config

__all__ = ["Config"]


def __getattr__(name: str):
    """Delegate settings access to Config."""
    return getattr(Config, name)
