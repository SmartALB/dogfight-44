#!/usr/bin/env python3
"""
Dogfight '44 — Real Bitcoin Stratum v1 Kill-Mining Bridge

Connects to local ckpool (Stratum v1) and serves both:
  - Dogfight '44 static files (GET /)
  - Kill-Mining API (GET /api/kill-mine/status, POST /api/kill-mine)

Every player kill seeds `extranonce2` and starting `nonce` via SHA-256 of the
kill telemetry (planes, coordinates, speed, shots fired, timestamp) to compute
genuine Bitcoin mainnet block-header double-SHA256 hashes and submit any share
meeting pool difficulty directly to ckpool.
"""

import hashlib
import json
import os
import socket
import struct
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(BASE_DIR, "config.json")
STATS_PATH = os.path.join(BASE_DIR, "kill_shares.json")

DIFF1_TARGET = 0x00000000FFFF0000000000000000000000000000000000000000000000000000


def detect_local_stratum_pool():
    """Probe common local Stratum v1 ports (ckpool, Umbrel, Start9, RaspiBlitz, public-pool)."""
    candidates = [
        ("127.0.0.1", 3333),
        ("127.0.0.1", 2018),
        ("127.0.0.1", 21496),
        ("127.0.0.1", 3334),
    ]
    probe_msg = b'{"id":1,"method":"mining.subscribe","params":["dogfight44-probe"]}\n'
    for host, port in candidates:
        try:
            with socket.create_connection((host, port), timeout=0.35) as s:
                s.settimeout(0.5)
                s.sendall(probe_msg)
                data = s.recv(1024)
                if data and b'"result"' in data:
                    return (host, port)
        except Exception:
            continue
    return None


def run_setup_wizard():
    print("\n=== Dogfight '44 Kill-Miner Bridge — First-Time Setup ===", flush=True)
    print("No valid bridge/config.json found. Let's create one in 3 quick steps.\n", flush=True)
    while True:
        addr = input("1) Your Bitcoin payout address (bc1q... / 1... / 3...): ").strip()
        if addr and "YOUR_BITCOIN_ADDRESS" not in addr:
            break
        print("   Please enter a valid Bitcoin address.", flush=True)

    detected = detect_local_stratum_pool()
    print("\n2) Choose a Stratum v1 solo pool:", flush=True)
    if detected:
        d_host, d_port = detected
        print(f"   ✓ Local Stratum pool detected at {d_host}:{d_port}!", flush=True)
        print(f"   [1] {d_host}:{d_port}        (✓ Detected local solo pool — recommended)")
        print("   [2] solo.ckpool.org:3333   (Public solo pool)")
        print("   [3] public-pool.io:21496   (Public open-source solo pool)")
        print("   [4] Custom host:port")
        choice = input("   Selection [1]: ").strip() or "1"
        if choice == "2":
            s_host, s_port = "solo.ckpool.org", 3333
        elif choice == "3":
            s_host, s_port = "public-pool.io", 21496
        elif choice == "4":
            raw = input("   Enter host:port (e.g. 192.168.1.10:3333): ").strip()
            parts = raw.rsplit(":", 1)
            s_host = parts[0].strip()
            s_port = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 3333
        else:
            s_host, s_port = d_host, d_port
    else:
        print("   [1] solo.ckpool.org:3333   (Public solo pool — no local node needed)")
        print("   [2] public-pool.io:21496   (Public open-source solo pool)")
        print("   [3] 127.0.0.1:3333         (Local ckpool on this machine)")
        print("   [4] Custom host:port")
        choice = input("   Selection [1]: ").strip() or "1"
        if choice == "2":
            s_host, s_port = "public-pool.io", 21496
        elif choice == "3":
            s_host, s_port = "127.0.0.1", 3333
        elif choice == "4":
            raw = input("   Enter host:port (e.g. 192.168.1.10:3333): ").strip()
            parts = raw.rsplit(":", 1)
            s_host = parts[0].strip()
            s_port = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 3333
        else:
            s_host, s_port = "solo.ckpool.org", 3333

    worker = addr if "." in addr else f"{addr}.dogfight44"
    cpus = os.cpu_count() or 2
    print("\n3) CPU cores for kill bursts:", flush=True)
    print(f"   [1] auto ({max(1, cpus - 1)} cores — fast, leaves 1 core free — recommended)")
    print(f"   [2] all  ({cpus} cores — maximum burst speed)")
    print("   [3] 1 core (quiet / low power)")
    w_choice = input("   Selection [1]: ").strip() or "1"
    if w_choice == "2":
        workers_cfg = "all"
    elif w_choice == "3":
        workers_cfg = 1
    else:
        workers_cfg = "auto"

    cfg = {
        "bind_host": "0.0.0.0",
        "bind_port": 8044,
        "static_dir": "..",
        "stratum_host": s_host,
        "stratum_port": s_port,
        "worker_user": worker,
        "worker_pass": "x",
        "suggest_difficulty": 9,
        "worker_processes": workers_cfg,
        "default_burst_seconds": 1.0,
        "max_burst_seconds": 5.0,
        "default_burst_hashes": 250000,
        "max_burst_hashes": 500000000,
    }
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)
        f.write("\n")
    print(f"\nSaved {CONFIG_PATH} (pool {s_host}:{s_port}). Starting bridge...\n", flush=True)
    return cfg


