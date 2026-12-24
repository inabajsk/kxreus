#!/usr/bin/env python3
"""Mock of the robot-side M5 web server (kxrms / atom_phone), for screenshots.

Serves the exact HTML strings compiled into the firmware (extracted from
web_page.h) and answers /info, /c, /candidates, /scan with plausible data.
usage: mock_robot.py <web_page.h> <policy.cpp> <robot> <port>
"""
import http.server, json, math, re, sys, time, urllib.parse

web_h, policy_cpp, ROBOT, PORT = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
src = open(web_h, encoding="utf-8").read()
pages = dict(re.findall(r'const char (k\w+)\[\] PROGMEM = R"HTML\((.*?)\)HTML";', src, re.S))

# motion tables per robot from policy.cpp: "const policy::Motion kKxrl4DMotions[] = { {0, "..."}, ... };"
pc = open(policy_cpp, encoding="utf-8").read()
motions = {}
for name, body in re.findall(r'const policy::Motion k(\w+?)Motions\[\] = \{(.*?)\};', pc, re.S):
    motions[name.lower()] = [[int(n), s] for n, s in re.findall(r'\{(\d+),\s*"([^"]*)"\}', body)]
mot = motions.get(ROBOT, [])
ACT = {"kxrl4d": ["walk", "getup"]}.get(ROBOT, ["walk"])
SERVOS = {"kxrl4d": list(range(1, 20)), "kxrl4t": list(range(1, 11)), "kxrl6": list(range(1, 19)),
          "kxrl2g": list(range(1, 16)), "kxra6g": list(range(1, 17))}.get(ROBOT, list(range(1, 13)))
t0 = time.time()


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, body, ctype="application/json"):
        b = body.encode() if isinstance(body, str) else body
        self.send_response(200)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        p = u.path
        if p == "/":
            self.send(pages["kWebPage"], "text/html")
        elif p == "/provision-preview":
            self.send(pages["kProvisionPage"], "text/html")
        elif p == "/robots" and "kRobotPickerPage" in pages:
            pg = pages["kRobotPickerPage"].replace('"urdf-loader":', '"three/examples/jsm/loaders/STLLoader.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/STLLoader.js",\n    "three/examples/jsm/loaders/ColladaLoader.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/ColladaLoader.js",\n    "urdf-loader":')
            self.send(pg, "text/html")
        elif p == "/m5v" and "kM5vPage" in pages:
            self.send(pages["kM5vPage"], "text/html")
        elif p == "/info":
            self.send(json.dumps({"robot": ROBOT, "vxMin": -0.3, "vxMax": 0.3, "wzMax": 0.6,
                                  "actors": ACT, "motions": mot, "servoIds": SERVOS,
                                  "saved": ["omni-v2"], "savedFreeKB": 812, "freeHeapKB": 31}))
        elif p == "/c":
            t = time.time() - t0
            g = [0.06 * math.sin(t), 0.04 * math.cos(t * 0.7), -0.997]
            self.send(json.dumps({"live": True, "state": 1, "actor": 0, "vx": 0.18, "vy": 0.0,
                                  "wz": 0.25, "loop_ms": 24.8, "err": 0, "gravity": g,
                                  "m5stickv_ok": True, "m5stickv": []}))
        elif p == "/candidates":
            self.send(json.dumps({"robot": ROBOT, "wiredIds": SERVOS, "candidates": [
                {"name": ROBOT, "diff": 0}, {"name": "kxrl6", "diff": 3}, {"name": "kxrl4t", "diff": 9},
                {"name": "kxrl2g", "diff": 6}, {"name": "kxra6g", "diff": 7}]}))
        elif p == "/scan":
            self.send(json.dumps({"networks": [{"ssid": "LAB-2G", "rssi": -48, "secure": True},
                                               {"ssid": "home-wifi", "rssi": -63, "secure": True}]}))
        else:
            self.send("{}")

    do_POST = do_GET


http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
