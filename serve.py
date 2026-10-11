#!/usr/bin/env python3
"""Tiny static preview server with SPA fallback for the storefront demo."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, unquote
from pathlib import Path
import os

ROOT = Path(__file__).resolve().parent
ROUTES = {"/", "/cart", "/checkout", "/account", "/admin"}


class StorefrontHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        is_product = path.startswith("/products/")
        is_order = path.startswith("/orders/")
        target = ROOT / path.lstrip("/")
        if path in ROUTES or is_product or is_order:
            self.path = "/index.html"
        elif not target.exists() and not path.rsplit("/", 1)[-1].count("."):
            self.path = "/index.html"
        return super().do_GET()

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "4173"))
    server = ThreadingHTTPServer(("0.0.0.0", port), StorefrontHandler)
    print(f"SMAT Chicken preview listening on 0.0.0.0:{port}", flush=True)
    server.serve_forever()