def load_config():
    cfg = None
    if os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            cfg = json.load(f)
    if cfg is None or "YOUR_BITCOIN_ADDRESS" in str(cfg.get("worker_user", "")):
        if sys.stdin.isatty():
            return run_setup_wizard()
        raise SystemExit(
            f"Missing or unconfigured {CONFIG_PATH}. Run 'python3 bridge/server.py' interactively "
            "once for the setup wizard, or copy bridge/config.example.json to bridge/config.json."
        )
    return cfg


def dsha256(data: bytes) -> bytes:
    return hashlib.sha256(hashlib.sha256(data).digest()).digest()


def swap32_words(data: bytes) -> bytes:
    return b"".join(data[i : i + 4][::-1] for i in range(0, len(data), 4))


class StatsStore:
    def __init__(self, path: str):
        self.path = path
        self.lock = threading.Lock()
        self.data = {
            "totalKillsMined": 0,
            "totalHashes": 0,
            "sharesSubmitted": 0,
            "sharesAccepted": 0,
            "bestDifficulty": 0.0,
            "bestHash": "",
            "bestKill": None,
            "recent": [],
        }
        self._load()

    def _load(self):
        if os.path.exists(self.path):
            try:
                with open(self.path, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                if isinstance(loaded, dict):
                    self.data.update(loaded)
            except Exception:
                pass

    def _save_locked(self):
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.data, f, indent=2)
        os.replace(tmp, self.path)

    def record(self, result: dict):
        with self.lock:
            self.data["totalKillsMined"] += 1
            self.data["totalHashes"] += int(result.get("hashesTried", 0))
            if result.get("submitted"):
                self.data["sharesSubmitted"] += 1
            if result.get("accepted"):
                self.data["sharesAccepted"] += 1
            diff = float(result.get("difficulty", 0.0))
            is_new_best = diff > float(self.data.get("bestDifficulty", 0.0))
            if is_new_best:
                self.data["bestDifficulty"] = diff
                self.data["bestHash"] = result.get("hash", "")
                self.data["bestKill"] = {
                    "victim": result.get("victim"),
                    "attacker": result.get("attacker"),
                    "shotsTotal": result.get("shotsTotal"),
                    "shotsSinceLastKill": result.get("shotsSinceLastKill"),
                    "timestamp": int(time.time()),
                }
            entry = {
                "ts": int(time.time()),
                "hash": result.get("hash"),
                "difficulty": diff,
                "hashesTried": result.get("hashesTried"),
                "submitted": result.get("submitted"),
                "accepted": result.get("accepted"),
                "victim": result.get("victim"),
                "shotsSinceLastKill": result.get("shotsSinceLastKill"),
            }
            self.data["recent"] = [entry] + self.data.get("recent", [])[:19]
            self._save_locked()
            return is_new_best, self.snapshot_locked()

    def snapshot_locked(self) -> dict:
        return {
            "totalKillsMined": self.data["totalKillsMined"],
            "totalHashes": self.data["totalHashes"],
            "sharesSubmitted": self.data["sharesSubmitted"],
            "sharesAccepted": self.data["sharesAccepted"],
            "bestDifficulty": self.data["bestDifficulty"],
            "bestHash": self.data["bestHash"],
        }

    def snapshot(self) -> dict:
        with self.lock:
            return self.snapshot_locked()


