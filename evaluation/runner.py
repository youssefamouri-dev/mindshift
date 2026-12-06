"""Plan offline attempts or grade locally collected TypeScript responses."""
import argparse
import json
import math
from pathlib import Path
import subprocess
import tempfile
from uuid import uuid4

ROOT = Path(__file__).resolve().parent
EFFORTS = ("low", "medium", "high")


def read_jsonl(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def write_jsonl(path, rows):
    path.write_text("".join(json.dumps(row, ensure_ascii=False, allow_nan=False) + "\n"
                            for row in rows), encoding="utf-8")


def plan(tasks, model, repeats, budget):
    for task in tasks:
        for repeat in range(repeats):
            rotation = repeat % len(EFFORTS)
            for position, effort in enumerate(EFFORTS[rotation:] + EFFORTS[:rotation]):
                yield {"id": f"{task['id']}:{repeat + 1}:{effort}", "task_id": task["id"],
                       "repeat": repeat + 1, "position": position + 1,
                       "model": model, "effort": effort, "max_output_tokens": budget,
                       "prompt": task["prompt"]}


def grade(task, source, image):
    with tempfile.TemporaryDirectory() as directory:
        workspace = Path(directory)
        (workspace / "solution.ts").write_text(source, encoding="utf-8")
        (workspace / "task.json").write_text(json.dumps(task), encoding="utf-8")
        (workspace / "check.mjs").write_bytes((ROOT / "check.mjs").read_bytes())
        name = f"thinkwise-{uuid4().hex}"
        command = ["docker", "run", "--rm", "--pull=never", "--name", name,
                   "--network=none", "--read-only", "--cap-drop=ALL",
                   "--security-opt=no-new-privileges", "--user", "65534:65534",
                   "--memory=256m", "--cpus=1", "--pids-limit=64",
                   "--mount", f"type=bind,source={workspace},target=/work,readonly",
                   image, "node", "--disable-warning=ExperimentalWarning", "/work/check.mjs"]
        try:
            result = subprocess.run(command, capture_output=True, text=True,
                                    encoding="utf-8", errors="replace", timeout=20)
        except subprocess.TimeoutExpired:
            subprocess.run(["docker", "rm", "-f", name], capture_output=True, timeout=10)
            return "incomplete", "container or test timed out"
        if result.returncode in (125, 126, 127):
            return "incomplete", (result.stderr or result.stdout)[-1000:]
        if result.returncode == 0 and result.stdout.splitlines()[-1:] == ["THINKWISE_TESTS_PASSED"]:
            return "pass", None
        return "fail", (result.stderr or result.stdout)[-1000:]


def evaluate(schedule, responses, tasks, image):
    response_by_id = {}
    expected = {attempt["id"] for attempt in schedule}
    for item in responses:
        attempt_id = item["id"]
        if attempt_id not in expected or attempt_id in response_by_id:
            raise ValueError(f"Unexpected or duplicate response id: {attempt_id}")
        response_by_id[attempt_id] = item

    for attempt in schedule:
        response = response_by_id.get(attempt["id"], {})
        latency = response.get("latency_ms")
        tokens = response.get("output_tokens")
        source = response.get("source")
        verdict, detail = "incomplete", response.get("error", "response or telemetry missing")
        metadata_matches = all(response.get(key) == attempt[key]
                               for key in ("model", "effort", "max_output_tokens"))
        completed = (isinstance(source, str) and source.strip()
                     and type(latency) in (int, float) and math.isfinite(latency) and latency >= 0
                     and type(tokens) is int and tokens >= 0)
        if response.get("status") == "completed" and completed and metadata_matches:
            verdict, detail = grade(tasks[attempt["task_id"]], source, image)
        elif response.get("status") == "completed" and not metadata_matches:
            detail = "model, effort or output budget differs from manifest"
        yield {**attempt, "latency_ms": latency, "output_tokens": tokens,
               "verdict": verdict, "detail": detail}


def label(tasks, attempts):
    by_task = {task["id"]: {effort: [] for effort in EFFORTS} for task in tasks}
    for attempt in attempts:
        by_task[attempt["task_id"]][attempt["effort"]].append(attempt["verdict"])
    for task in tasks:
        outcomes = by_task[task["id"]]
        chosen = None
        status = "fails_all_efforts"
        for effort, verdicts in outcomes.items():
            if not verdicts or "incomplete" in verdicts:
                status = "incomplete"
                break
            if all(verdict == "pass" for verdict in verdicts):
                status, chosen = "labeled", effort
                break
        # Retain unresolved runs even when a lower level has a complete pass.
        has_incomplete = any(not xs or "incomplete" in xs for xs in outcomes.values())
        yield {key: task[key] for key in ("id", "family", "difficulty", "paraphrase_group", "prompt")} | {
            "status": status, "label": chosen, "has_incomplete_attempts": has_incomplete,
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    planning = commands.add_parser("plan")
    planning.add_argument("output", type=Path)
    planning.add_argument("--task", action="append", help="Limit the run to selected task IDs")
    planning.add_argument("--model", default="gpt-6.2-sol")
    planning.add_argument("--repeats", type=int, default=3)
    planning.add_argument("--max-output-tokens", type=int, required=True)
    grading = commands.add_parser("grade")
    grading.add_argument("manifest", type=Path)
    grading.add_argument("responses", type=Path)
    grading.add_argument("output", type=Path)
    grading.add_argument("--image", default="node:24-bookworm-slim")
    args = parser.parse_args()
    tasks = json.loads((ROOT / "tasks.json").read_text(encoding="utf-8"))
    indexed = {task["id"]: task for task in tasks}
    if args.command == "plan":
        if args.repeats < 2 or args.max_output_tokens < 1:
            parser.error("Use at least two repeats and a positive output budget")
        unknown = set(args.task or ()) - indexed.keys()
        if unknown:
            parser.error(f"Unknown task IDs: {sorted(unknown)}")
        selected = [task for task in tasks if not args.task or task["id"] in args.task]
        write_jsonl(args.output, plan(selected, args.model, args.repeats, args.max_output_tokens))
        return
    schedule = read_jsonl(args.manifest)
    if not schedule:
        parser.error("Manifest is empty")
    selected_ids = {row["task_id"] for row in schedule}
    selected = [task for task in tasks if task["id"] in selected_ids]
    first = schedule[0]
    expected = list(plan(selected, first["model"], max(row["repeat"] for row in schedule),
                         first["max_output_tokens"]))
    if schedule != expected:
        parser.error("Manifest differs from the current task set or expected run order")
    attempts = list(evaluate(schedule, read_jsonl(args.responses), indexed, args.image))
    args.output.mkdir(parents=True, exist_ok=True)
    write_jsonl(args.output / "attempts.jsonl", attempts)
    write_jsonl(args.output / "labels.jsonl", label(selected, attempts))


if __name__ == "__main__":
    main()
