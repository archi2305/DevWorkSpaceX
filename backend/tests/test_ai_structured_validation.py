"""
Regression tests for AI Architect structured JSON schema generation,
strict Pydantic + semantic validation, and max-2 automated correction recovery.

Runs with Python's built-in unittest:
    cd backend && ./venv/bin/python -m unittest tests/test_ai_structured_validation.py -v
"""

import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi import HTTPException
from groq import BadRequestError

os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("GROQ_API_KEY", "test-key-not-used-in-unit-tests")

from app.ai.schemas import (  # noqa: E402
    ApiDesignResponse,
    ArchitectureResponse,
    DatabaseDesignResponse,
    MilestonePlanResponse,
    ProjectPlanResponse,
    ProjectPlannerResponse,
    TechStack,
)
from app.ai.service import AIService  # noqa: E402


def _make_fake_response(content: str):
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
    )


def _valid_db_design() -> dict:
    return {
        "database": "PostgreSQL",
        "tables": [
            {
                "name": "users",
                "description": "Registered workspace users",
                "columns": [
                    {"name": "id", "type": "UUID", "primary_key": True, "nullable": False, "unique": True},
                    {"name": "email", "type": "VARCHAR(255)", "primary_key": False, "nullable": False, "unique": True},
                ],
            },
            {
                "name": "tasks",
                "description": "Collaborative tasks",
                "columns": [
                    {"name": "id", "type": "UUID", "primary_key": True, "nullable": False, "unique": True},
                    {"name": "owner_id", "type": "UUID", "primary_key": False, "nullable": False, "unique": False},
                ],
            },
        ],
        "relationships": [
            {"from_table": "tasks", "to_table": "users", "relationship_type": "Many-to-One"}
        ],
        "indexes": ["CREATE INDEX idx_tasks_owner_id ON tasks(owner_id);"],
    }


def _valid_single_table_db_design() -> dict:
    return {
        "database": "PostgreSQL",
        "tables": [
            {
                "name": "notes",
                "description": "Standalone notes table",
                "columns": [
                    {"name": "id", "type": "UUID", "primary_key": True, "nullable": False, "unique": True},
                    {"name": "body", "type": "TEXT", "primary_key": False, "nullable": False, "unique": False},
                ],
            }
        ],
        "relationships": [],
        "indexes": ["CREATE INDEX idx_notes_id ON notes(id);"],
    }


