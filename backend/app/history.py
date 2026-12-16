"""Run history: saves each live run (task, how it ended, report) for its user.

Simple version: when a run starts we add a row with status "running". Every event
the runner streams also passes through a Recorder, which keeps a running total of
tokens and notices the end (`run_done`) or a failure (`error`). When the run is over
the row is updated once with the final status and report.

The Recorder opens a short database session for each write instead of holding one
for the whole run, so a slow run never keeps the database busy.
"""
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import update

from .db import SessionLocal
from .models import Run


class Recorder:
    def __init__(self, user_id: int, task: str) -> None:
        self.started = time.monotonic()
        self.tokens = 0
        self.error: str | None = None
        self.report = ""
        self.ended: str | None = None  # final status, once known
        with SessionLocal() as db:
            run = Run(user_id=user_id, task=task)
            db.add(run)
            db.commit()
            self.run_id = run.id

    def see(self, event: dict) -> None:
        """Look at one streamed event and remember what matters for the history."""
        self.tokens += int(event.get("tokens") or 0)
        kind = event.get("type")
        if kind == "error" and self.error is None:
            self.error = str(event.get("text") or "Unknown error")
        elif kind == "run_done":
            self.report = str(event.get("report") or "")
            if self.report:
                self.ended = "done"
            else:
                self.ended = "error"
                self.error = self.error or str(event.get("text") or "The run ended without a report.")

    def finish(self, fallback: str = "stopped") -> None:
        """Write the final row. `fallback` is used if the run never sent `run_done`."""
        status = self.ended or fallback
        with SessionLocal() as db:
            db.execute(
                update(Run)
                .where(Run.id == self.run_id)
                .values(
                    status=status,
                    report=self.report,
                    error=self.error if status != "done" else None,
                    tokens=self.tokens,
                    seconds=round(time.monotonic() - self.started, 2),
                    finished_at=datetime.now(timezone.utc),
                )
            )
            db.commit()


def mark_interrupted(older_than: timedelta = timedelta(0)) -> None:
    """On server start: runs still marked "running" were cut off by a restart.

    `older_than` spares newer runs, for hosts where another copy of the backend may still be working on them.
    """
    with SessionLocal() as db:
        db.execute(
            update(Run)
            .where(Run.status == "running", Run.created_at <= datetime.now(timezone.utc) - older_than)
            .values(status="stopped", error="The server restarted during this run.")
        )
        db.commit()
