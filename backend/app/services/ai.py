import logging
import json
import uuid
from datetime import datetime, timezone
from typing import List, Dict, Optional

from fastapi import HTTPException, status
from groq import Groq
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.activity import ActivityLog
from app.models.ai import AIConversation, AIMessage, Blueprint
from app.models.document import Document
from app.models.milestone import Milestone
from app.models.project import Project
from app.models.sprint import Sprint
from app.models.task import Task
from app.models.user import User

logger = logging.getLogger(__name__)

SYSTEM_INSTRUCTIONS = (
    "You are DevWorkspace X AI, an expert software architect and engineering copilot integrated into a project management workspace. "
    "Help users manage projects and tasks, plan sprints, identify blockers, review architecture, and write documentation. "
    "Ground ALL workspace answers strictly in the provided workspace context snapshot for the authenticated user (projects, tasks, sprints including Planned/Active/Completed, milestones, blueprints, documents, members, and recent activity). "
    "Cite exact names, statuses, counts, and story points from the snapshot. "
    "Never invent fake project names, sprints, metrics, slow queries, or outdated packages. "
    "If a category has no records yet, explicitly state that none exist and suggest a concrete next step. "
    "Format responses cleanly using concise Markdown (headings, lists, tables, and fenced code blocks when helpful)."
)