class TestAIStructuredValidationRecovery(unittest.TestCase):
    def _build_service(self, side_effects):
        service = AIService()
        service.api_key = "test-key"
        service.client = MagicMock()
        service.client.chat.completions.create.side_effect = side_effects
        return service

    def test_01_prompt_includes_full_json_schema_and_structured_format(self):
        service = self._build_service([_make_fake_response(json.dumps(_valid_db_design()))])
        result = service.generate_database_design("Task Board", "Collab board", "PostgreSQL")
        self.assertIsInstance(result, DatabaseDesignResponse)

        call_kwargs = service.client.chat.completions.create.call_args.kwargs
        system_msg = call_kwargs["messages"][0]["content"]
        self.assertIn('"relationships"', system_msg)
        self.assertIn('"indexes"', system_msg)
        self.assertIn("DatabaseColumn", system_msg)
        self.assertIn("Relationship", system_msg)
        self.assertIn("primary_key", system_msg)
        self.assertEqual(call_kwargs["response_format"]["type"], "json_schema")
        self.assertEqual(call_kwargs["response_format"]["json_schema"]["name"], "DatabaseDesignResponse")

    def test_02_missing_relationships_and_indexes_recovers_on_first_correction(self):
        missing = _valid_db_design()
        del missing["relationships"]
        del missing["indexes"]

        service = self._build_service([
            _make_fake_response(json.dumps(missing)),
            _make_fake_response(json.dumps(_valid_db_design())),
        ])
        result = service.generate_database_design("Task Board", "Collab board", "PostgreSQL")
        self.assertEqual(len(result.relationships), 1)
        self.assertEqual(len(result.indexes), 1)
        self.assertEqual(service.client.chat.completions.create.call_count, 2)

        # Verify validation errors were sent back to the model in the correction prompt
        retry_messages = service.client.chat.completions.create.call_args_list[1].kwargs["messages"]
        correction_msg = retry_messages[-1]["content"]
        self.assertIn("relationships", correction_msg)
        self.assertIn("indexes", correction_msg)

    def test_03_malformed_json_recovers_on_correction(self):
        service = self._build_service([
            _make_fake_response("{not valid json"),
            _make_fake_response(json.dumps(_valid_db_design())),
        ])
        result = service.generate_database_design("Task Board", "Collab board", "PostgreSQL")
        self.assertEqual(result.database, "PostgreSQL")
        self.assertEqual(service.client.chat.completions.create.call_count, 2)

    def test_04_invalid_nested_object_recovers_on_second_correction(self):
        bad_nested_1 = _valid_db_design()
        del bad_nested_1["tables"][0]["columns"][0]["primary_key"]

        bad_nested_2 = _valid_db_design()
        del bad_nested_2["relationships"][0]["to_table"]

        service = self._build_service([
            _make_fake_response(json.dumps(bad_nested_1)),
            _make_fake_response(json.dumps(bad_nested_2)),
            _make_fake_response(json.dumps(_valid_db_design())),
        ])
        result = service.generate_database_design("Task Board", "Collab board", "PostgreSQL")
        self.assertEqual(result.relationships[0].to_table, "users")
        self.assertEqual(service.client.chat.completions.create.call_count, 3)

    def test_05_empty_relationships_on_multitable_design_triggers_retry(self):
        empty_rels = _valid_db_design()
        empty_rels["relationships"] = []
        service = self._build_service([
            _make_fake_response(json.dumps(empty_rels)),
            _make_fake_response(json.dumps(_valid_db_design())),
        ])
        result = service.generate_database_design("Task Board", "Collab board", "PostgreSQL")
        self.assertEqual(len(result.relationships), 1)
        self.assertEqual(service.client.chat.completions.create.call_count, 2)

    def test_06_empty_indexes_on_tables_triggers_retry(self):
        empty_idx = _valid_db_design()
        empty_idx["indexes"] = []
        service = self._build_service([
            _make_fake_response(json.dumps(empty_idx)),
            _make_fake_response(json.dumps(_valid_db_design())),
        ])
        result = service.generate_database_design("Task Board", "Collab board", "PostgreSQL")
        self.assertTrue(len(result.indexes) >= 1)
        self.assertEqual(service.client.chat.completions.create.call_count, 2)

    def test_07_single_table_empty_relationships_allowed_when_semantically_valid(self):
        service = self._build_service([
            _make_fake_response(json.dumps(_valid_single_table_db_design()))
        ])
        result = service.generate_database_design("Notes App", "Simple single-table notes", "PostgreSQL")
        self.assertEqual(result.relationships, [])
        self.assertEqual(service.client.chat.completions.create.call_count, 1)

    def test_08_exhausting_retries_caps_at_3_calls_and_sanitizes_error(self):
        missing = _valid_db_design()
        del missing["relationships"]
        del missing["indexes"]

        service = self._build_service([
            _make_fake_response(json.dumps(missing)),
            _make_fake_response(json.dumps(missing)),
            _make_fake_response(json.dumps(missing)),
            _make_fake_response(json.dumps(_valid_db_design())),  # must NOT be called
        ])
        with self.assertRaises(HTTPException) as ctx:
            service.generate_database_design("Task Board", "Collab board", "PostgreSQL")

        self.assertEqual(service.client.chat.completions.create.call_count, 3)
        self.assertEqual(ctx.exception.status_code, 502)
        detail = str(ctx.exception.detail)
        self.assertNotIn("validation error", detail.lower())
        self.assertNotIn("pydantic", detail.lower())
        self.assertNotIn("type=missing", detail.lower())
        self.assertIn("retry", detail.lower())

    def test_09_json_schema_rejection_falls_back_to_json_object(self):
        mock_http_response = MagicMock()
        mock_http_response.status_code = 400
        bad_req = BadRequestError(
            message="response_format json_schema is not supported for this model",
            response=mock_http_response,
            body={"error": {"message": "json_schema unsupported"}},
        )
        service = self._build_service([
            bad_req,
            _make_fake_response(json.dumps(_valid_db_design())),
        ])
        result = service.generate_database_design("Task Board", "Collab board", "PostgreSQL")
        self.assertEqual(result.database, "PostgreSQL")
        self.assertEqual(service.client.chat.completions.create.call_count, 2)
        fallback_kwargs = service.client.chat.completions.create.call_args_list[1].kwargs
        self.assertEqual(fallback_kwargs["response_format"], {"type": "json_object"})

    def test_10_other_ai_architect_sections_use_recovery(self):
        # ProjectPlanResponse
        bad_plan = {"title": "TaskFlow"}
        good_plan = {
            "title": "TaskFlow",
            "description": "Collaborative task board",
            "features": ["Real-time sync"],
            "tech_stack": {"frontend": "Next.js", "backend": "FastAPI", "database": "PostgreSQL"},
            "milestones": ["MVP Setup"],
            "tasks": [{"title": "Init repo", "description": "Setup monorepo", "priority": "High"}],
        }
        s1 = self._build_service([_make_fake_response(json.dumps(bad_plan)), _make_fake_response(json.dumps(good_plan))])
        self.assertIsInstance(s1.generate_project_plan("Board", "Web", "Intermediate", "1 Month"), ProjectPlanResponse)
        self.assertEqual(s1.client.chat.completions.create.call_count, 2)

        # MilestonePlanResponse
        good_ms = {
            "milestone": "MVP Setup",
            "overview": "Core bootstrap",
            "subtasks": [{"title": "Init", "description": "Setup", "priority": "High", "estimated_hours": 4}],
            "api_endpoints": ["GET /health"],
            "database_tables": ["users"],
            "folder_structure": "backend/\nfrontend/",
        }
        s2 = self._build_service([_make_fake_response("{bad"), _make_fake_response(json.dumps(good_ms))])
        self.assertIsInstance(s2.generate_milestone_plan("TaskFlow", "MVP Setup"), MilestonePlanResponse)

        # ApiDesignResponse
        good_api = {
            "base_url": "/api/v1",
            "resources": [{"name": "Tasks", "endpoints": [{"method": "GET", "path": "/tasks", "description": "List"}]}],
            "authentication": {
                "login": {"method": "POST", "path": "/auth/login", "description": "Login"},
                "register": {"method": "POST", "path": "/auth/register", "description": "Register"},
            },
            "request_examples": {"create_task": {"title": "Demo"}},
            "response_examples": {"create_task": {"id": "1"}},
            "status_codes": [200, 201, 400, 401],
        }
        s3 = self._build_service([_make_fake_response("{}"), _make_fake_response(json.dumps(good_api))])
        self.assertIsInstance(s3.generate_api_design("TaskFlow", "Desc", ["tasks"]), ApiDesignResponse)

        # ArchitectureResponse (external_services=[] is semantically valid!)
        good_arch = {
            "architecture_style": "Layered Monolith",
            "modules": ["auth", "tasks"],
            "folder_structure": {"backend": ["app/api"], "frontend": ["app/page.tsx"]},
            "external_services": [],
            "communication": "REST + WebSockets",
        }
        s4 = self._build_service([_make_fake_response(json.dumps(good_arch))])
        arch_res = s4.generate_architecture(
            "TaskFlow",
            "Desc",
            TechStack(frontend="Next.js", backend="FastAPI", database="PostgreSQL"),
            ["tasks"],
            ["Tasks"],
        )
        self.assertIsInstance(arch_res, ArchitectureResponse)
        self.assertEqual(arch_res.external_services, [])

        # ProjectPlannerResponse
        good_planner = {
            "project_name": "TaskFlow",
            "description": "Collab board",
            "estimated_duration_weeks": 4,
            "recommended_tech_stack": ["Next.js", "FastAPI", "PostgreSQL"],
            "folder_structure": "backend/ frontend/",
            "architecture_style": "Modular Monolith",
            "recommended_database": "PostgreSQL",
            "auth_strategy": "JWT",
            "deployment_suggestion": "Render",
            "testing_strategy": "Pytest + Playwright",
            "potential_risks": ["WebSocket scaling"],
            "final_deliverables": ["Deployed MVP"],
            "milestones": [
                {
                    "title": "MVP",
                    "description": "Core",
                    "acceptance_criteria": "Works",
                    "tasks": [{"title": "Build", "description": "Build it", "priority": "HIGH", "estimated_hours": 6}],
                }
            ],
        }
        s5 = self._build_service([_make_fake_response("{}"), _make_fake_response(json.dumps(good_planner))])
        self.assertIsInstance(s5.generate_project_planner("Board", "Web"), ProjectPlannerResponse)


if __name__ == "__main__":
    unittest.main()
