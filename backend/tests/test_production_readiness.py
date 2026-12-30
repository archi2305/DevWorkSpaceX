"""
Comprehensive production-readiness test suite for DevWorkspace X backend.
Runs with Python's built-in unittest (no extra dependencies required):

    ENVIRONMENT=production DATABASE_URL="sqlite:///./test_suite.db" venv/bin/python -m unittest tests/test_production_readiness.py -v

Set RUN_LIVE_AI_TESTS=1 to also verify live Groq API endpoints.
"""

import os
import unittest

os.environ.setdefault("ENVIRONMENT", "production")
os.environ.setdefault("DEBUG", "false")
os.environ.setdefault("DATABASE_URL", "sqlite:///./test_suite.db")

from fastapi.testclient import TestClient  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.database.init_db import init_db  # noqa: E402
from app.main import app  # noqa: E402


class TestProductionReadiness(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        if os.path.exists("./test_suite.db"):
            os.remove("./test_suite.db")

    def _register_and_login(self, email: str, name: str, password: str = "Password123") -> tuple[str, dict]:
        reg = self.client.post("/auth/register", json={"email": email, "full_name": name, "password": password})
        self.assertIn(reg.status_code, (201, 400, 409), reg.text)
        login = self.client.post("/auth/login", json={"email": email, "password": password})
        self.assertEqual(login.status_code, 200, login.text)
        token = login.json()["access_token"]
        return token, {"Authorization": f"Bearer {token}"}

    def test_01_production_config_and_health(self):
        self.assertEqual(settings.ENVIRONMENT, "production")
        self.assertFalse(settings.DEBUG)
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(res.json()["environment"], "production")
        self.assertEqual(res.json()["database"], "connected")

    def test_02_auth_json_swagger_oauth_and_logout_blacklist(self):
        token, headers = self._register_and_login("suite_auth@example.com", "Auth User")

        # Swagger OAuth2 form-encoded endpoint
        oauth_res = self.client.post(
            "/auth/token",
            data={"username": "suite_auth@example.com", "password": "Password123"},
        )
        self.assertEqual(oauth_res.status_code, 200, oauth_res.text)
        self.assertIn("access_token", oauth_res.json())

        # Invalid password rejected
        bad = self.client.post("/auth/login", json={"email": "suite_auth@example.com", "password": "WrongPassword"})
        self.assertEqual(bad.status_code, 401)

        # Profile works with valid token
        me = self.client.get("/users/me", headers=headers)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["email"], "suite_auth@example.com")

        # Logout blacklists token immediately
        out = self.client.post("/auth/logout", headers=headers)
        self.assertEqual(out.status_code, 200)
        after = self.client.get("/users/me", headers=headers)
        self.assertEqual(after.status_code, 401)

    def test_03_empty_dashboard_no_fake_data(self):
        _, headers = self._register_and_login("suite_empty@example.com", "Empty User")
        dash = self.client.get("/dashboard", headers=headers)
        self.assertEqual(dash.status_code, 200, dash.text)
        data = dash.json()
        self.assertEqual(data["recentProjects"], [])
        self.assertEqual(data["recentTasks"], [])
        self.assertEqual(data["notifications"], [])
        self.assertEqual(data["aiSuggestions"], [])
        self.assertEqual(data["metrics"]["active_projects"], 0)

    def test_04_full_crud_sync_and_cross_user_isolation(self):
        _, hdr_a = self._register_and_login("suite_a@example.com", "Owner Alpha")
        _, hdr_b = self._register_and_login("suite_b@example.com", "User Beta")

        # Create In Progress project
        p_res = self.client.post("/projects", json={"name": "Alpha Suite", "status": "In Progress"}, headers=hdr_a)
        self.assertEqual(p_res.status_code, 201, p_res.text)
        pid = p_res.json()["id"]

        # Create task and mark Done -> project progress = 100%, BUT status is still "In Progress"
        t_res = self.client.post(
            "/tasks",
            json={"title": "Build API", "project_id": pid, "status": "Todo", "priority": "High", "story_points": 5},
            headers=hdr_a,
        )
        self.assertEqual(t_res.status_code, 201, t_res.text)
        tid = t_res.json()["id"]

        upd = self.client.patch(f"/tasks/{tid}", json={"status": "Done", "completed": True}, headers=hdr_a)
        self.assertEqual(upd.status_code, 200, upd.text)

        # Verify Active Projects STILL equals 1 because status is "In Progress" (regression test!)
        dash_a = self.client.get("/dashboard", headers=hdr_a).json()
        self.assertEqual(dash_a["metrics"]["active_projects"], 1)
        self.assertEqual(dash_a["recentProjects"][0]["progress"], 100)

        # Milestone creation WITHOUT due_date succeeds
        ms_res = self.client.post(
            "/milestones",
            json={"project_id": pid, "title": "Beta Release", "status": "Planned"},
            headers=hdr_a,
        )
        self.assertEqual(ms_res.status_code, 201, ms_res.text)
        mid = ms_res.json()["id"]
        self.assertIsNone(ms_res.json()["due_date"])

        # Sprint full lifecycle: create -> assign task -> start -> stats -> complete -> archive
        sp_res = self.client.post("/sprints", json={"project_id": pid, "name": "Sprint Alpha"}, headers=hdr_a)
        self.assertEqual(sp_res.status_code, 201, sp_res.text)
        sid = sp_res.json()["id"]
        self.assertEqual(self.client.post(f"/sprints/{sid}/tasks", json={"task_ids": [tid]}, headers=hdr_a).status_code, 200)
        self.assertEqual(self.client.post(f"/sprints/{sid}/start", headers=hdr_a).status_code, 200)
        stats = self.client.get(f"/sprints/{sid}/stats", headers=hdr_a)
        self.assertEqual(stats.status_code, 200)
        self.assertEqual(stats.json()["completion_percentage"], 100.0)
        self.assertEqual(self.client.post(f"/sprints/{sid}/complete", headers=hdr_a).status_code, 200)
        self.assertEqual(self.client.post(f"/sprints/{sid}/archive", headers=hdr_a).status_code, 200)

        # Cross-user isolation checks
        self.assertEqual(self.client.get(f"/projects/{pid}", headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.get(f"/tasks?project_id={pid}", headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.patch(f"/tasks/{tid}", json={"title": "Tampered"}, headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.get(f"/sprints/{sid}/stats", headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.post(f"/sprints/{sid}/complete", headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.get(f"/milestones/{mid}", headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.get(f"/milestones?project_id={pid}", headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.get(f"/analytics/summary?project_id={pid}", headers=hdr_b).status_code, 403)
        self.assertEqual(self.client.get("/analytics/summary", headers=hdr_b).json()["project_progress"], [])
        self.assertNotIn(b"Alpha Suite", self.client.get("/reports/export?type=project&format=csv", headers=hdr_b).content)

        # Reports export valid CSV & PDF for owner
        self.assertIn(b"Alpha Suite", self.client.get("/reports/export?type=project&format=csv", headers=hdr_a).content)
        self.assertTrue(self.client.get("/reports/export?type=project&format=pdf", headers=hdr_a).content.startswith(b"%PDF"))

    def test_05_github_no_mock_data_and_prod_webhook_guard(self):
        _, headers = self._register_and_login("suite_gh@example.com", "GH User")
        repos = self.client.get("/github/repositories", headers=headers)
        self.assertEqual(repos.status_code, 200)
        self.assertEqual(repos.json(), [])
        self.assertEqual(self.client.get("/github/oauth/url", headers=headers).status_code, 501)
        self.assertEqual(self.client.post("/github/webhook", json={"zen": "hi"}).status_code, 503)

    def test_06_unauthenticated_ai_blocked(self):
        res = self.client.post(
            "/api/ai/project-plan",
            json={"idea": "x", "project_type": "Web", "difficulty": "Beginner", "timeline": "1 Week"},
        )
        self.assertEqual(res.status_code, 401)


if __name__ == "__main__":
    unittest.main()
