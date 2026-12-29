"""Dev server for web/. Browsers must recheck every file, so scripts and module never mismatch."""
import functools
import http.server
import pathlib
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


web = pathlib.Path(__file__).resolve().parent.parent / "web"
handler = functools.partial(Handler, directory=str(web))
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), handler).serve_forever()
