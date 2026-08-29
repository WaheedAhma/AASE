"""CLI for the operator kill switch."""

from __future__ import annotations

import argparse
import os
import sys

import httpx


def main() -> None:
    parser = argparse.ArgumentParser(description="Engage or clear the AASE kill switch")
    parser.add_argument("action", choices=("status", "on", "off"))
    parser.add_argument("--reason", default="operator")
    parser.add_argument("--base", default=os.environ.get("AASE_API", "http://127.0.0.1:8000"))
    parser.add_argument("--token", default=os.environ.get("AASE_OPS_TOKEN", "dev-ops"))
    args = parser.parse_args()
    headers = {"X-AASE-Ops-Token": args.token}
    with httpx.Client(timeout=10.0) as client:
        if args.action == "status":
            response = client.get(f"{args.base}/v1/ops/kill-switch", headers=headers)
        elif args.action == "on":
            response = client.post(
                f"{args.base}/v1/ops/kill-switch",
                headers=headers,
                json={"enabled": True, "reason": args.reason},
            )
        else:
            response = client.post(
                f"{args.base}/v1/ops/kill-switch",
                headers=headers,
                json={"enabled": False, "reason": args.reason},
            )
    sys.stdout.write(response.text + "\n")
    if response.status_code >= 400:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
