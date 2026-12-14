import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from analyzer import analyze_event
from logger import log_event, log_blocked


HOST = "127.0.0.1"
PORT = 5050


class SecurityHandler(BaseHTTPRequestHandler):

    def _send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")

        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        self.wfile.write(body)

    def do_POST(self):

        if self.path != "/event":
            self._send_json(404, {
                "allowed": False,
                "error": "unknown_endpoint"
            })
            return

        try:
            content_length = int(
                self.headers.get("Content-Length", "0")
            )

            if content_length > 1024 * 1024:
                self._send_json(413, {
                    "allowed": False,
                    "reason": "event_too_large"
                })
                return

            raw = self.rfile.read(content_length)

            event = json.loads(raw.decode("utf-8"))

            result = analyze_event(event)

            event["security"] = result

            log_event(event)

            if not result["allowed"]:
                log_blocked(event)

            self._send_json(200, result)

        except Exception as error:

            self._send_json(500, {
                "allowed": False,
                "reason": "security_engine_error"
            })

    def log_message(self, format, *args):
        # منع HTTP server من طباعة كل Request في terminal
        pass


def main():

    print("=" * 55)
    print("DEEP DIBO SECURITY ENGINE")
    print("=" * 55)
    print("Engine : Python")
    print("Mode   : Local Security Analyzer")
    print("Host   : 127.0.0.1")
    print("Port   :", PORT)
    print("=" * 55)

    server = ThreadingHTTPServer(
        (HOST, PORT),
        SecurityHandler
    )

    server.serve_forever()


if __name__ == "__main__":
    main()