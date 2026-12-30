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
from app.models.ai import AIConversation, AIMessage
from app.models.document import Document
from app.models.project import Project
from app.models.task import Task
from app.models.user import User

logger = logging.getLogger(__name__)

SYSTEM_INSTRUCTIONS = (
    "You are DevWorkspace X AI, an expert software architect and engineering copilot integrated into a project management workspace. "
    "Help users manage projects and tasks, plan sprints, identify blockers, review architecture, and write documentation. "
    "Ground all workspace answers strictly in the provided workspace context snapshot for the authenticated user. "
    "If the workspace has no projects or tasks yet, clearly say so and suggest concrete next steps without inventing fake project names or metrics. "
    "Format responses cleanly using concise Markdown."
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
        Gathers PostgreSQL workspace contents scoped strictly to the authenticated user.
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
            .limit(50)
            .all()
        )
        project_ids = [p.id for p in projects]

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
                .limit(100)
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
                .limit(100)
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
            .limit(30)
            .all()
        )

        context_lines = [
            f"Workspace Context Snapshot (Timestamp: {datetime.now(timezone.utc).isoformat()}):",
            f"\n--- Projects ({len(projects)}) ---",
        ]
        if projects:
            for p in projects:
                due_str = p.due_date.strftime("%Y-%m-%d") if p.due_date else "None"
                context_lines.append(
                    f"- Project ID: {p.id} | Name: '{p.name}' | Status: {p.status} | Progress: {p.progress}% | Priority: {p.priority} | Due: {due_str}"
                )
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Tasks ({len(tasks)}) ---")
        if tasks:
            for t in tasks:
                status_desc = "Done" if t.completed else t.status
                context_lines.append(
                    f"- Task ID: {t.id} | Title: '{t.title}' | Status: {status_desc} | Priority: {t.priority} | Story Points: {t.story_points or 0} | Due: {t.due_date or 'None'} | ProjectID: {t.project_id}"
                )
        else:
            context_lines.append("- None yet.")

        context_lines.append(f"\n--- Workspace Members ({len(members)}) ---")
        for m in members:
            context_lines.append(f"- User ID: {m.id} | Name: {m.full_name} | Email: {m.email}")

        context_lines.append(f"\n--- Documentation Pages ({len(docs)}) ---")
        if docs:
            for d in docs:
                context_lines.append(f"- Document ID: {d.id} | Title: '{d.title}' | Version: {d.version}")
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
