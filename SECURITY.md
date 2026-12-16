# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `main` / `v1.0.x` | ✅ Yes |

## Reporting a Vulnerability

If you discover a security vulnerability in **Dogfight '44** (including `bridge/server.py` or `bridge/fast_miner.c`), please report it privately using **GitHub Private Vulnerability Reporting** under the repository's **Security → Advisories** tab instead of opening a public issue.

## Deployment Security Notes (`bridge/server.py`)

- The optional Kill-Mining bridge (`bridge/server.py`) is intended for **local LAN or VPN/Tailscale** use only. Do **not** expose port `8044` directly to the public internet, as `POST /api/kill-mine` is unauthenticated.
- **Stratum v1** is unencrypted plaintext TCP. Only your public Bitcoin receive address is transmitted (never private keys or seeds); for best privacy, use a dedicated receive address with public pools or connect to your own local pool on `127.0.0.1`.
- Never commit `bridge/config.json` or `bridge/kill_shares.json` (both are listed in `.gitignore`).