class StratumClient:
    """Minimal, resilient Stratum v1 client connected to local ckpool."""

    def __init__(self, cfg: dict):
        self.host = cfg["stratum_host"]
        self.port = int(cfg["stratum_port"])
        self.worker_user = cfg["worker_user"]
        self.worker_pass = cfg.get("worker_pass", "x")
        self.suggest_diff = float(cfg.get("suggest_difficulty", 9))

        self.lock = threading.Lock()
        self.sock = None
        self.connected = False
        self.authorized = False
        self.extranonce1 = ""
        self.extranonce2_size = 4
        self.pool_difficulty = 5000.0
        self.current_job = None
        self.last_error = ""
        self._next_id = 1
        self._pending = {}  # req_id -> (threading.Event, dict_holder)
        self._stop = False

    def start(self):
        t = threading.Thread(target=self._run_loop, name="stratum-client", daemon=True)
        t.start()

    def _send(self, method: str, params: list):
        with self.lock:
            if not self.sock:
                return None
            req_id = self._next_id
            self._next_id += 1
            ev = threading.Event()
            holder = {}
            self._pending[req_id] = (ev, holder)
            payload = json.dumps({"id": req_id, "method": method, "params": params}) + "\n"
            self.sock.sendall(payload.encode("utf-8"))
        return req_id, ev, holder

    def _run_loop(self):
        while not self._stop:
            try:
                sock = socket.create_connection((self.host, self.port), timeout=15)
                sock.settimeout(None)
                with self.lock:
                    self.sock = sock
                    self.connected = True
                    self.authorized = False
                    self.last_error = ""
                f = sock.makefile("r", encoding="utf-8", errors="replace")

                # Start reader thread for this connection or read inline after sending subscribe
                sub_id, sub_ev, sub_res = self._send("mining.subscribe", ["dogfight-44/1.0"])
                auth_id, auth_ev, auth_res = self._send("mining.authorize", [self.worker_user, self.worker_pass])
                self._send("mining.suggest_difficulty", [self.suggest_diff])

                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        msg = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    self._handle_message(msg, sub_id, auth_id)
            except Exception as exc:
                with self.lock:
                    self.last_error = str(exc)
            finally:
                with self.lock:
                    self.connected = False
                    self.authorized = False
                    if self.sock:
                        try:
                            self.sock.close()
                        except Exception:
                            pass
                        self.sock = None
                    for ev, holder in self._pending.values():
                        holder["error"] = "disconnected"
                        ev.set()
                    self._pending.clear()
            time.sleep(3.0)

    def _handle_message(self, msg: dict, sub_id: int, auth_id: int):
        method = msg.get("method")
        if method == "mining.notify":
            p = msg.get("params", [])
            if len(p) >= 8:
                job = {
                    "job_id": p[0],
                    "prevhash": p[1],
                    "coinb1": p[2],
                    "coinb2": p[3],
                    "merkle_branch": p[4],
                    "version": p[5],
                    "nbits": p[6],
                    "ntime": p[7],
                    "clean_jobs": bool(p[8]) if len(p) > 8 else False,
                    "received_at": time.time(),
                }
                with self.lock:
                    self.current_job = job
            return

        if method == "mining.set_difficulty":
            p = msg.get("params", [])
            if p:
                with self.lock:
                    self.pool_difficulty = float(p[0])
            return

        req_id = msg.get("id")
        if req_id is None:
            return

        if req_id == sub_id and msg.get("result"):
            res = msg["result"]
            if isinstance(res, list) and len(res) >= 3:
                with self.lock:
                    self.extranonce1 = str(res[1])
                    self.extranonce2_size = int(res[2])
        elif req_id == auth_id:
            with self.lock:
                self.authorized = bool(msg.get("result"))

        with self.lock:
            pending = self._pending.pop(req_id, None)
        if pending:
            ev, holder = pending
            holder["result"] = msg.get("result")
            holder["error"] = msg.get("error")
            ev.set()

    def submit_share(self, job_id: str, extranonce2_hex: str, ntime_hex: str, nonce_int: int) -> tuple[bool, str]:
        nonce_be_hex = f"{nonce_int:08x}"
        sent = self._send(
            "mining.submit",
            [self.worker_user, job_id, extranonce2_hex, ntime_hex, nonce_be_hex],
        )
        if not sent:
            return False, "not connected"
        _, ev, holder = sent
        if not ev.wait(timeout=4.0):
            return False, "timeout"
        if holder.get("result") is True:
            return True, "accepted"
        return False, str(holder.get("error") or "rejected")

    def get_work_snapshot(self):
        with self.lock:
            return {
                "connected": self.connected,
                "authorized": self.authorized,
                "extranonce1": self.extranonce1,
                "extranonce2_size": self.extranonce2_size,
                "pool_difficulty": self.pool_difficulty,
                "job": dict(self.current_job) if self.current_job else None,
                "last_error": self.last_error,
            }


