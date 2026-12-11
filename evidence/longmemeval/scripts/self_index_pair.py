#!/usr/bin/env python3
"""Pair two cortex-memory artifacts question by question and emit the evidence block.

    python3 evidence/longmemeval/scripts/self_index_pair.py control.json treatment.json \
        > evidence/longmemeval/self-index-pair.json

## What it refuses to do

It will not pair artifacts that disagree about the corpus, the reader, the judge, or the question ids.
Those four are not style checks: §13.312 is the round that compared two artifacts graded by two judges as
if one instrument had produced both, and a corpus served from a moving branch makes two runs two datasets.
Each refusal names which of the four failed rather than reporting a number that cannot be attributed.

## Which statistic is the reading

`S9` is registered in questions, not points: the per-question mean over four repetitions, differenced
across the two arms, is the number the matrix reads. The discordant split and the exact McNemar p-value
are printed beside it because a mean can move without any question moving (four repetitions at 0.5 each
is not the same reading as two questions at 1.0), and the per-question means are what tell the two apart.

The per-question verdict used for the discordant split is the **majority of repetitions**, and the
first-repetition verdict is printed beside it: this arm's own artifacts report the first repetition as
`feature.metrics` and the mean as `ablation.delta`, and confusing the two is a documented defect
(§13.41.5). Both are here, labelled, so a reader can see which one they are quoting.
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path


def load(path: Path) -> dict:
    return json.loads(path.read_text())


def bit_runs(report: dict) -> list[str]:
    """The per-repetition correctness bitstrings, one character per question in `questions` order."""
    bits = (report.get("ablation") or {}).get("featureCorrectByRun") or []
    if not bits:
        raise SystemExit(f"{report.get('revision', {}).get('runId')}: no featureCorrectByRun")
    return list(bits)


def verdicts(report: dict) -> dict[str, list[bool]]:
    """question id -> the per-repetition verdicts, in repetition order."""
    runs = bit_runs(report)
    out: dict[str, list[bool]] = {}
    for index, question in enumerate(report["questions"]):
        out[question["questionId"]] = [bits[index] == "1" for bits in runs]
    return out


def wilson(successes: float, total: int, z: float = 1.96) -> tuple[float, float]:
    p = successes / total
    denominator = 1 + z * z / total
    centre = (p + z * z / (2 * total)) / denominator
    half = z * math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / denominator
    return (centre - half, centre + half)


def mcnemar_exact(b: int, c: int) -> float:
    """Two-sided exact binomial test on the discordant pairs."""
    n = b + c
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, k) for k in range(0, min(b, c) + 1)) / 2**n
    return min(1.0, 2 * tail)


def identity(report: dict) -> dict:
    config = report.get("memoryArmConfig") or {}
    reader = config.get("reader") or {}
    judge = config.get("judge") or {}
    return {
        "corpus": report.get("datasetFingerprint"),
        "questions": report.get("questionCount"),
        "repetitions": len(bit_runs(report)),
        "reader": f"{reader.get('providerId')}:{reader.get('model')}",
        "judge": f"{judge.get('providerId')}:{judge.get('model')}#{judge.get('source')}",
        "relevanceSignal": config.get("relevanceSignal"),
        "runId": (report.get("revision") or {}).get("runId"),
        "sha": (report.get("revision") or {}).get("sha"),
        "generatedAt": report.get("generatedAt"),
    }


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        raise SystemExit(__doc__)
    control_path, treatment_path = (Path(p) for p in argv)
    control, treatment = load(control_path), load(treatment_path)
    left, right = identity(control), identity(treatment)

    for field in ("corpus", "questions", "repetitions", "reader", "judge"):
        if left[field] != right[field]:
            raise SystemExit(
                f"cannot pair: {field} differs ({left[field]!r} control vs {right[field]!r} treatment)"
            )

    a, b = verdicts(control), verdicts(treatment)
    if set(a) != set(b):
        only_left = sorted(set(a) - set(b))[:5]
        only_right = sorted(set(b) - set(a))[:5]
        raise SystemExit(f"cannot pair: question ids differ (control only {only_left}, treatment only {only_right})")

    ids = sorted(a)
    repetitions = left["repetitions"]
    means_left = {q: sum(a[q]) / repetitions for q in ids}
    means_right = {q: sum(b[q]) / repetitions for q in ids}
    delta = sum(means_right[q] - means_left[q] for q in ids)

    def majority(runs: list[bool]) -> bool:
        return sum(runs) * 2 > len(runs)

    lost = [q for q in ids if majority(a[q]) and not majority(b[q])]
    won = [q for q in ids if not majority(a[q]) and majority(b[q])]

    first_left = sum(1 for q in ids if a[q][0]) / len(ids)
    first_right = sum(1 for q in ids if b[q][0]) / len(ids)
    mean_left = sum(means_left.values()) / len(ids)
    mean_right = sum(means_right.values()) / len(ids)

    capability: dict[str, dict] = {}
    for question in control["questions"]:
        qid = question["questionId"]
        bucket = capability.setdefault(question["capability"], {"total": 0, "control": 0.0, "treatment": 0.0})
        bucket["total"] += 1
        bucket["control"] += means_left[qid]
        bucket["treatment"] += means_right[qid]
    for bucket in capability.values():
        bucket["deltaQuestions"] = round(bucket["treatment"] - bucket["control"], 2)
        bucket["control"] = round(bucket["control"], 2)
        bucket["treatment"] = round(bucket["treatment"], 2)

    index = (treatment.get("memoryArmConfig") or {}).get("selfIndex") or {}
    turns = index.get("turns") or 0
    texts = index.get("embedTexts") or 0

    by_id = {question["questionId"]: question for question in treatment["questions"]}
    digest_equal = digest_checked = 0
    for left_q in control["questions"]:
        right_q = by_id[left_q["questionId"]]
        if left_q.get("deliveredPromptChars") != right_q.get("deliveredPromptChars"):
            continue
        digest_checked += 1
        if left_q.get("promptDigest") == right_q.get("promptDigest"):
            digest_equal += 1

    result = {
        "$comment": (
            "S9 at its registered instrument: one dispatch per signal at one commit, 500 questions x 4 "
            "repetitions, paired by question id. Bars and decisions were written before the runs in "
            "cortex/docs/PREREGISTRATION-SELF-INDEX-REGISTERED.md."
        ),
        "registration": "cortex/docs/PREREGISTRATION-SELF-INDEX-REGISTERED.md",
        "control": left,
        "treatment": right,
        "dataset": {"fingerprint": left["corpus"], "questions": left["questions"], "repetitions": repetitions},
        "accuracy": {
            "control": {
                "mean": round(mean_left, 4),
                "firstRepetition": round(first_left, 4),
                "wilson95": [round(x, 4) for x in wilson(mean_left * len(ids), len(ids))],
            },
            "treatment": {
                "mean": round(mean_right, 4),
                "firstRepetition": round(first_right, 4),
                "wilson95": [round(x, 4) for x in wilson(mean_right * len(ids), len(ids))],
            },
        },
        "paired": {
            "deltaQuestions": round(delta, 2),
            "deltaQuestionsFirstRepetition": round((first_right - first_left) * len(ids), 2),
            "discordant": {
                "controlCorrectTreatmentWrong": len(lost),
                "treatmentCorrectControlWrong": len(won),
            },
            "mcnemarP": float(f"{mcnemar_exact(len(lost), len(won)):.4g}"),
            "byCapability": capability,
            "readableQuestions": len(ids),
        },
        "selfIndex": {
            "indexes": index.get("indexes"),
            "turns": turns,
            "embedCalls": index.get("embedCalls"),
            "embedTexts": texts,
            "memoHits": index.get("memoHits"),
            "queries": index.get("queries"),
            "reuse": index.get("reuse"),
            "rerankCalls": index.get("rerankCalls"),
            "rerankDegraded": index.get("rerankDegraded"),
            "embedDegraded": index.get("embedDegraded"),
            "textsPerTurn": round(texts / turns, 4) if turns else None,
            "turnsPerIndex": round(turns / index["indexes"], 2) if index.get("indexes") else None,
        },
        "promptDigest": {
            "comparedOnEqualDeliveredChars": digest_checked,
            "identical": digest_equal,
            "differing": digest_checked - digest_equal,
            "note": (
                "S9 moves the order of evidence, so a differing digest is the signal working wherever the "
                "evidence set differs. On questions whose delivered length is identical, a differing digest "
                "is the one shape that would make the delta un-attributable to the ranking, which is why the "
                "two counts are printed rather than one verdict."
            ),
        },
        "spend": {
            "control": (control.get("llmUsage") or {}),
            "treatment": (treatment.get("llmUsage") or {}),
        },
        "inputs": {
            "control": hashlib.sha256(control_path.read_bytes()).hexdigest()[:16],
            "treatment": hashlib.sha256(treatment_path.read_bytes()).hexdigest()[:16],
        },
    }
    print(json.dumps(result, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
