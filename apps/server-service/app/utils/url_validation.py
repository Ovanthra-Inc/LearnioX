from urllib.parse import urlsplit


def is_http_url(value: str | None) -> bool:
    if not value or not value.strip():
        return False
    try:
        parsed = urlsplit(value.strip())
        hostname = parsed.hostname
        port = parsed.port
    except ValueError:
        return False
    return parsed.scheme.lower() in {"http", "https"} and bool(hostname) and port != 0
