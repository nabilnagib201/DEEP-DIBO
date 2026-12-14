BLOCKED_METHODS = {
    "TRACE",
    "CONNECT"
}


def evaluate(data):

    method = data["method"]
    suspicious = data["suspicious"]

    if method in BLOCKED_METHODS:

        return {
            "allowed": False,
            "reason": "method_not_allowed"
        }

    if suspicious:

        return {
            "allowed": False,
            "reason": "suspicious_input"
        }

    return {
        "allowed": True,
        "reason": "allowed"
    }