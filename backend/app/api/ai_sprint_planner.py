"""
AI Sprint Planner API Endpoints

REST API for Groq-powered sprint planning features.
Uses the existing ai_conversations / ai_messages tables (app.models.ai)
to avoid duplicate SQLAlchemy metadata or destructive schema changes.
"""

import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models.ai import AIConversation, AIMessage
from app.models.project import Project
from app.models.task import Task
from app.models.user import User
from app.services.ai_sprint_planner import ai_sprint_planner

router = APIRouter(prefix="/ai/sprint-planner", tags=["AI Sprint Planner"])


def _verify_project_access(db: Session, project_id: uuid.UUID, current_user: User) -> Project:
    project = db.query(Project).filter(Project.id == project_id, Project.is_deleted == False).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    if project.owner_id != current_user.id and not any(m.id == current_user.id for m in project.members):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project.")
    return project


def _accessible_project_ids(db: Session, current_user: User) -> List[uuid.UUID]:
    projects = (
        db.query(Project.id)
        .filter(
            (Project.owner_id == current_user.id) | (Project.members.any(id=current_user.id)),
            Project.is_deleted == False,
        )
        .all()
    )
    return [p[0] for p in projects]


def _verify_task_access(db: Session, task_id: uuid.UUID, current_user: User) -> Task:
    task = db.query(Task).filter(Task.id == task_id, Task.is_deleted == False).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    if task.project_id:
        _verify_project_access(db, task.project_id, current_user)
    elif task.assignee_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this task.")
    return task


class BacklogAnalysisRequest(BaseModel):
    project_id: uuid.UUID
    sprint_id: Optional[uuid.UUID] = None


class SprintGenerationRequest(BaseModel):
    project_id: uuid.UUID
    capacity: int = Field(default=8, ge=1, le=20, description="Number of tasks for the sprint")
    sprint_duration_weeks: int = Field(default=2, ge=1, le=4, description="Sprint duration in weeks")


class StoryPointEstimationRequest(BaseModel):
    task_id: uuid.UUID


class PrioritySuggestionRequest(BaseModel):
    task_id: uuid.UUID
    context: Optional[dict] = None


class RiskIdentificationRequest(BaseModel):
    task_ids: List[uuid.UUID]


class SprintGoalGenerationRequest(BaseModel):
    task_ids: List[uuid.UUID]


class ConversationMessage(BaseModel):
    role: str = Field(..., description="user or assistant")
    content: str
    timestamp: Optional[str] = None


class SaveConversationRequest(BaseModel):
    conversation_type: str
    context: Optional[dict] = None
    messages: List[ConversationMessage]
    summary: Optional[str] = None
    tokens_used: int = 0