def find_fast_miner() -> str | None:
    real_dir = os.path.dirname(os.path.realpath(__file__))
    for d in (BASE_DIR, real_dir):
        cand = os.path.join(d, "fast_miner")
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return None


def _lower_priority():
    try:
        os.nice(15)
    except Exception:
        pass


def resolve_workers(cfg: dict) -> int:
    raw = cfg.get("worker_processes", "auto")
    cpus = os.cpu_count() or 2
    if raw == "auto" or raw is None:
        return max(1, cpus - 1)
    if str(raw).strip().lower() == "all":
        return max(1, min(32, cpus))
    try:
        return max(1, min(32, int(raw)))
    except Exception:
        return 1


def mine_kill_event(
    stratum: StratumClient,
    payload: dict,
    burst_hashes: int,
    burst_seconds: float = 0.0,
    fast_miner_path: str | None = None,
    workers: int = 1,
) -> dict:
    snap = stratum.get_work_snapshot()
    job = snap["job"]
    if not snap["connected"] or not job or not snap["extranonce1"]:
        return {
            "ok": False,
            "error": "Stratum job not ready yet",
            "connected": snap["connected"],
            "poolDifficulty": snap["pool_difficulty"],
        }

    # Build deterministic SHA-256 seed from kill telemetry + shot counts
    entropy_blob = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    seed = hashlib.sha256(entropy_blob).digest()

    en2_size = max(4, min(8, snap["extranonce2_size"]))
    extranonce2_hex = seed[:en2_size].hex()
    start_nonce = struct.unpack("<I", seed[en2_size : en2_size + 4])[0]

    # Build real Bitcoin coinbase & merkle root
    coinbase_bytes = bytes.fromhex(
        job["coinb1"] + snap["extranonce1"] + extranonce2_hex + job["coinb2"]
    )
    merkle_root = dsha256(coinbase_bytes)
    for branch_hex in job["merkle_branch"]:
        merkle_root = dsha256(merkle_root + bytes.fromhex(branch_hex))

    # Build 76-byte Bitcoin block header prefix (internal byte order)
    version_le = bytes.fromhex(job["version"])[::-1]
    prevhash_internal = swap32_words(bytes.fromhex(job["prevhash"]))
    ntime_le = bytes.fromhex(job["ntime"])[::-1]
    nbits_le = bytes.fromhex(job["nbits"])[::-1]
    header_76 = version_le + prevhash_internal + merkle_root + ntime_le + nbits_le

    t0 = time.monotonic()
    best_int = (1 << 256) - 1
    best_hash_bytes = None
    best_nonce = start_nonce
    hashes_done = 0
    engine_used = "python"

    max_count = max(1, int(burst_hashes))
    budget_ms = int(round(max(0.0, float(burst_seconds)) * 1000))

    if fast_miner_path:
        try:
            proc = subprocess.run(
                [fast_miner_path, header_76.hex(), str(start_nonce), str(max_count), str(budget_ms), str(workers)],
                capture_output=True,
                text=True,
                timeout=max(5.0, (budget_ms / 1000.0) + 10.0),
                preexec_fn=_lower_priority if hasattr(os, "nice") else None,
                check=True,
            )
            out = json.loads(proc.stdout.strip().splitlines()[-1])
            hashes_done = int(out["hashes"])
            best_nonce = int(out["bestNonce"]) & 0xFFFFFFFF
            best_hash_hex_c = str(out["bestHash"])
            best_hash_bytes = bytes.fromhex(best_hash_hex_c)[::-1]
            best_int = int.from_bytes(best_hash_bytes, "little")
            engine_used = "c-turbo"
        except Exception:
            hashes_done = 0

    if hashes_done == 0:
        # Pure Python fallback with midstate reuse & optional time budget
        base_sha = hashlib.sha256(header_76)
        pack_u32 = struct.Struct("<I").pack
        sha256_fn = hashlib.sha256
        from_bytes = int.from_bytes
        deadline = (t0 + burst_seconds) if burst_seconds > 0 else 0.0
        chunk = 4096
        while hashes_done < max_count:
            lim = min(chunk, max_count - hashes_done)
            for j in range(lim):
                nonce = (start_nonce + hashes_done + j) & 0xFFFFFFFF
                h1 = base_sha.copy()
                h1.update(pack_u32(nonce))
                h2 = sha256_fn(h1.digest()).digest()
                val = from_bytes(h2, "little")
                if val < best_int:
                    best_int = val
                    best_hash_bytes = h2
                    best_nonce = nonce
            hashes_done += lim
            if deadline > 0.0 and time.monotonic() >= deadline:
                break

    elapsed_ms = max(1, int((time.monotonic() - t0) * 1000))
    best_diff = (DIFF1_TARGET / best_int) if best_int > 0 else 0.0
    best_hash_hex = best_hash_bytes[::-1].hex() if best_hash_bytes else ""

    submitted = False
    accepted = False
    submit_msg = ""
    if best_diff >= snap["pool_difficulty"]:
        submitted = True
        accepted, submit_msg = stratum.submit_share(
            job["job_id"], extranonce2_hex, job["ntime"], best_nonce
        )

    return {
        "ok": True,
        "engine": engine_used,
        "hash": best_hash_hex,
        "difficulty": best_diff,
        "poolDifficulty": snap["pool_difficulty"],
        "hashesTried": hashes_done,
        "elapsedMs": elapsed_ms,
        "extranonce2": extranonce2_hex,
        "nonce": f"{best_nonce:08x}",
        "jobId": job["job_id"],
        "submitted": submitted,
        "accepted": accepted,
        "submitMsg": submit_msg,
        "victim": payload.get("victimPlane", ""),
        "attacker": payload.get("attackerPlane", ""),
        "shotsTotal": payload.get("shotsTotal", 0),
        "shotsSinceLastKill": payload.get("shotsSinceLastKill", 0),
    }


