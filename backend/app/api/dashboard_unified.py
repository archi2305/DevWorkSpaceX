from datetime import datetime, timezone
from typing import List
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models.activity import ActivityLog
from app.models.notification import Notification
from app.models.project import Project
from app.models.sprint import Sprint
from app.models.suggestion import AISuggestion
from app.models.task import Task
from app.models.user import User
from app.schemas.dashboard_unified import (
    AISuggestionResponse,
    DashboardUnifiedResponse,
    SprintResponse,
    WorkspaceMemberResponse,
)

router = APIRouter(tags=["Unified Dashboard"])

# Legacy auto-seeded mock recommendation phrases removed from production.
# Existing rows matching these exact strings are filtered non-destructively so
# live dashboards never display fabricated dependency or slow-query claims.
_LEGACY_FAKE_SUGGESTION_MARKERS = (
    "3 slow queries",
    "slow database queries",
    "5 packages",
    "5 outdated dependencies",
    "12 packages",
    "outdated dependencies detected",
    "alembic migrations applied",
    "configure cors headers",
    "add jwt authentication",
)


def _is_legacy_fake_suggestion(suggestion: AISuggestion) -> bool:
    haystack = f"{suggestion.title or ''} {suggestion.description or ''}".lower()
    return any(marker in haystack for marker in _LEGACY_FAKE_SUGGESTION_MARKERS)


def _build_evidence_based_suggestions(
    db: Session,
    current_user: User,
    projects: list,
    project_ids: list,
    task_scope,
    sprint_obj,
) -> List[AISuggestionResponse]:
    """Derive truthful, evidence-backed suggestions directly from PostgreSQL counts."""
    suggestions: List[AISuggestionResponse] = []
    now = datetime.now(timezone.utc)

    def _add(key: str, priority: str, title: str, description: str, action: str, icon: str):
        suggestions.append(
            AISuggestionResponse(
                id=uuid.uuid5(uuid.NAMESPACE_URL, f"devworkspacex:rec:{current_user.id}:{key}"),
                user_id=current_user.id,
                priority=priority,
                title=title,
                description=description,
                action=action,
                icon=icon,
                created_at=now,
            )
        )

    all_open_tasks = (
        db.query(Task)
        .filter(
            task_scope,
            Task.completed == False,
            Task.is_deleted == False,
            Task.is_archived == False,
        )
        .all()
    )

    if not projects:
        _add(
            "no_projects",
            "medium",
            "Create your first project",
            "No active projects exist in your workspace yet. Start by creating a project or generating an architecture blueprint.",
            "Open Projects",
            "FolderPlus",
        )
        return suggestions

    # 1. Projects with zero tasks
    empty_projects = []
    for proj in projects:
        task_count = (
            db.query(func.count(Task.id))
            .filter(Task.project_id == proj.id, Task.is_deleted == False, Task.is_archived == False)
            .scalar()
            or 0
        )
        if task_count == 0:
            empty_projects.append(proj)
    if empty_projects:
        sample = ", ".join(p.name for p in empty_projects[:2])
        count = len(empty_projects)
        _add(
            "empty_projects",
            "medium",
            f"{count} project{'s' if count != 1 else ''} without tasks",
            f"{sample}{' and more' if count > 2 else ''} currently have 0 tasks. Break down deliverables to track real progress.",
            "View Projects",
            "ListTodo",
        )

    # 2. Overdue tasks
    today_iso = now.date().isoformat()
    overdue_count = 0
    for t in all_open_tasks:
        if t.due_date and str(t.due_date)[:10] < today_iso:
            overdue_count += 1
    if overdue_count > 0:
        _add(
            "overdue_tasks",
            "high",
            f"{overdue_count} overdue open task{'s' if overdue_count != 1 else ''}",
            f"{overdue_count} incomplete task{'s' if overdue_count != 1 else ''} in your workspace passed their due date before {today_iso}.",
            "Open Calendar",
            "AlertTriangle",
        )

    # 3. High-priority open tasks
    urgent_count = sum(
        1 for t in all_open_tasks if (t.priority or "").strip().lower() in {"high", "urgent", "critical"}
    )
    if urgent_count > 0:
        _add(
            "high_priority_tasks",
            "high",
            f"{urgent_count} high-priority task{'s' if urgent_count != 1 else ''} open",
            f"Focus sprint capacity on your {urgent_count} high/critical priority task{'s' if urgent_count != 1 else ''} still open.",
            "Open Sprints",
            "Zap",
        )

    # 4. Unassigned open tasks
    unassigned_count = sum(1 for t in all_open_tasks if t.assignee_id is None)
    if unassigned_count > 0:
        _add(
            "unassigned_tasks",
            "low",
            f"{unassigned_count} unassigned task{'s' if unassigned_count != 1 else ''}",
            f"{unassigned_count} open task{'s' if unassigned_count != 1 else ''} have no assignee set yet.",
            "Assign Tasks",
            "Users",
        )

    # 5. Active sprint without story points
    if sprint_obj is not None:
        sprint_tasks = (
            db.query(Task)
            .filter(Task.sprint_id == sprint_obj.id, Task.is_deleted == False)
            .all()
        )
        unpointed = sum(1 for t in sprint_tasks if not t.story_points)
        if sprint_tasks and unpointed == len(sprint_tasks):
            _add(
                "sprint_no_points",
                "medium",
                f"Sprint '{sprint_obj.name}' has 0 story points",
                f"All {len(sprint_tasks)} tasks in your active sprint lack story points. Progress currently falls back to task count.",
                "Open Sprints",
                "TrendingUp",
            )
    elif project_ids:
        _add(
            "no_active_sprint",
            "low",
            "No active sprint running",
            f"You have {len(projects)} active project{'s' if len(projects) != 1 else ''} with no active sprint. Start one to track velocity and burndown.",
            "Plan Sprint",
            "Calendar",
        )

    return suggestions[:4]


