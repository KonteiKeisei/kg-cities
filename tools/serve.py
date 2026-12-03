"""Static server for the module folder with caching off, for tools/*.html.

  python tools/serve.py [port]

Answers Range requests with an ETag and Last-Modified, as Foundry's server does, so
preview.html?archive=1 reads a city's map file in pieces.
"""
import http.server, os, re, sys


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        wanted = re.fullmatch(r"bytes=(\d+)-(\d+)", self.headers.get("Range", ""))
        path = self.translate_path(self.path)
        if not wanted or not os.path.isfile(path):
            return super().do_GET()
        with open(path, "rb") as f:
            stat = os.fstat(f.fileno())
            start, end = int(wanted[1]), min(int(wanted[2]), stat.st_size - 1)
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{stat.st_size}")
                self.send_header("Content-Length", "0")
                return self.end_headers()
            f.seek(start)
            body = f.read(end - start + 1)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{stat.st_size}")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Last-Modified", self.date_time_string(stat.st_mtime))
        self.send_header("ETag", f'W/"{stat.st_size:x}-{int(stat.st_mtime * 1000):x}"')
        self.end_headers()
        self.wfile.write(body)


os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8779), NoCache).serve_forever()
