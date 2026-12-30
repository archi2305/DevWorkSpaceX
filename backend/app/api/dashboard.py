from fastapi import APIRouter, Depends
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models.notification import Notification
from app.models.project import Project
from app.models.task import Task
from app.models.user import User
from app.schemas.dashboard import DashboardSummary

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get(
    "/summary",
    response_model=DashboardSummary,
    summary="Get dashboard summary metrics",
    description="Loads aggregate metrics strictly scoped to the authenticated user.",
)
def get_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    projects = (
        db.query(Project)
        .filter(
            or_(
                Project.owner_id == current_user.id,
                Project.members.any(id=current_user.id),
            ),
            Project.is_archived == False,
            Project.is_deleted == False,
        )
        .all()
    )
    active_projects = sum(
        1 for p in projects if (p.status or "").strip().lower() not in {"completed", "done", "archived"}
    )

    completed_tasks = (
        db.query(Task)
        .filter(
            Task.assignee_id == current_user.id,
            Task.completed == True,
            Task.is_deleted == False,
        )
        .count()
    )
    pending_tasks = (
        db.query(Task)
        .filter(
            Task.assignee_id == current_user.id,
            Task.completed == False,
            Task.is_deleted == False,
        )
        .count()
    )
    notifications = (
        db.query(Notification)
        .filter(
            Notification.user_id == current_user.id,
            Notification.is_read == False,
        )
        .count()
    )

    member_ids = {current_user.id}
    for p in projects:
        member_ids.add(p.owner_id)
        for m in p.members:
            member_ids.add(m.id)

    return {
        "active_projects": active_projects,
        "completed_tasks": completed_tasks,
        "pending_tasks": pending_tasks,
        "notifications": notifications,
        "team_members": len(member_ids),
    }