@router.get("/dashboard", response_model=DashboardUnifiedResponse)
def get_unified_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Fetch the complete, aggregated dashboard payload strictly scoped to the authenticated user.
    No mock or auto-seeded fake notifications, activities, or suggestions are injected.
    """
    # 1. Projects (unarchived and non-deleted)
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
        .order_by(Project.updated_at.desc())
        .all()
    )
    project_ids = [project.id for project in projects]

    # 2. Upcoming tasks (incomplete, non-deleted, non-archived, belonging to user or their projects)
    task_scope = (
        or_(Task.assignee_id == current_user.id, Task.project_id.in_(project_ids))
        if project_ids
        else (Task.assignee_id == current_user.id)
    )
    tasks = (
        db.query(Task)
        .filter(
            task_scope,
            Task.completed == False,
            Task.is_deleted == False,
            Task.is_archived == False,
        )
        .order_by(Task.created_at.desc())
        .limit(10)
        .all()
    )

    # 3. Activity Timeline (real logs for current user only)
    activities = (
        db.query(ActivityLog)
        .filter(ActivityLog.user_id == current_user.id)
        .order_by(ActivityLog.created_at.desc())
        .limit(8)
        .all()
    )

    # 4. Notifications (real notifications for current user only)
    notifications = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .all()
    )

    # 5. AI Suggestions (real persisted suggestions minus legacy fake seeded rows)
    persisted_suggestions = [
        s
        for s in db.query(AISuggestion)
        .filter(AISuggestion.user_id == current_user.id)
        .order_by(AISuggestion.created_at.desc())
        .all()
        if not _is_legacy_fake_suggestion(s)
    ]

    # 6. Active Sprint Info
    sprint_obj = None
    if project_ids:
        sprint_obj = (
            db.query(Sprint)
            .filter(
                Sprint.project_id.in_(project_ids),
                Sprint.status == "Active",
                Sprint.is_archived == False,
            )
            .order_by(Sprint.start_date.desc().nullslast(), Sprint.created_at.desc())
            .first()
        )

    sprint = None
    if sprint_obj:
        sprint_tasks = (
            db.query(Task)
            .filter(Task.sprint_id == sprint_obj.id, Task.is_deleted == False)
            .all()
        )
        done_tasks = [
            task
            for task in sprint_tasks
            if task.completed or task.status.lower() in {"done", "completed", "closed"}
        ]
        total_story_points = sum(task.story_points or 0 for task in sprint_tasks)
        completed_story_points = sum(task.story_points or 0 for task in done_tasks)
        remaining_story_points = max(total_story_points - completed_story_points, 0)
        completed_sprints = (
            db.query(Sprint)
            .filter(
                Sprint.project_id == sprint_obj.project_id,
                Sprint.status == "Completed",
                Sprint.is_archived == False,
            )
            .order_by(Sprint.end_date.desc().nullslast(), Sprint.updated_at.desc())
            .limit(5)
            .all()
        )
        velocity_values = []
        for completed_sprint in completed_sprints:
            points = (
                db.query(func.coalesce(func.sum(Task.story_points), 0))
                .filter(
                    Task.sprint_id == completed_sprint.id,
                    Task.is_deleted == False,
                    ((Task.completed == True) | (func.lower(Task.status).in_(["done", "completed", "closed"]))),
                )
                .scalar()
                or 0
            )
            velocity_values.append(int(points))
        velocity = round(sum(velocity_values) / len(velocity_values)) if velocity_values else 0
        if total_story_points > 0:
            progress = int((completed_story_points / total_story_points) * 100)
        elif sprint_tasks:
            progress = int((len(done_tasks) / len(sprint_tasks)) * 100)
        else:
            progress = 0

        sprint = {
            "id": sprint_obj.id,
            "project_id": sprint_obj.project_id,
            "name": sprint_obj.name,
            "goal": sprint_obj.goal,
            "start_date": sprint_obj.start_date,
            "end_date": sprint_obj.end_date,
            "status": sprint_obj.status,
            "completed_tasks": len(done_tasks),
            "total_tasks": len(sprint_tasks),
            "completed_story_points": completed_story_points,
            "total_story_points": total_story_points,
            "remaining_story_points": remaining_story_points,
            "velocity": velocity,
            "progress_percentage": progress,
            "created_at": sprint_obj.created_at,
        }

    # 7. Team members scoped strictly to current user + collaborators in shared projects
    member_map = {current_user.id: current_user}
    for proj in projects:
        if proj.owner_id not in member_map:
            owner = db.query(User).filter(User.id == proj.owner_id).first()
            if owner:
                member_map[owner.id] = owner
        for m in proj.members:
            member_map[m.id] = m

    team_members = []
    for u in member_map.values():
        initials = "".join([n[0] for n in u.full_name.split() if n]).upper()[:2]
        team_members.append(
            WorkspaceMemberResponse(
                initials=initials or "U",
                name=u.full_name,
                is_online=(u.id == current_user.id),
            )
        )

    # 8. Core Metrics (real DB counts scoped to user)
    active_projects = sum(
        1 for p in projects if (p.status or "").strip().lower() not in {"completed", "done", "archived"}
    )
    completed_tasks = (
        db.query(Task)
        .filter(
            task_scope,
            Task.completed == True,
            Task.is_deleted == False,
            Task.is_archived == False,
        )
        .count()
    )
    pending_tasks = (
        db.query(Task)
        .filter(
            task_scope,
            Task.completed == False,
            Task.is_deleted == False,
            Task.is_archived == False,
        )
        .count()
    )
    total_tasks_count = completed_tasks + pending_tasks
    completion_rate = int((completed_tasks / total_tasks_count) * 100) if total_tasks_count > 0 else 0

    metrics = {
        "active_projects": active_projects,
        "completed_tasks": completed_tasks,
        "pending_tasks": pending_tasks,
        "registered_users": len(team_members),
        "workspace_completion": completion_rate,
        "completion_rate": completion_rate,
    }

    ai_suggestions = (
        persisted_suggestions
        if persisted_suggestions
        else _build_evidence_based_suggestions(
            db, current_user, projects, project_ids, task_scope, sprint_obj
        )
    )

    return {
        "user": current_user,
        "metrics": metrics,
        "recentProjects": projects[:8],
        "recentTasks": tasks,
        "recentActivities": activities,
        "workspaceHealth": metrics,
        "notifications": notifications,
        "sprint": sprint,
        "aiSuggestions": ai_suggestions,
        "teamMembers": team_members,
    }


@router.get("/ai/suggestions", response_model=List[AISuggestionResponse])
def get_ai_suggestions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch real persisted (or evidence-backed) AI suggestions for the authenticated user."""
    persisted = [
        s
        for s in db.query(AISuggestion)
        .filter(AISuggestion.user_id == current_user.id)
        .order_by(AISuggestion.created_at.desc())
        .all()
        if not _is_legacy_fake_suggestion(s)
    ]
    if persisted:
        return persisted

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
    project_ids = [p.id for p in projects]
    task_scope = (
        or_(Task.assignee_id == current_user.id, Task.project_id.in_(project_ids))
        if project_ids
        else (Task.assignee_id == current_user.id)
    )
    sprint_obj = None
    if project_ids:
        sprint_obj = (
            db.query(Sprint)
            .filter(
                Sprint.project_id.in_(project_ids),
                Sprint.status == "Active",
                Sprint.is_archived == False,
            )
            .order_by(Sprint.start_date.desc().nullslast(), Sprint.created_at.desc())
            .first()
        )
    return _build_evidence_based_suggestions(
        db, current_user, projects, project_ids, task_scope, sprint_obj
    )


