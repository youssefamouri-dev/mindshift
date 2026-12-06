"""Train and evaluate the offline ThinkWise selector from real runner exports."""
import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

from runner import EFFORTS, read_jsonl
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline


def load_examples(directory):
    labels = read_jsonl(directory / "labels.jsonl")
    by_task = defaultdict(lambda: defaultdict(list))
    for attempt in read_jsonl(directory / "attempts.jsonl"):
        by_task[attempt["task_id"]][attempt["effort"]].append(attempt)
    examples = []
    for row in labels:
        attempts = by_task[row["id"]]
        repeats = [sorted(item["repeat"] for item in attempts[effort]) for effort in EFFORTS]
        if len(repeats[0]) < 2 or any(values != repeats[0] for values in repeats[1:]):
            continue
        if any(item["verdict"] not in ("pass", "fail") for effort in EFFORTS for item in attempts[effort]):
            continue
        reliable = {effort: all(item["verdict"] == "pass" for item in attempts[effort])
                    for effort in EFFORTS}
        expected = next((effort for effort in EFFORTS if reliable[effort]), None)
        if row["label"] != expected:
            raise ValueError(f"Inconsistent label for {row['id']}")
        examples.append({**row, "runs": dict(attempts), "reliable": reliable})
    return examples


def partition(examples, seed):
    by_paraphrase = defaultdict(set)
    for row in examples:
        by_paraphrase[row["paraphrase_group"]].add(row["family"])
    groups = [row["family"] for row in examples]
    if len(set(groups)) < 3 or any(len(families) > 1 for families in by_paraphrase.values()):
        groups = [row["paraphrase_group"] for row in examples]
    if len(set(groups)) < 3:
        raise ValueError("Need at least three independent groups with complete evaluations.")

    test_splitter = GroupShuffleSplit(n_splits=30, test_size=0.2, random_state=seed)
    for remaining, test in test_splitter.split(examples, groups=groups):
        remaining_groups = [groups[i] for i in remaining]
        val_splitter = GroupShuffleSplit(n_splits=20, test_size=0.25, random_state=seed)
        for train, val in val_splitter.split(remaining, groups=remaining_groups):
            train_labels = {examples[remaining[i]]["label"] for i in train} - {None}
            if len(train_labels) >= 2:
                return ([examples[remaining[i]] for i in train],
                        [examples[remaining[i]] for i in val],
                        [examples[i] for i in test],
                        "family" if groups == [row["family"] for row in examples] else "paraphrase_group")
    raise ValueError("Need more labeled groups to fit at least two classes without split leakage.")


def metrics(rows, choices):
    high_passes = sum(row["reliable"]["high"] for row in rows)
    regressions = sum(row["reliable"]["high"] and not row["reliable"][choice]
                      for row, choice in zip(rows, choices))
    runs = [run for row, choice in zip(rows, choices) for run in row["runs"][choice]]
    return {
        "prompts": len(rows),
        "reliable_prompt_pass_rate": sum(row["reliable"][choice] for row, choice in zip(rows, choices)) / len(rows),
        "attempt_pass_rate": sum(run["verdict"] == "pass" for run in runs) / len(runs),
        "high_passes": high_passes,
        "regressions_vs_high": regressions,
        "regression_rate_when_high_passes": regressions / high_passes if high_passes else None,
        "median_latency_ms": median(run["latency_ms"] for run in runs),
        "median_output_tokens": median(run["output_tokens"] for run in runs),
        "selected_efforts": dict(Counter(choices)),
    }


def predictions(model, rows):
    probabilities = model.predict_proba([row["prompt"] for row in rows])
    return [(str(model.classes_[i]), float(scores[i])) for scores in probabilities
            for i in [scores.argmax()]]


def policy(predicted, threshold):
    return [level if confidence >= threshold else "high" for level, confidence in predicted]


def calibrate(rows, predicted, max_regression):
    if not any(row["reliable"]["high"] for row in rows):
        return 1.01
    candidates = sorted({0.0, 1.01, *(confidence for _, confidence in predicted)})
    feasible = []
    for threshold in candidates:
        selected = policy(predicted, threshold)
        summary = metrics(rows, selected)
        if summary["regression_rate_when_high_passes"] <= max_regression:
            feasible.append((sum(level != "high" for level in selected), -threshold))
    return -max(feasible)[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--max-validation-regression", type=float, default=0.0)
    parser.add_argument("--rules", type=Path, help="JSON mapping of task IDs to real ThinkWise rule outputs")
    parser.add_argument("--model-out", type=Path)
    args = parser.parse_args()
    if not 0 <= args.max_validation_regression <= 1:
        parser.error("Regression limit must be between 0 and 1.")
    try:
        examples = load_examples(args.results)
        train, val, test, grouping = partition(examples, args.seed)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    labeled = [row for row in train if row["label"] is not None]
    model = make_pipeline(TfidfVectorizer(ngram_range=(1, 2)), LogisticRegression(max_iter=1000))
    model.fit([row["prompt"] for row in labeled], [row["label"] for row in labeled])
    val_predictions = predictions(model, val)
    threshold = calibrate(val, val_predictions, args.max_validation_regression)
    selected = policy(predictions(model, test), threshold)
    report = {
        "grouping": grouping, "seed": args.seed, "confidence_threshold": threshold,
        "splits": {name: [row["id"] for row in rows]
                   for name, rows in (("train", train), ("validation", val), ("test", test))},
        "validation": metrics(val, policy(val_predictions, threshold)),
        "test": {"selector": metrics(test, selected),
                 "always_high": metrics(test, ["high"] * len(test))},
    }
    if args.rules:
        rules = json.loads(args.rules.read_text(encoding="utf-8"))
        if any(rules.get(row["id"]) not in EFFORTS for row in test):
            parser.error("Rules file must provide low, medium or high for every test task ID.")
        report["test"]["thinkwise_rules"] = metrics(test, [rules[row["id"]] for row in test])
    args.report.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    if args.model_out:
        import joblib
        joblib.dump({"model": model, "confidence_threshold": threshold}, args.model_out)


if __name__ == "__main__":
    main()
