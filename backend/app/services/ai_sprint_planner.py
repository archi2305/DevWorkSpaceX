"""
AI Sprint Planner Service

Powered by the centralized Groq model configuration (settings.GROQ_MODEL).
No mock or hardcoded AI fallback responses.
"""

import json
import logging
import uuid
from abc import ABC, abstractmethod
from typing import Dict, List, Optional

from fastapi import HTTPException, status
from groq import Groq

from app.core.config import settings

logger = logging.getLogger(__name__)


class AIProvider(ABC):
    @abstractmethod
    async def analyze_backlog(self, tasks: List[Dict]) -> Dict:
        pass

    @abstractmethod
    async def generate_sprint(self, backlog: List[Dict], capacity: int) -> Dict:
        pass

    @abstractmethod
    async def estimate_story_points(self, task: Dict) -> int:
        pass

    @abstractmethod
    async def suggest_priority(self, task: Dict, context: Dict) -> str:
        pass

    @abstractmethod
    async def identify_risks(self, tasks: List[Dict]) -> List[Dict]:
        pass

    @abstractmethod
    async def generate_sprint_goal(self, tasks: List[Dict]) -> str:
        pass


class GroqAIProvider(AIProvider):
    """Real Groq-backed sprint planning provider using centralized GROQ_MODEL."""

    def _call_json(self, system_prompt: str, user_payload: str) -> Dict:
        if not settings.GROQ_API_KEY:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq AI is not configured on this server (missing GROQ_API_KEY).",
            )
        client = Groq(api_key=settings.GROQ_API_KEY, timeout=60.0, max_retries=2)
        try:
            response = client.chat.completions.create(
                model=settings.GROQ_MODEL,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_payload},
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
            )
            content = response.choices[0].message.content if response and response.choices else None
            if not content:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Received empty response from Groq AI provider.",
                )
            return json.loads(content)
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("Groq sprint planner error for model=%s", settings.GROQ_MODEL)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Groq AI sprint planning request failed: {exc}",
            )

    async def analyze_backlog(self, tasks: List[Dict]) -> Dict:
        total_tasks = len(tasks)
        completed = len([t for t in tasks if t.get("completed", False)])
        pending = total_tasks - completed
        priorities = [str(t.get("priority", "Medium")) for t in tasks]
        priority_dist = {
            "High": sum(1 for p in priorities if p.lower() in {"high", "urgent"}),
            "Medium": sum(1 for p in priorities if p.lower() == "medium"),
            "Low": sum(1 for p in priorities if p.lower() == "low"),
        }
        avg_complexity = sum(len(t.get("description", "")) for t in tasks) / max(total_tasks, 1)
        completion_rate = (completed / total_tasks * 100) if total_tasks > 0 else 0

        recommendations: List[str] = []
        if tasks:
            data = self._call_json(
                'Analyze this backlog and return ONLY JSON: {"recommendations": ["...", "...", "..."]}',
                json.dumps(tasks[:50]),
            )
            recs = data.get("recommendations", [])
            if isinstance(recs, list):
                recommendations = [str(r) for r in recs[:5]]

        return {
            "total_tasks": total_tasks,
            "completed_tasks": completed,
            "pending_tasks": pending,
            "priority_distribution": priority_dist,
            "average_complexity": avg_complexity,
            "completion_rate": completion_rate,
            "recommendations": recommendations,
        }

    async def generate_sprint(self, backlog: List[Dict], capacity: int = 8) -> Dict:
        if not backlog:
            return {
                "sprint_id": str(uuid.uuid4()),
                "tasks": [],
                "total_story_points": 0,
                "capacity": capacity,
                "sprint_goal": "Add backlog tasks to this project before generating a sprint plan.",
                "estimated_duration": 2,
                "risks": [],
            }

        data = self._call_json(
            "You are an agile engineering lead. Select up to the requested capacity of tasks from the backlog for a 2-week sprint. "
            "Return ONLY JSON matching: "
            '{"selected_task_ids": ["..."], "sprint_goal": "...", "estimated_duration": 2, "risks": [{"type": "capacity|complexity|dependency", "severity": "low|medium|high", "description": "...", "task_id": null}]}',
            json.dumps({"capacity": capacity, "backlog": backlog[:60]}),
        )
        selected_ids = set(str(i) for i in data.get("selected_task_ids", []))
        selected_tasks = [t for t in backlog if str(t.get("id")) in selected_ids][:capacity]
        if not selected_tasks:
            selected_tasks = backlog[:capacity]

        total_points = sum(int(t.get("story_points") or 0) for t in selected_tasks)
        return {
            "sprint_id": str(uuid.uuid4()),
            "tasks": selected_tasks,
            "total_story_points": total_points,
            "capacity": capacity,
            "sprint_goal": str(data.get("sprint_goal") or ""),
            "estimated_duration": int(data.get("estimated_duration") or 2),
            "risks": data.get("risks") if isinstance(data.get("risks"), list) else [],
        }

    async def estimate_story_points(self, task: Dict) -> int:
        data = self._call_json(
            'Estimate agile story points (1, 2, 3, 5, 8, or 13) for this task. Return ONLY JSON: {"story_points": 3}',
            json.dumps(task),
        )
        pts = int(data.get("story_points", 3))
        return max(1, min(13, pts))

    async def suggest_priority(self, task: Dict, context: Dict) -> str:
        data = self._call_json(
            'Suggest priority (Low, Medium, High, or Urgent). Return ONLY JSON: {"priority": "Medium"}',
            json.dumps({"task": task, "context": context}),
        )
        prio = str(data.get("priority", "Medium")).capitalize()
        return prio if prio in {"Low", "Medium", "High", "Urgent"} else "Medium"

    async def identify_risks(self, tasks: List[Dict]) -> List[Dict]:
        if not tasks:
            return []
        data = self._call_json(
            'Identify concrete sprint risks. Return ONLY JSON: {"risks": [{"type": "capacity|complexity|dependency", "severity": "low|medium|high", "description": "...", "task_id": null}]}',
            json.dumps(tasks[:50]),
        )
        return data.get("risks") if isinstance(data.get("risks"), list) else []

    async def generate_sprint_goal(self, tasks: List[Dict]) -> str:
        if not tasks:
            return "Add tasks to define a sprint goal."
        data = self._call_json(
            'Write one concise, outcome-focused sprint goal sentence. Return ONLY JSON: {"sprint_goal": "..."}',
            json.dumps(tasks[:40]),
        )
        return str(data.get("sprint_goal") or "")


class AISprintPlannerService:
    """Main service for AI-powered sprint planning."""

    def __init__(self, ai_provider: Optional[AIProvider] = None):
        self.ai_provider = ai_provider or GroqAIProvider()

    async def analyze_backlog(self, tasks: List[Dict]) -> Dict:
        return await self.ai_provider.analyze_backlog(tasks)

    async def generate_sprint(self, backlog: List[Dict], capacity: int = 8) -> Dict:
        return await self.ai_provider.generate_sprint(backlog, capacity)

    async def estimate_story_points(self, task: Dict) -> int:
        return await self.ai_provider.estimate_story_points(task)

    async def suggest_priority(self, task: Dict, context: Dict) -> str:
        return await self.ai_provider.suggest_priority(task, context)

    async def identify_risks(self, tasks: List[Dict]) -> List[Dict]:
        return await self.ai_provider.identify_risks(tasks)

    async def generate_sprint_goal(self, tasks: List[Dict]) -> str:
        return await self.ai_provider.generate_sprint_goal(tasks)


ai_sprint_planner = AISprintPlannerService()