def make_handler(
    static_dir: str,
    cfg: dict,
    stratum: StratumClient,
    stats: StatsStore,
    fast_miner_path: str | None,
    workers: int,
):
    class BridgeHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=static_dir, **kwargs)

        def log_message(self, fmt, *args):
            # Quiet static file logs; only log API errors if needed
            pass

        def _send_json(self, code: int, obj: dict):
            raw = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(raw)

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_GET(self):
            if self.path.split("?")[0] == "/api/kill-mine/status":
                snap = stratum.get_work_snapshot()
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "bridge": "dogfight-44-killminer",
                        "stratumConnected": snap["connected"],
                        "stratumAuthorized": snap["authorized"],
                        "jobReady": snap["job"] is not None,
                        "poolDifficulty": snap["pool_difficulty"],
                        "worker": cfg["worker_user"].split(".")[-1],
                        "engine": "c-turbo" if fast_miner_path else "python",
                        "workers": workers if fast_miner_path else 1,
                        "defaultBurstHashes": cfg.get("default_burst_hashes", 250000),
                        "maxBurstHashes": cfg.get("max_burst_hashes", 500000000),
                        "maxBurstSeconds": cfg.get("max_burst_seconds", 5.0),
                        "stats": stats.snapshot(),
                    },
                )
                return
            super().do_GET()

        def do_POST(self):
            if self.path.split("?")[0] != "/api/kill-mine":
                self._send_json(404, {"ok": False, "error": "Not found"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(min(length, 65536))
                payload = json.loads(body.decode("utf-8")) if body else {}
            except Exception:
                self._send_json(400, {"ok": False, "error": "Invalid JSON"})
                return

            max_h = int(cfg.get("max_burst_hashes", 500000000))
            max_s = float(cfg.get("max_burst_seconds", 5.0))
            req_s = float(payload.get("burstSeconds", 0.0) or 0.0)
            if req_s > 0.0:
                burst_sec = max(0.1, min(max_s, req_s))
                hashes = max_h
            else:
                burst_sec = 0.0
                req_h = int(payload.get("burstHashes", cfg.get("default_burst_hashes", 250000)))
                hashes = max(1, min(max_h, req_h))

            result = mine_kill_event(stratum, payload, hashes, burst_sec, fast_miner_path, workers)
            if result.get("ok"):
                is_new_best, snap_stats = stats.record(result)
                result["isNewBest"] = is_new_best
                result["stats"] = snap_stats
                k_num = snap_stats.get("totalKillsMined", 0)
                atk = payload.get("attackerPlane", "?")
                vic = payload.get("victimPlane", "?")
                h_short = (result.get("hash") or "")[:12]
                diff_v = result.get("difficulty", 0.0)
                h_done = result.get("hashesTried", 0)
                el_ms = result.get("elapsedMs", 1)
                rate = (h_done / max(0.001, el_ms / 1000.0)) / 1e6
                tag = " [ACCEPTED!]" if result.get("accepted") else (" [NEW BEST]" if is_new_best else "")
                print(
                    f"[KILL #{k_num}] {atk} -> {vic} | {h_done:,} H ({el_ms}ms, {rate:.2f} MH/s) | diff {diff_v:.6g} | {h_short}...{tag}",
                    flush=True,
                )
                self._send_json(200, result)
            else:
                self._send_json(503, result)

    return BridgeHandler


def main():
    cfg = load_config()
    stats = StatsStore(STATS_PATH)
    stratum = StratumClient(cfg)
    stratum.start()

    fast_miner_path = find_fast_miner()
    workers = resolve_workers(cfg)
    engine_label = f"C-Turbo ({workers} threads)" if fast_miner_path else "Python (single-core)"
    handler_cls = make_handler(
        os.path.abspath(os.path.join(BASE_DIR, cfg["static_dir"])),
        cfg,
        stratum,
        stats,
        fast_miner_path,
        workers,
    )
    httpd = ThreadingHTTPServer((cfg["bind_host"], int(cfg["bind_port"])), handler_cls)
    print(
        f"Dogfight '44 Kill-Miner Bridge listening on http://{cfg['bind_host']}:{cfg['bind_port']} "
        f"(stratum {cfg['stratum_host']}:{cfg['stratum_port']}, engine {engine_label}, worker {cfg['worker_user']})",
        flush=True,
    )
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
