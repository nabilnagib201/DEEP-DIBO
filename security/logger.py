import json
from pathlib import Path
from datetime import datetime


BASE_DIR = Path(__file__).resolve().parent
NOTE_DIR = BASE_DIR / "note"

NOTE_DIR.mkdir(
    parents=True,
    exist_ok=True
)


EVENTS_FILE = NOTE_DIR / "events.jsonl"
BLOCKED_FILE = NOTE_DIR / "blocked.jsonl"
SECURITY_FILE = NOTE_DIR / "security.log"


def timestamp():

    return datetime.now().isoformat(
        timespec="seconds"
    )


def sanitize_event(event):

    safe = dict(event)

    # عدم تخزين البيانات الحساسة
    if "headers" in safe:

        headers = dict(safe["headers"])

        sensitive_headers = [
            "authorization",
            "cookie",
            "set-cookie",
            "x-auth-token"
        ]

        for key in list(headers):

            if key.lower() in sensitive_headers:
                headers[key] = "[REDACTED]"

        safe["headers"] = headers

    return safe


def write_jsonl(file_path, data):

    with open(
        file_path,
        "a",
        encoding="utf-8"
    ) as file:

        file.write(
            json.dumps(
                data,
                ensure_ascii=False
            )
            + "\n"
        )


def log_event(event):

    event = sanitize_event(event)

    event["logged_at"] = timestamp()

    write_jsonl(
        EVENTS_FILE,
        event
    )

    with open(
        SECURITY_FILE,
        "a",
        encoding="utf-8"
    ) as file:

        file.write(
            f"[{event['logged_at']}] "
            f"{event.get('method')} "
            f"{event.get('path')} "
            f"-> "
            f"{event.get('security', {}).get('reason')}\n"
        )


def log_blocked(event):

    event = sanitize_event(event)

    event["blocked_at"] = timestamp()

    write_jsonl(
        BLOCKED_FILE,
        event
    )