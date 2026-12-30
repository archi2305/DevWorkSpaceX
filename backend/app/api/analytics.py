import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models.activity import ActivityLog
from app.models.project import Project
from app.models.task import Task
from app.models.user import User

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/summary", summary="Get aggregated workspace analytics")
def get_analytics_summary(
    project_id: Optional[uuid.UUID] = None,
    workspace_id: Optional[uuid.UUID] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Exposes SQL-aggregated metrics strictly scoped to the authenticated user's projects, tasks, and activity logs.
    """
    today = datetime.utcnow()

    # Determine projects accessible by the authenticated user
    projects_query = db.query(Project).filter(
        or_(
            Project.owner_id == current_user.id,
            Project.members.any(id=current_user.id),
        ),
        Project.is_deleted == False,
        Project.is_archived == False,
    )
    if project_id:
        projects_query = projects_query.filter(Project.id == project_id)
        if not projects_query.first():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have access to this project.",
            )
    elif workspace_id:
        projects_query = projects_query.filter(Project.workspace_id == workspace_id)

    accessible_projects = projects_query.all()
    accessible_project_ids = [p.id for p in accessible_projects]

    # Task scope filters
    task_filters = [Task.is_deleted == False, Task.is_archived == False]
    if project_id:
        task_filters.append(Task.project_id == project_id)
    elif accessible_project_ids:
        task_filters.append(
            or_(
                Task.project_id.in_(accessible_project_ids),
                Task.assignee_id == current_user.id,
            )
        )
    else:
        task_filters.append(Task.assignee_id == current_user.id)

    if start_date:
        try:
            start_dt = datetime.fromisoformat(start_date.replace("Z", ""))
            task_filters.append(Task.created_at >= start_dt)
        except ValueError:
            pass
    if end_date:
        try:
            end_dt = datetime.fromisoformat(end_date.replace("Z", "")) + timedelta(days=1)
            task_filters.append(Task.created_at <= end_dt)
        except ValueError:
            pass

    # 1. Overdue tasks scanner
    all_incomplete_tasks = (
        db.query(Task)
        .filter(*task_filters, Task.completed == False, Task.due_date != None)
        .all()
    )
    overdue_count = 0
    overdue_tasks = []
    for t in all_incomplete_tasks:
        try:
            task_date = datetime.fromisoformat(t.due_date.replace("Z", ""))
            if task_date.date() < today.date():
                overdue_count += 1
                days_over = (today.date() - task_date.date()).days
                overdue_tasks.append({
                    "title": t.title,
                    "due_date": t.due_date[:10],
                    "days_overdue": days_over,
                })
        except Exception:
            pass
    overdue_tasks.sort(key=lambda x: x["days_overdue"], reverse=True)
    overdue_tasks = overdue_tasks[:5]

    # 2. Project Progressions
    project_progress = []
    for p in accessible_projects:
        total_tasks = (
            db.query(func.count(Task.id))
            .filter(Task.project_id == p.id, Task.is_deleted == False, Task.is_archived == False)
            .scalar()
            or 0
        )
        done_tasks = (
            db.query(func.count(Task.id))
            .filter(Task.project_id == p.id, Task.is_deleted == False, Task.is_archived == False, Task.completed == True)
            .scalar()
            or 0
        )
        project_progress.append({
            "project_name": p.name,
            "progress": p.progress,
            "status": p.status,
            "total_tasks": total_tasks,
            "completed_tasks": done_tasks,
        })

    # 3. Completed Tasks Trend (last 7 days)
    completed_trend = []
    for i in range(6, -1, -1):
        day = today - timedelta(days=i)
        day_start = datetime(day.year, day.month, day.day, 0, 0, 0)
        day_end = datetime(day.year, day.month, day.day, 23, 59, 59)
        count = (
            db.query(func.count(Task.id))
            .filter(*task_filters, Task.completed == True, Task.updated_at >= day_start, Task.updated_at <= day_end)
            .scalar()
            or 0
        )
        completed_trend.append({"date": day.strftime("%Y-%m-%d"), "count": count})

    # 4. Velocity estimation (last 4 weeks)
    velocity_data = []
    for week_idx in range(4):
        w_start = today - timedelta(days=(week_idx + 1) * 7)
        w_end = today - timedelta(days=week_idx * 7)
        completed_in_week = (
            db.query(func.count(Task.id))
            .filter(*task_filters, Task.completed == True, Task.updated_at >= w_start, Task.updated_at <= w_end)
            .scalar()
            or 0
        )
        velocity_data.append({"week": f"Week -{week_idx}", "completed": completed_in_week})
    velocity_data.reverse()

    # 5. Burn-down timeline (last 10 days)
    burndown_data = []
    total_active_tasks = db.query(func.count(Task.id)).filter(*task_filters).scalar() or 0
    for i in range(9, -1, -1):
        day_limit = today - timedelta(days=i)
        completed_after = (
            db.query(func.count(Task.id))
            .filter(*task_filters, Task.completed == True, Task.updated_at > day_limit)
            .scalar()
            or 0
        )
        created_after = (
            db.query(func.count(Task.id))
            .filter(*task_filters, Task.created_at > day_limit)
            .scalar()
            or 0
        )
        remaining = completed_after + created_after
        ideal = int(total_active_tasks * (i / 10))
        burndown_data.append({
            "day": day_limit.strftime("%b %d"),
            "remaining": max(0, remaining),
            "ideal": ideal,
        })

    # 6. Team Workloads scoped to members in user's projects + self
    member_ids = {current_user.id}
    for p in accessible_projects:
        member_ids.add(p.owner_id)
        for m in p.members:
            member_ids.add(m.id)
    members = db.query(User).filter(User.id.in_(member_ids)).all()
    workload_data = []
    for m in members:
        assigned = db.query(func.count(Task.id)).filter(*task_filters, Task.assignee_id == m.id).scalar() or 0
        done = db.query(func.count(Task.id)).filter(*task_filters, Task.assignee_id == m.id, Task.completed == True).scalar() or 0
        if assigned > 0:
            workload_data.append({
                "member_name": m.full_name,
                "assigned": assigned,
                "completed": done,
                "pending": assigned - done,
            })

    # 7. Most Active Members scoped to accessible collaborators
    active_members = []
    activity_aggregation = (
        db.query(User.full_name, func.count(ActivityLog.id).label("actions"))
        .join(ActivityLog, ActivityLog.user_id == User.id)
        .filter(ActivityLog.user_id.in_(member_ids))
        .group_by(User.full_name)
        .order_by(func.count(ActivityLog.id).desc())
        .limit(5)
        .all()
    )
    for row in activity_aggregation:
        active_members.append({"name": row[0], "actions": row[1]})

    # 8. Core KPIs
    active_tasks_count = db.query(func.count(Task.id)).filter(*task_filters, Task.completed == False).scalar() or 0
    completed_tasks_count = db.query(func.count(Task.id)).filter(*task_filters, Task.completed == True).scalar() or 0
    total_tasks_count = active_tasks_count + completed_tasks_count
    completion_rate = round((completed_tasks_count / total_tasks_count * 100), 1) if total_tasks_count > 0 else 0.0
    productivity_score = max(0, min(100, int(completion_rate - (overdue_count * 5)))) if total_tasks_count > 0 else 0

    seven_days_ago = today - timedelta(days=7)
    weekly_activity = (
        db.query(func.count(ActivityLog.id))
        .filter(ActivityLog.user_id == current_user.id, ActivityLog.created_at >= seven_days_ago)
        .scalar()
        or 0
    )
    thirty_days_ago = today - timedelta(days=30)
    monthly_activity = (
        db.query(func.count(ActivityLog.id))
        .filter(ActivityLog.user_id == current_user.id, ActivityLog.created_at >= thirty_days_ago)
        .scalar()
        or 0
    )

    return {
        "overdue_count": overdue_count,
        "project_progress": project_progress,
        "completed_trend": completed_trend,
        "velocity": velocity_data,
        "burndown": burndown_data,
        "workload": workload_data,
        "most_active_members": active_members,
        "overdue_tasks": overdue_tasks,
        "active_tasks_count": active_tasks_count,
        "completed_tasks_count": completed_tasks_count,
        "completion_rate": completion_rate,
        "productivity_score": productivity_score,
        "weekly_activity": weekly_activity,
        "monthly_activity": monthly_activity,
    }
