from policy import evaluate


SUSPICIOUS_PATTERNS = [
    "<script",
    "javascript:",
    "onerror=",
    "onload=",
    "<iframe",
    "<object",
    "<embed"
]


def contains_suspicious_text(value):

    if not isinstance(value, str):
        return False

    text = value.lower()

    for pattern in SUSPICIOUS_PATTERNS:

        if pattern in text:
            return True

    return False


def inspect_value(value):

    if isinstance(value, str):
        return {
            "suspicious": contains_suspicious_text(value)
        }

    if isinstance(value, dict):

        for key, item in value.items():

            if inspect_value(item)["suspicious"]:
                return {
                    "suspicious": True,
                    "field": key
                }

        return {
            "suspicious": False
        }

    if isinstance(value, list):

        for item in value:

            if inspect_value(item)["suspicious"]:
                return {
                    "suspicious": True
                }

    return {
        "suspicious": False
    }


def analyze_event(event):

    method = str(event.get("method", "UNKNOWN")).upper()
    path = str(event.get("path", "/"))

    body = event.get("body")

    inspection = inspect_value(body)

    security_data = {
        "method": method,
        "path": path,
        "suspicious": inspection["suspicious"]
    }

    return evaluate(security_data)