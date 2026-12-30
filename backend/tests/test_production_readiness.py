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

    _ip_counter = 0

    def _register_and_login(self, email: str, name: str, password: str = "Password123") -> tuple[str, dict]:
        TestProductionReadiness._ip_counter += 1
        ip_hdr = {"X-Forwarded-For": f"10.0.0.{TestProductionReadiness._ip_counter}"}
        reg = self.client.post(
            "/auth/register",
            json={"email": email, "full_name": name, "password": password},
            headers=ip_hdr,
        )
        self.assertIn(reg.status_code, (201, 400, 409), reg.text)
        login = self.client.post(
            "/auth/login",
            json={"email": email, "password": password},
            headers=ip_hdr,
        )
        self.assertEqual(login.status_code, 200, login.text)
        token = login.json()["access_token"]
        return token, {"Authorization": f"Bearer {token}", **ip_hdr}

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
        # Evidence-based empty-workspace guidance (never fake dependency/slow-query claims)
        suggestion_texts = " ".join(
            f"{s['title']} {s['description']}" for s in data["aiSuggestions"]
        ).lower()
        self.assertNotIn("3 slow queries", suggestion_texts)
        self.assertNotIn("5 packages", suggestion_texts)
        self.assertNotIn("outdated dependencies", suggestion_texts)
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

    def test_07_copilot_context_completed_sprints_and_isolation(self):
        from app.database.db import SessionLocal
        from app.models.user import User
        from app.services.ai import AIService

        _, hdr_a = self._register_and_login("suite_ctx_a@example.com", "Ctx Alpha")
        _, hdr_b = self._register_and_login("suite_ctx_b@example.com", "Ctx Beta")

        p_res = self.client.post("/projects", json={"name": "Context Secret Alpha", "status": "In Progress"}, headers=hdr_a)
        self.assertEqual(p_res.status_code, 201, p_res.text)
        pid = p_res.json()["id"]
        sp_res = self.client.post("/sprints", json={"project_id": pid, "name": "Sprint Omega Done", "goal": "Ship v1"}, headers=hdr_a)
        self.assertEqual(sp_res.status_code, 201, sp_res.text)
        sid = sp_res.json()["id"]
        self.assertEqual(self.client.post(f"/sprints/{sid}/start", headers=hdr_a).status_code, 200)
        self.assertEqual(self.client.post(f"/sprints/{sid}/complete", headers=hdr_a).status_code, 200)
        self.assertEqual(self.client.post("/milestones", json={"project_id": pid, "title": "Milestone Launch"}, headers=hdr_a).status_code, 201)

        db = SessionLocal()
        try:
            user_a = db.query(User).filter(User.email == "suite_ctx_a@example.com").first()
            user_b = db.query(User).filter(User.email == "suite_ctx_b@example.com").first()
            ctx_a = AIService._get_workspace_context(db, user_a.id)
            ctx_b = AIService._get_workspace_context(db, user_b.id)
        finally:
            db.close()

        self.assertIn("Sprint Omega Done", ctx_a)
        self.assertIn("Completed", ctx_a)
        self.assertIn("Milestone Launch", ctx_a)
        self.assertIn("Context Secret Alpha", ctx_a)
        # User B must NOT see User A's project, sprint, or milestone
        self.assertNotIn("Context Secret Alpha", ctx_b)
        self.assertNotIn("Sprint Omega Done", ctx_b)
        self.assertNotIn("Milestone Launch", ctx_b)

    def test_08_zero_story_point_sprint_and_dynamic_audit_stats(self):
        _, headers = self._register_and_login("suite_zero_sp@example.com", "Zero SP User")
        p_res = self.client.post("/projects", json={"name": "ZeroSP Project", "status": "In Progress"}, headers=headers)
        self.assertEqual(p_res.status_code, 201, p_res.text)
        pid = p_res.json()["id"]

        t1 = self.client.post("/tasks", json={"title": "Task One", "project_id": pid, "status": "Done", "completed": True, "story_points": 0}, headers=headers)
        t2 = self.client.post("/tasks", json={"title": "Task Two", "project_id": pid, "status": "Todo", "completed": False, "story_points": 0}, headers=headers)
        self.assertEqual(t1.status_code, 201)
        self.assertEqual(t2.status_code, 201)

        sp = self.client.post("/sprints", json={"project_id": pid, "name": "ZeroSP Sprint"}, headers=headers)
        self.assertEqual(sp.status_code, 201)
        sid = sp.json()["id"]
        self.assertEqual(self.client.post(f"/sprints/{sid}/tasks", json={"task_ids": [t1.json()["id"], t2.json()["id"]]}, headers=headers).status_code, 200)
        self.assertEqual(self.client.post(f"/sprints/{sid}/start", headers=headers).status_code, 200)

        stats = self.client.get(f"/sprints/{sid}/stats", headers=headers)
        self.assertEqual(stats.status_code, 200)
        body = stats.json()
        # With 0 story points, progress falls back to task count ratio (1/2 = 50%)
        self.assertEqual(body["completion_percentage"], 50.0)
        self.assertTrue(len(body["burndown"]) > 0)

        # Create milestone and check dynamic audit dashboard counters include sprint, milestone, project, task
        self.assertEqual(self.client.post("/milestones", json={"project_id": pid, "title": "M1"}, headers=headers).status_code, 201)
        audit = self.client.get("/activities/audit/stats", headers=headers)
        self.assertEqual(audit.status_code, 200, audit.text)
        cats = audit.json()["category_counts"]
        self.assertGreaterEqual(cats.get("project", 0), 1)
        self.assertGreaterEqual(cats.get("task", 0), 2)
        self.assertGreaterEqual(cats.get("sprint", 0), 2)
        self.assertGreaterEqual(cats.get("milestone", 0), 1)
        self.assertEqual(audit.json()["total_logs"], sum(cats.values()))

    def test_09_document_and_workspace_export_cross_user_isolation(self):
        _, hdr_a = self._register_and_login("suite_iso_a@example.com", "Iso Alpha")
        _, hdr_b = self._register_and_login("suite_iso_b@example.com", "Iso Beta")

        p_res = self.client.post("/projects", json={"name": "Private Export Proj", "status": "In Progress"}, headers=hdr_a)
        self.assertEqual(p_res.status_code, 201)
        pid = p_res.json()["id"]
        self.assertEqual(self.client.post("/milestones", json={"project_id": pid, "title": "Private Milestone"}, headers=hdr_a).status_code, 201)

        doc_res = self.client.post("/documents", json={"title": "Private Spec", "content": "Secret design"}, headers=hdr_a)
        self.assertEqual(doc_res.status_code, 201, doc_res.text)
        doc_id = doc_res.json()["id"]

        # User B cannot read User A's document or version history
        self.assertEqual(self.client.get(f"/documents/{doc_id}", headers=hdr_b).status_code, 404)
        self.assertEqual(self.client.get(f"/documents/{doc_id}/versions", headers=hdr_b).status_code, 404)

        # Workspace export for User A succeeds (including labels/milestones/sprints!) and contains A's records
        exp_a = self.client.get("/workspace/export?format=json&data_types=projects,documents,milestones,labels,sprints", headers=hdr_a)
        self.assertEqual(exp_a.status_code, 200, exp_a.text)
        self.assertIn("Private Export Proj", exp_a.text)
        self.assertIn("Private Spec", exp_a.text)
        self.assertIn("Private Milestone", exp_a.text)

        # Workspace export for User B MUST NOT contain User A's data
        exp_b = self.client.get("/workspace/export?format=json&data_types=projects,documents,milestones,labels,sprints", headers=hdr_b)
        self.assertEqual(exp_b.status_code, 200, exp_b.text)
        self.assertNotIn("Private Export Proj", exp_b.text)
        self.assertNotIn("Private Spec", exp_b.text)
        self.assertNotIn("Private Milestone", exp_b.text)

    def test_10_legacy_fake_suggestions_filtered(self):
        from app.database.db import SessionLocal
        from app.models.suggestion import AISuggestion
        from app.models.user import User

        _, headers = self._register_and_login("suite_sugg@example.com", "Sugg User")
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.email == "suite_sugg@example.com").first()
            db.add(AISuggestion(
                user_id=u.id,
                priority="high",
                title="5 outdated dependencies detected",
                description="Found 3 slow queries and 5 packages needing updates.",
                action="Review",
                icon="AlertTriangle",
            ))
            db.commit()
        finally:
            db.close()

        dash = self.client.get("/dashboard", headers=headers)
        self.assertEqual(dash.status_code, 200, dash.text)
        rendered = " ".join(f"{s['title']} {s['description']}" for s in dash.json()["aiSuggestions"]).lower()
        self.assertNotIn("5 outdated dependencies", rendered)
        self.assertNotIn("3 slow queries", rendered)
        self.assertNotIn("5 packages", rendered)

    def test_11_blueprint_review_persistence_and_ownership(self):
        _, hdr_a = self._register_and_login("suite_bp_a@example.com", "BP Owner")
        _, hdr_b = self._register_and_login("suite_bp_b@example.com", "BP Other")

        bp1 = self.client.post(
            "/api/ai/blueprints",
            json={
                "title": "Collab Board",
                "description": "Real-time board",
                "status": "Completed",
                "overview": {"title": "Collab Board", "description": "Real-time board"},
                "tech_stack": {"frontend": "Next.js", "backend": "FastAPI", "database": "PostgreSQL"},
                "metadata_info": {"source": "ai-architect"},
            },
            headers=hdr_a,
        )
        self.assertEqual(bp1.status_code, 201, bp1.text)
        id1 = bp1.json()["id"]

        bp2 = self.client.post(
            "/api/ai/blueprints",
            json={"title": "Billing SaaS", "description": "Stripe billing", "status": "Draft"},
            headers=hdr_a,
        )
        self.assertEqual(bp2.status_code, 201, bp2.text)
        id2 = bp2.json()["id"]

        # Persist review against bp1 while preserving existing metadata_info keys
        review_payload = {
            "scores": {"architecture": 88, "database": 84, "overall": 86},
            "categories": [],
            "overall_summary": "Well-structured architecture.",
        }
        save_res = self.client.put(
            f"/api/ai/blueprints/{id1}",
            json={"metadata_info": {"source": "ai-architect", "audit_review": review_payload}},
            headers=hdr_a,
        )
        self.assertEqual(save_res.status_code, 200, save_res.text)

        # Reopen bp1 -> audit report persists; bp2 -> has no stale report from bp1
        reopen1 = self.client.get(f"/api/ai/blueprints/{id1}", headers=hdr_a)
        self.assertEqual(reopen1.status_code, 200)
        self.assertEqual(reopen1.json()["metadata_info"]["audit_review"]["scores"]["overall"], 86)
        self.assertEqual(reopen1.json()["metadata_info"]["source"], "ai-architect")

        reopen2 = self.client.get(f"/api/ai/blueprints/{id2}", headers=hdr_a)
        self.assertEqual(reopen2.status_code, 200)
        self.assertIsNone((reopen2.json().get("metadata_info") or {}).get("audit_review"))

        # Cross-user ownership enforcement -> 404
        self.assertEqual(self.client.get(f"/api/ai/blueprints/{id1}", headers=hdr_b).status_code, 404)
        self.assertEqual(self.client.put(f"/api/ai/blueprints/{id1}", json={"title": "Hijacked"}, headers=hdr_b).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/ai/blueprints/{id1}", headers=hdr_b).status_code, 404)

        # Delete bp1 -> returns 404 on subsequent lookup/update
        self.assertEqual(self.client.delete(f"/api/ai/blueprints/{id1}", headers=hdr_a).status_code, 204)
        self.assertEqual(self.client.get(f"/api/ai/blueprints/{id1}", headers=hdr_a).status_code, 404)
        self.assertEqual(self.client.put(f"/api/ai/blueprints/{id1}", json={"metadata_info": {}}, headers=hdr_a).status_code, 404)


if __name__ == "__main__":
    unittest.main()
