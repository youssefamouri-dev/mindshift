"""Collect responses from an explicitly configured OpenAI Responses endpoint."""
import argparse
import json
import os
from pathlib import Path
import time
import urllib.error
import urllib.request

from runner import read_jsonl


def collect(attempt, api_key, endpoint):
    record = {key: attempt[key] for key in ("id", "model", "effort", "max_output_tokens")}
    payload = {
        "model": attempt["model"], "input": attempt["prompt"], "store": False,
        "reasoning": {"effort": attempt["effort"]},
        "max_output_tokens": attempt["max_output_tokens"],
    }
    request = urllib.request.Request(
        endpoint, data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
    )
    started = time.perf_counter()
    with urllib.request.urlopen(request, timeout=180) as response:
        result = json.load(response)
    elapsed_ms = round(1000 * (time.perf_counter() - started), 2)
    source = "".join(
        item["text"] for message in result.get("output", []) for item in message.get("content", [])
        if item.get("type") == "output_text"
    )
    output_tokens = (result.get("usage") or {}).get("output_tokens")
    completed = result.get("status") == "completed" and bool(source.strip()) and type(output_tokens) is int
    return {**record, "status": "completed" if completed else "incomplete",
            "source": source, "latency_ms": elapsed_ms, "output_tokens": output_tokens,
            "reported_model": result.get("model"), "response_id": result.get("id"),
            "error": None if completed else str(result.get("incomplete_details") or result.get("status"))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("responses", type=Path)
    args = parser.parse_args()
    api_key = os.environ.get("OPENAI_API_KEY")
    if not api_key:
        parser.error("OPENAI_API_KEY is missing. A model credential is required for live collection.")
    manifest = read_jsonl(args.manifest)
    if not manifest:
        parser.error("Manifest is empty.")
    existing = read_jsonl(args.responses) if args.responses.exists() else []
    by_id = {row["id"]: row for row in manifest}
    if len({row["id"] for row in existing}) != len(existing) or any(
        row["id"] not in by_id
        or any(row[key] != by_id[row["id"]][key] for key in ("model", "effort", "max_output_tokens"))
        for row in existing
    ):
        parser.error("Existing responses do not match this manifest.")
    done = {row["id"] for row in existing}
    with args.responses.open("a", encoding="utf-8") as output:
        for attempt in manifest:
            if attempt["id"] in done:
                continue
            try:
                record = collect(attempt, api_key, "https://api.openai.com/v1/responses")
            except urllib.error.HTTPError as error:
                parser.exit(1, f"API HTTP {error.code} at {attempt['id']}; remaining attempts were not collected.\n")
            except (OSError, ValueError) as error:
                parser.exit(1, f"Collection stopped at {attempt['id']} ({type(error).__name__}).\n")
            output.write(json.dumps(record, ensure_ascii=False, allow_nan=False) + "\n")
            output.flush()
            print(attempt["id"], record["status"], flush=True)


if __name__ == "__main__":
    main()
