"""Request-local operational context. Authentication remains installation-wide."""
from contextvars import ContextVar
from pathlib import Path

CLIENT_CONTEXT: ContextVar[tuple[str, Path] | None] = ContextVar('qualityhub_client', default=None)
DEFAULT_CLIENT_ID = 'principal'


def client_id():
    context = CLIENT_CONTEXT.get()
    return context[0] if context else DEFAULT_CLIENT_ID