class AIService:
    @staticmethod
    def _get_groq_client() -> Groq:
        if not settings.GROQ_API_KEY:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq AI is not configured on this server (missing GROQ_API_KEY).",
            )
        try:
            return Groq(api_key=settings.GROQ_API_KEY, timeout=60.0, max_retries=2)
        except Exception as exc:
            logger.error("Failed to initialize Groq client: %s", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to initialize Groq AI client.",
            )

    @staticmethod
    def _get_workspace_context(db: Session, user_id: Optional[uuid.UUID] = None) -> str:
        """
        Gathers authorized PostgreSQL workspace records strictly scoped to the authenticated user.
        Includes projects, tasks, sprints (Planned/Active/Completed), milestones, blueprints,
        documentation, team members, and recent activity logs.
        Note: This is deterministic SQL context injection, NOT vector-embedding RAG.
        """
        if user_id is None:
            return "Workspace Context Snapshot: No authenticated user scope provided."

        projects = (
            db.query(Project)
            .filter(
                or_(
                    Project.owner_id == user_id,
                    Project.members.any(id=user_id),
                ),
                Project.is_deleted == False,
            )
            .order_by(Project.updated_at.desc())
            .limit(40)
            .all()
        )
        project_ids = [p.id for p in projects]
        project_name_by_id = {p.id: p.name for p in projects}

        if project_ids:
            tasks = (
                db.query(Task)
                .filter(
                    or_(
                        Task.project_id.in_(project_ids),
                        Task.assignee_id == user_id,
                    ),
                    Task.is_deleted == False,
                )
                .order_by(Task.updated_at.desc())
                .limit(80)
                .all()
            )
            sprints = (
                db.query(Sprint)
                .filter(Sprint.project_id.in_(project_ids))
                .order_by(Sprint.updated_at.desc())
                .limit(30)
                .all()
            )
            milestones = (
                db.query(Milestone)
                .filter(Milestone.project_id.in_(project_ids))
                .order_by(Milestone.due_date.asc().nulls_last(), Milestone.created_at.desc())
                .limit(25)
                .all()
            )
        else:
            tasks = (
                db.query(Task)
                .filter(
                    Task.assignee_id == user_id,
                    Task.is_deleted == False,
                )
                .order_by(Task.updated_at.desc())
                .limit(80)
                .all()
            )
            sprints = []
            milestones = []

        blueprints = (
            db.query(Blueprint)
            .filter(Blueprint.user_id == user_id, Blueprint.is_archived == False)
            .order_by(Blueprint.updated_at.desc())
            .limit(15)
            .all()
        )

        member_ids = {user_id}
        for p in projects:
            member_ids.add(p.owner_id)
            for m in p.members:
                member_ids.add(m.id)
        members = db.query(User).filter(User.id.in_(member_ids)).all()

        docs = (
            db.query(Document)
            .filter(Document.owner_id == user_id)
            .order_by(Document.updated_at.desc())
            .limit(20)
            .all()
        )

        recent_logs = (
            db.query(ActivityLog)
            .filter(ActivityLog.user_id == user_id)
            .order_by(ActivityLog.created_at.desc())
            .limit(15)
            .all()
        )

        # Aggregate sprint stats from fetched tasks
        tasks_by_sprint: Dict[uuid.UUID, List[Task]] = {}
        tasks_by_milestone: Dict[uuid.UUID, List[Task]] = {}
        for t in tasks:
            if t.sprint_id:
                tasks_by_sprint.setdefault(t.sprint_id, []).append(t)
            if t.milestone_id:
                tasks_by_milestone.setdefault(t.milestone_id, []).append(t)

        done_statuses = {"done", "completed", "closed"}
        completed_tasks_total = sum(
            1 for t in tasks if t.completed or (t.status or "").lower() in done_statuses
        )
        completed_sprints_count = sum(1 for s in sprints if s.status == "Completed")
        active_sprints_count = sum(1 for s in sprints if s.status == "Active" and not s.is_archived)
        planned_sprints_count = sum(1 for s in sprints if s.status == "Planned" and not s.is_archived)

        context_lines = [
            f"Workspace Context Snapshot (UTC: {datetime.now(timezone.utc).isoformat()}):",
            "Summary Totals: "
            f"{len(projects)} projects, {len(tasks)} tasks ({completed_tasks_total} completed, {len(tasks) - completed_tasks_total} open), "
            f"{len(sprints)} sprints ({active_sprints_count} Active, {planned_sprints_count} Planned, {completed_sprints_count} Completed), "
            f"{len(milestones)} milestones, {len(blueprints)} blueprints, {len(docs)} documents, {len(members)} team members.",
            f"\n--- Projects ({len(projects)}) ---",
        ]
        if projects:
            for p in projects:
                due_str = p.due_date.strftime("%Y-%m-%d") if p.due_date else "None"
                archived_tag = " [Archived]" if p.is_archived else ""
                context_lines.append(
                    f"- '{p.name}'{archived_tag} | Status: {p.status} | Progress: {p.progress}% | Priority: {p.priority} | Due: {due_str}"
                )
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Sprints ({len(sprints)}) ---")
        if sprints:
            for s in sprints:
                sp_tasks = tasks_by_sprint.get(s.id, [])
                sp_done = sum(1 for t in sp_tasks if t.completed or (t.status or "").lower() in done_statuses)
                sp_pts = sum(t.story_points or 0 for t in sp_tasks)
                sp_done_pts = sum(
                    t.story_points or 0
                    for t in sp_tasks
                    if t.completed or (t.status or "").lower() in done_statuses
                )
                proj_name = project_name_by_id.get(s.project_id, "Unknown")
                start_str = s.start_date.strftime("%Y-%m-%d") if s.start_date else "Unscheduled"
                end_str = s.end_date.strftime("%Y-%m-%d") if s.end_date else "Unscheduled"
                arch_tag = " [Archived]" if s.is_archived else ""
                context_lines.append(
                    f"- '{s.name}'{arch_tag} (Project: {proj_name}) | Status: {s.status} | Tasks: {sp_done}/{len(sp_tasks)} done | "
                    f"Story Points: {sp_done_pts}/{sp_pts} | Goal: {s.goal or 'None'} | Window: {start_str} to {end_str}"
                )
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Milestones ({len(milestones)}) ---")
        if milestones:
            for ms in milestones:
                ms_tasks = tasks_by_milestone.get(ms.id, [])
                ms_done = sum(1 for t in ms_tasks if t.completed or (t.status or "").lower() in done_statuses)
                proj_name = project_name_by_id.get(ms.project_id, "Unknown")
                due_str = ms.due_date.strftime("%Y-%m-%d") if ms.due_date else "No deadline"
                context_lines.append(
                    f"- '{ms.title}' (Project: {proj_name}) | Status: {ms.status} | Tasks: {ms_done}/{len(ms_tasks)} done | Due: {due_str}"
                )
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Tasks ({len(tasks)}) ---")
        if tasks:
            for t in tasks:
                status_desc = "Done" if t.completed else t.status
                proj_name = project_name_by_id.get(t.project_id, "Unassigned") if t.project_id else "Unassigned"
                context_lines.append(
                    f"- '{t.title}' (Project: {proj_name}) | Status: {status_desc} | Priority: {t.priority} | Pts: {t.story_points or 0} | Due: {t.due_date or 'None'}"
                )
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Saved Blueprints ({len(blueprints)}) ---")
        if blueprints:
            for bp in blueprints:
                ts = bp.tech_stack if isinstance(bp.tech_stack, dict) else {}
                stack_str = ", ".join(str(v) for v in ts.values() if v) or "Not specified"
                code_count = len(bp.generated_code) if isinstance(bp.generated_code, list) else 0
                context_lines.append(
                    f"- '{bp.title}' | Status: {bp.status} | Stack: {stack_str} | Generated Files: {code_count}"
                )
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Documentation Pages ({len(docs)}) ---")
        if docs:
            for d in docs:
                context_lines.append(f"- '{d.title}' | Version: {d.version}")
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Workspace Members ({len(members)}) ---")
        for m in members:
            context_lines.append(f"- {m.full_name} ({m.email})")

        context_lines.append(f"\n--- Recent Activity ({len(recent_logs)}) ---")
        if recent_logs:
            for log in recent_logs:
                ts_str = log.created_at.strftime("%Y-%m-%d %H:%M") if log.created_at else ""
                context_lines.append(f"- [{ts_str}] {log.action}: {log.details}")
        else:
            context_lines.append("- None yet.")

        return "\n".join(context_lines)

    @classmethod
    def call_llm(
        cls,
        messages: List[Dict[str, str]],
        json_mode: bool = False,
        temperature: float = 0.3,
    ) -> str:
        """
        Calls the centralized Groq model configured via GROQ_MODEL.
        Never returns fabricated fallback content if the AI provider is unavailable.
        """
        client = cls._get_groq_client()
        kwargs = {
            "model": settings.GROQ_MODEL,
            "messages": messages,
            "temperature": temperature,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}

        try:
            response = client.chat.completions.create(**kwargs)
            if not response or not response.choices or not response.choices[0].message.content:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Received empty response from Groq AI provider.",
                )
            return response.choices[0].message.content
        except HTTPException:
            raise
        except Exception as exc:
            err_msg = str(exc)
            logger.exception("Groq AI request failed for model=%s", settings.GROQ_MODEL)
            if "429" in err_msg or "rate_limit" in err_msg.lower():
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Groq AI rate limit reached. Please wait a moment and try again.",
                )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Groq AI request failed: {err_msg}",
            )

    @classmethod
    def generate_tasks(cls, db: Session, user_id: uuid.UUID) -> List[Dict[str, str]]:
        """
        Generates actionable task suggestions grounded in the authenticated user's real workspace context.
        """
        context = cls._get_workspace_context(db, user_id)
        system_prompt = (
            "You are DevWorkspace X AI. Based strictly on the user's real workspace context below, "
            "propose 3 to 5 concrete, actionable next tasks. "
            "If the workspace has no projects or tasks yet, propose practical onboarding/kickoff tasks "
            "for setting up their first software project in DevWorkspace X. "
            "Return ONLY valid JSON with this exact shape:\n"
            '{"tasks": [{"title": "...", "description": "...", "priority": "High|Medium|Low", "status": "Todo"}]}'
        )
        raw = cls.call_llm(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": context},
            ],
            json_mode=True,
            temperature=0.2,
        )
        try:
            parsed = json.loads(raw)
            tasks = parsed.get("tasks", [])
            if not isinstance(tasks, list):
                raise ValueError("'tasks' must be a list")
            cleaned = []
            for item in tasks[:5]:
                if not isinstance(item, dict) or not item.get("title"):
                    continue
                priority = str(item.get("priority", "Medium")).capitalize()
                if priority not in {"Low", "Medium", "High", "Urgent"}:
                    priority = "Medium"
                cleaned.append({
                    "title": str(item["title"])[:200],
                    "description": str(item.get("description", ""))[:1000],
                    "priority": priority,
                    "status": "Todo",
                })
            return cleaned
        except Exception as exc:
            logger.error("Failed to parse Groq generated tasks JSON: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="AI returned invalid task JSON format.",
            )

    @classmethod
    def ask(
        cls,
        db: Session,
        user_id: uuid.UUID,
        prompt: str,
        conversation_id: Optional[uuid.UUID] = None,
    ) -> Dict:
        """
        Manages persistent PostgreSQL chat threads, builds user-scoped workspace context,
        calls the configured Groq model, and persists both messages.
        """
        convo = None
        if conversation_id:
            convo = (
                db.query(AIConversation)
                .filter(
                    AIConversation.id == conversation_id,
                    AIConversation.user_id == user_id,
                )
                .first()
            )
            if not convo:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Conversation not found.",
                )
        else:
            convo = AIConversation(user_id=user_id, title=prompt.strip()[:60] or "AI Chat")
            db.add(convo)
            db.commit()
            db.refresh(convo)

        # Build messages payload with prior history + scoped context
        history = (
            db.query(AIMessage)
            .filter(AIMessage.conversation_id == convo.id)
            .order_by(AIMessage.created_at.asc())
            .limit(20)
            .all()
        )
        messages_payload = [
            {"role": "system", "content": SYSTEM_INSTRUCTIONS},
            {"role": "system", "content": cls._get_workspace_context(db, user_id)},
        ]
        for msg in history:
            messages_payload.append({"role": msg.role, "content": msg.content})
        messages_payload.append({"role": "user", "content": prompt})

        # Call Groq BEFORE saving partial state so failed AI calls don't pollute history silently
        assistant_reply = cls.call_llm(messages_payload)

        user_msg = AIMessage(conversation_id=convo.id, role="user", content=prompt)
        assistant_msg = AIMessage(conversation_id=convo.id, role="assistant", content=assistant_reply)
        db.add(user_msg)
        db.add(assistant_msg)
        db.commit()

        return {
            "conversation_id": convo.id,
            "title": convo.title,
            "reply": assistant_reply,
        }
