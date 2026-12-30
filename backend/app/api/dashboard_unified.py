from typing import List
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

    # 5. AI Suggestions (real persisted suggestions for current user only)
    ai_suggestions = (
        db.query(AISuggestion)
        .filter(AISuggestion.user_id == current_user.id)
        .order_by(AISuggestion.created_at.desc())
        .all()
    )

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
    """Fetch real persisted AI suggestions for the authenticated user."""
    return (
        db.query(AISuggestion)
        .filter(AISuggestion.user_id == current_user.id)
        .order_by(AISuggestion.created_at.desc())
        .all()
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