@router.post("/analyze-backlog", summary="Analyze project backlog")
async def analyze_backlog(
    request: BacklogAnalysisRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_project_access(db, request.project_id, current_user)
    tasks = (
        db.query(Task)
        .filter(
            Task.project_id == request.project_id,
            Task.is_deleted == False,
            Task.is_archived == False,
        )
        .all()
    )
    task_dicts = [
        {
            "id": str(t.id),
            "title": t.title,
            "description": t.description or "",
            "priority": t.priority,
            "status": t.status,
            "completed": t.completed,
            "story_points": t.story_points,
        }
        for t in tasks
    ]
    return await ai_sprint_planner.analyze_backlog(task_dicts)


@router.post("/generate-sprint", summary="Generate AI-powered sprint plan")
async def generate_sprint(
    request: SprintGenerationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_project_access(db, request.project_id, current_user)
    tasks = (
        db.query(Task)
        .filter(
            Task.project_id == request.project_id,
            Task.is_deleted == False,
            Task.is_archived == False,
            Task.completed == False,
        )
        .all()
    )
    task_dicts = [
        {
            "id": str(t.id),
            "title": t.title,
            "description": t.description or "",
            "priority": t.priority,
            "status": t.status,
            "story_points": t.story_points,
        }
        for t in tasks
    ]
    return await ai_sprint_planner.generate_sprint(task_dicts, request.capacity)


@router.post("/estimate-story-points", summary="Estimate story points for a task")
async def estimate_story_points(
    request: StoryPointEstimationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = _verify_task_access(db, request.task_id, current_user)
    estimated_points = await ai_sprint_planner.estimate_story_points({
        "id": str(task.id),
        "title": task.title,
        "description": task.description or "",
        "priority": task.priority,
    })
    return {
        "task_id": str(task.id),
        "estimated_story_points": estimated_points,
        "current_story_points": task.story_points,
    }


@router.post("/suggest-priority", summary="Suggest priority for a task")
async def suggest_priority(
    request: PrioritySuggestionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = _verify_task_access(db, request.task_id, current_user)
    suggested_priority = await ai_sprint_planner.suggest_priority(
        {
            "id": str(task.id),
            "title": task.title,
            "description": task.description or "",
            "priority": task.priority,
        },
        request.context or {},
    )
    return {
        "task_id": str(task.id),
        "suggested_priority": suggested_priority,
        "current_priority": task.priority,
    }


@router.post("/identify-risks", summary="Identify sprint risks")
async def identify_risks(
    request: RiskIdentificationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    allowed_projects = _accessible_project_ids(db, current_user)
    query = db.query(Task).filter(Task.id.in_(request.task_ids), Task.is_deleted == False)
    if allowed_projects:
        query = query.filter((Task.project_id.in_(allowed_projects)) | (Task.assignee_id == current_user.id))
    else:
        query = query.filter(Task.assignee_id == current_user.id)
    tasks = query.all()
    task_dicts = [
        {
            "id": str(t.id),
            "title": t.title,
            "description": t.description or "",
            "priority": t.priority,
            "story_points": t.story_points,
        }
        for t in tasks
    ]
    risks = await ai_sprint_planner.identify_risks(task_dicts)
    return {"risks": risks, "total_risks": len(risks)}


@router.post("/generate-sprint-goal", summary="Generate sprint goal")
async def generate_sprint_goal(
    request: SprintGoalGenerationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    allowed_projects = _accessible_project_ids(db, current_user)
    query = db.query(Task).filter(Task.id.in_(request.task_ids), Task.is_deleted == False)
    if allowed_projects:
        query = query.filter((Task.project_id.in_(allowed_projects)) | (Task.assignee_id == current_user.id))
    else:
        query = query.filter(Task.assignee_id == current_user.id)
    tasks = query.all()
    task_dicts = [
        {
            "id": str(t.id),
            "title": t.title,
            "description": t.description or "",
        }
        for t in tasks
    ]
    sprint_goal = await ai_sprint_planner.generate_sprint_goal(task_dicts)
    return {"sprint_goal": sprint_goal, "task_count": len(task_dicts)}


@router.post("/conversations", summary="Save AI conversation")
async def save_conversation(
    request: SaveConversationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = AIConversation(
        user_id=current_user.id,
        title=(request.summary or request.conversation_type or "Sprint Planning")[:250],
    )
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    for msg in request.messages:
        db.add(AIMessage(conversation_id=conversation.id, role=msg.role, content=msg.content))
    db.commit()
    return {
        "conversation_id": str(conversation.id),
        "created_at": conversation.created_at.isoformat(),
    }


@router.get("/conversations", summary="Get user's AI conversations")
async def get_conversations(
    limit: int = 20,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversations = (
        db.query(AIConversation)
        .filter(AIConversation.user_id == current_user.id)
        .order_by(AIConversation.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": str(conv.id),
            "conversation_type": "sprint_planning",
            "context": {},
            "summary": conv.title,
            "tokens_used": 0,
            "created_at": conv.created_at.isoformat(),
            "updated_at": conv.created_at.isoformat(),
        }
        for conv in conversations
    ]


@router.get("/conversations/{conversation_id}", summary="Get specific conversation")
async def get_conversation(
    conversation_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = (
        db.query(AIConversation)
        .filter(AIConversation.id == conversation_id, AIConversation.user_id == current_user.id)
        .first()
    )
    if not conversation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    return {
        "id": str(conversation.id),
        "conversation_type": "sprint_planning",
        "context": {},
        "messages": [
            {"role": m.role, "content": m.content, "timestamp": m.created_at.isoformat()}
            for m in conversation.messages
        ],
        "summary": conversation.title,
        "tokens_used": 0,
        "created_at": conversation.created_at.isoformat(),
        "updated_at": conversation.created_at.isoformat(),
    }
