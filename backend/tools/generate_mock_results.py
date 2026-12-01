"""Rebuild only the bundled presentation database from a fixed simulation seed."""
import json
import math
import random
import sqlite3
import tempfile
import uuid
from pathlib import Path

DB_DIR = Path(__file__).resolve().parents[1] / "src/main/resources/db"
TASKS = [
    ("kiosk", "kiosk-order", 115, 20, 0.15),
    ("public-service", "moving-in-report", 245, 37, 1.7),
    ("finance", "finance-transfer", 165, 23, 1.1),
]


def identifier(key):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "adapti:mock:v1:" + key))


def populate(db):
    rng = random.Random(20261202)
    db.executescript((DB_DIR / "hesitation.sql").read_text(encoding="utf8"))
    for person in range(160):
        adaptive = person >= 80
        participant = f"mock-{person + 1:03}"
        # Shared difficulty within a person, plus independent service familiarity.
        ability = rng.gauss(0, 0.45)
        start = 1794873600000 + (person % 80) * 3600000
        for service, task, seconds, steps, error_rate in TASKS:
            session = identifier(f"{participant}/{task}")
            difficulty = max(0.55, min(2.2, math.exp(ability + rng.gauss(0, 0.30))))
            score = max(0, round(5 * difficulty + rng.gauss(0, 2.7)))
            level = sum(score >= threshold for threshold in (3, 6, 9)) if adaptive else 0
            help_count = level + (rng.randrange(2) if level else 0)
            effort = difficulty * (1 - level * 0.06)
            stopped = rng.random() < min(0.6, 0.13 * effort**1.6 * seconds / 165)
            fraction = rng.uniform(0.3, 0.9) if stopped else 1
            duration = round(1000 * seconds * effort * rng.uniform(0.8, 1.25) * fraction)
            end = start + duration
            displays = int(level == 3)
            fallback = int(displays and rng.random() < 0.15)
            errors = max(0, round(error_rate * effort * fraction + rng.gauss(0, 0.8)))
            attempt = dict(attemptId=identifier(session + "/attempt"), taskCode=task,
                           status="interrupted" if stopped else "completed", startedAt=start,
                           endedAt=end, startActiveTime=0, durationMs=duration,
                           clicks=round((steps + errors * 2) * fraction * rng.uniform(0.9, 1.35)),
                           errors=errors, automaticHelpCount=help_count, manualHelpCount=0,
                           maxHelpLevel=level, aiDisplayCount=displays-fallback,
                           aiFallbackCount=fallback, aiWaitTotalMs=rng.randint(500, 2800) * displays)
            experiment = dict(runId=identifier(session + "/run"), service=service,
                              mode="adaptive" if adaptive else "baseline", dataset="mock",
                              automaticHelp=adaptive, manualHelp=adaptive, startedAt=start,
                              policyVersion="mock-staged-help-v1", participantId=participant)
            log = dict(type="behavior", logId=session + ":log:1", sessionId=session,
                       screenId=None, screenVisitId=None, activeTime=duration, recordedAt=end,
                       ruleVersion="target-help-1.2", experiment=experiment,
                       event=dict(type="task_attempt_snapshot", attempt=attempt))
            db.execute("""INSERT INTO hesitation_log
                (log_id,session_id,log_sequence,log_type,active_time,recorded_at,rule_version,payload_json,received_at)
                VALUES (?,?,1,'behavior',?,?,?,?,?)""",
                       (log["logId"], session, duration, end, log["ruleVersion"],
                        json.dumps(log, separators=(",", ":")), end))
            start = end + rng.randint(60_000, 240_000)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=DB_DIR) as directory:
        output = Path(directory) / "mock-results.sqlite"
        db = sqlite3.connect(output)
        try:
            with db:
                populate(db)
        finally:
            db.close()
        output.replace(DB_DIR / output.name)
