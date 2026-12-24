#!/usr/bin/env python3
"""
Shopping list app server.
Serves static files from its own directory.
Proxies /api/* -> http://localhost:8123/api/* (avoids CORS issues).
"""
import os, sys, urllib.request, urllib.error
from http.server import HTTPServer, SimpleHTTPRequestHandler

HA = 'http://localhost:8123'
DIR = os.path.dirname(os.path.abspath(__file__))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=DIR, **kw)

    def do_GET(self):
        if self.path.startswith('/api/'):
            self._proxy()
        else:
            super().do_GET()

    def end_headers(self):
        # Never let sw.js or the app shell get stuck in a phone's HTTP cache —
        # that would hide future updates behind a stale service-worker script
        # no matter how many times the PWA gets restarted.
        if self.path in ('/', '/index.html', '/sw.js'):
            self.send_header('Cache-Control', 'no-cache, must-revalidate')
        super().end_headers()

    def do_POST(self):
        if self.path.startswith('/api/'):
            self._proxy()
        else:
            self.send_error(405)

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _proxy(self):
        url = f'{HA}{self.path}'
        hdrs = {}
        for h in ('Authorization', 'Content-Type'):
            if h in self.headers:
                hdrs[h] = self.headers[h]
        body = None
        if self.command == 'POST':
            n = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(n) if n else b''
        try:
            req = urllib.request.Request(url, data=body, headers=hdrs, method=self.command)
            with urllib.request.urlopen(req) as resp:
                data = resp.read()
                self.send_response(resp.status)
                self.send_header('Content-Type', resp.headers.get('Content-Type', 'application/json'))
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as e:
            data = e.read()
            self.send_response(e.code)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(data)
        except Exception as ex:
            self.send_error(502, str(ex))

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
    os.chdir(DIR)
    print(f'Shopping list server on :{port}', flush=True)
    HTTPServer(('', port), Handler).serve_forever()
