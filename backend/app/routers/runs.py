"""Run history API: list, open and delete your own past runs (login required).

Everyone only ever sees their own runs: every query filters by the logged-in user,
and someone else's run id answers 404 (not 403), so ids can't be probed.
"""
import json

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import Run, RunEvent, User
from ..schemas import RunOut, RunSummary

router = APIRouter(prefix="/runs", tags=["runs"])


def _summary(run: Run) -> dict:
    return {**{c: getattr(run, c) for c in RunSummary.model_fields if c != "has_report"}, "has_report": bool(run.report)}


def _own_run(run_id: int, user: User, db: Session) -> Run:
    run = db.get(Run, run_id)
    if run is None or run.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run not found")
    return run


@router.get("", response_model=list[RunSummary])
def list_runs(
    limit: int = Query(50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Your runs, newest first."""
    runs = db.scalars(
        select(Run).where(Run.user_id == user.id).order_by(Run.created_at.desc(), Run.id.desc()).limit(limit)
    )
    return [_summary(r) for r in runs]


@router.get("/{run_id}", response_model=RunOut)
def get_run(run_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    run = _own_run(run_id, user, db)
    rows = db.scalars(select(RunEvent.data).where(RunEvent.run_id == run.id).order_by(RunEvent.seq))
    return {**_summary(run), "report": run.report, "error": run.error, "events": [json.loads(d) for d in rows]}


@router.delete("/{run_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_run(run_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    run = _own_run(run_id, user, db)
    if run.status == "running":
        raise HTTPException(status.HTTP_409_CONFLICT, "This run is still going")
    # Delete the events ourselves: SQLite ignores "ondelete" unless foreign keys are switched on.
    db.execute(delete(RunEvent).where(RunEvent.run_id == run.id))
    db.delete(run)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
