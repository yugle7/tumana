"""Локальный сервер: сайт и API вместе, комнаты в памяти. python3 server/local.py [порт]"""
import json
import os
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import api

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rooms = {}
lock = threading.Lock()


def update(id, change):
    with lock:
        room = change(json.loads(rooms[id]) if id in rooms else None)
        if room:
            rooms[id] = json.dumps(room)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory=ROOT)

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        body = json.dumps(api.main(data, update, time.time())).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f'http://localhost:{port}/')
    ThreadingHTTPServer(('', port), Handler).serve_forever()