@router.get("/dashboard/sprint", response_model=SprintResponse)
def get_active_sprint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch active sprint stats for the authenticated user."""
    project_ids = [
        project.id
        for project in db.query(Project)
        .filter(
            or_(
                Project.owner_id == current_user.id,
                Project.members.any(id=current_user.id),
            ),
            Project.is_archived == False,
            Project.is_deleted == False,
        )
        .all()
    ]
    sprint_obj = None
    if project_ids:
        sprint_obj = (
            db.query(Sprint)
            .filter(
                Sprint.project_id.in_(project_ids),
                Sprint.status == "Active",
                Sprint.is_archived == False,
            )
            .order_by(Sprint.start_date.desc().nullslast(), Sprint.created_at.desc())
            .first()
        )
    if not sprint_obj:
        raise HTTPException(status_code=404, detail="Active sprint not found")

    sprint_tasks = (
        db.query(Task)
        .filter(Task.sprint_id == sprint_obj.id, Task.is_deleted == False)
        .all()
    )
    done_tasks = [
        task
        for task in sprint_tasks
        if task.completed or task.status.lower() in {"done", "completed", "closed"}
    ]
    total_story_points = sum(task.story_points or 0 for task in sprint_tasks)
    completed_story_points = sum(task.story_points or 0 for task in done_tasks)
    remaining_story_points = max(total_story_points - completed_story_points, 0)
    progress = int((completed_story_points / total_story_points) * 100) if total_story_points else 0
    ai_suggestions = (
        persisted_suggestions
        if persisted_suggestions
        else _build_evidence_based_suggestions(
            db, current_user, projects, project_ids, task_scope, sprint_obj
        )
    )

    return {
        "id": sprint_obj.id,
        "project_id": sprint_obj.project_id,
        "name": sprint_obj.name,
        "goal": sprint_obj.goal,
        "start_date": sprint_obj.start_date,
        "end_date": sprint_obj.end_date,
        "status": sprint_obj.status,
        "completed_tasks": len(done_tasks),
        "total_tasks": len(sprint_tasks),
        "completed_story_points": completed_story_points,
        "total_story_points": total_story_points,
        "remaining_story_points": remaining_story_points,
        "velocity": 0,
        "progress_percentage": progress,
        "created_at": sprint_obj.created_at,
    }
