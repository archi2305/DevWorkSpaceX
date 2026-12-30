import hashlib
import hmac
import json
import os
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models.github import (
    GithubBranch,
    GithubCommit,
    GithubDeployment,
    GithubIssue,
    GithubPullRequest,
    GithubRepository,
    GithubWorkflowRun,
)
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.github import (
    GithubBranchResponse,
    GithubCommitResponse,
    GithubDeploymentResponse,
    GithubIssueResponse,
    GithubPullRequestCreate,
    GithubPullRequestResponse,
    GithubRepositoryCreate,
    GithubRepositoryResponse,
    GithubWorkflowRunResponse,
    LinkTaskRequest,
    OAuthCallbackRequest,
)

router = APIRouter(prefix="/github", tags=["GitHub Integration"])


@router.get("/oauth/url", summary="Get GitHub OAuth authorize URL")
def get_oauth_url(current_user: User = Depends(get_current_user)):
    client_id = settings.GITHUB_CLIENT_ID
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="GitHub OAuth is not configured on this server (missing GITHUB_CLIENT_ID).",
        )
    redirect_uri = f"{settings.OAUTH_REDIRECT_BASE_URL.rstrip('/')}/settings"
    authorize_url = (
        f"https://github.com/login/oauth/authorize"
        f"?client_id={client_id}&redirect_uri={redirect_uri}&scope=repo,user"
    )
    return {"url": authorize_url}


@router.post("/oauth/callback", summary="Link GitHub OAuth code")
def oauth_callback(
    request: OAuthCallbackRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not settings.GITHUB_CLIENT_ID or not settings.GITHUB_CLIENT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="GitHub OAuth token exchange is not configured (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).",
        )
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Live GitHub OAuth code exchange requires completing the OAuth flow via the /integrations provider.",
    )


@router.get("/repositories", response_model=List[GithubRepositoryResponse], summary="List connected repositories")
def list_repositories(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ws = db.query(Workspace).first()
    if not ws:
        return []
    return db.query(GithubRepository).filter(GithubRepository.workspace_id == ws.id).all()


@router.post("/repositories", response_model=GithubRepositoryResponse, status_code=status.HTTP_201_CREATED)
def create_repository(
    repo_data: GithubRepositoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ws = db.query(Workspace).first()
    if not ws:
        raise HTTPException(status_code=400, detail="Workspace not found")
    repo = GithubRepository(
        workspace_id=ws.id,
        name=repo_data.name,
        full_name=repo_data.full_name,
        html_url=repo_data.html_url,
    )
    db.add(repo)
    db.commit()
    db.refresh(repo)
    return repo


@router.get("/pull-requests", response_model=List[GithubPullRequestResponse])
def list_pull_requests(
    repository_id: Optional[uuid.UUID] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(GithubPullRequest)
    if repository_id:
        query = query.filter(GithubPullRequest.repository_id == repository_id)
    return query.all()


@router.post("/pull-requests", response_model=GithubPullRequestResponse, status_code=status.HTTP_201_CREATED)
def create_pull_request(
    pr_data: GithubPullRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pr = GithubPullRequest(
        repository_id=pr_data.repository_id,
        number=pr_data.number,
        title=pr_data.title,
        state=pr_data.state,
        html_url=pr_data.html_url,
        task_id=pr_data.task_id,
    )
    db.add(pr)
    db.commit()
    db.refresh(pr)
    return pr


@router.patch("/pull-requests/{pr_id}/link-task", response_model=GithubPullRequestResponse)
def link_task_to_pr(
    pr_id: uuid.UUID,
    link_data: LinkTaskRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pr = db.query(GithubPullRequest).filter(GithubPullRequest.id == pr_id).first()
    if not pr:
        raise HTTPException(status_code=404, detail="Pull request not found")
    pr.task_id = link_data.task_id
    db.commit()
    db.refresh(pr)
    return pr


@router.get("/commits", response_model=List[GithubCommitResponse])
def list_commits(
    repository_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(GithubCommit).filter(GithubCommit.repository_id == repository_id).all()


@router.get("/issues", response_model=List[GithubIssueResponse])
def list_issues(
    repository_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(GithubIssue).filter(GithubIssue.repository_id == repository_id).all()


@router.get("/branches", response_model=List[GithubBranchResponse])
def list_branches(
    repository_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(GithubBranch).filter(GithubBranch.repository_id == repository_id).all()


@router.get("/deployments", response_model=List[GithubDeploymentResponse])
def list_deployments(
    repository_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(GithubDeployment).filter(GithubDeployment.repository_id == repository_id).all()


@router.get("/workflow-runs", response_model=List[GithubWorkflowRunResponse])
def list_workflow_runs(
    repository_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(GithubWorkflowRun).filter(GithubWorkflowRun.repository_id == repository_id).all()


@router.post("/webhook", summary="Receive GitHub Webhook Events")
async def github_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()

    secret = getattr(settings, "GITHUB_WEBHOOK_SECRET", None) or os.getenv("GITHUB_WEBHOOK_SECRET")
    if secret:
        signature = request.headers.get("X-Hub-Signature-256")
        if not signature or not signature.startswith("sha256="):
            raise HTTPException(status_code=401, detail="Invalid or missing webhook signature.")
        received_hash = signature.split("sha256=")[-1]
        computed_hash = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(computed_hash, received_hash):
            raise HTTPException(status_code=401, detail="Webhook signature mismatch.")
    elif settings.ENVIRONMENT.lower() == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GITHUB_WEBHOOK_SECRET must be configured in production.",
        )

    payload = json.loads(body)
    event_type = request.headers.get("X-GitHub-Event", "ping")
    if event_type == "ping":
        return {"status": "pong"}

    if event_type == "pull_request":
        pr_data = payload.get("pull_request", {})
        repo_data = payload.get("repository", {})
        repo = db.query(GithubRepository).filter(GithubRepository.full_name == repo_data.get("full_name")).first()
        if repo:
            pr = db.query(GithubPullRequest).filter(
                GithubPullRequest.repository_id == repo.id,
                GithubPullRequest.number == pr_data.get("number"),
            ).first()
            state = "open" if pr_data.get("state") == "open" else ("merged" if pr_data.get("merged") else "closed")
            if not pr:
                pr = GithubPullRequest(
                    repository_id=repo.id,
                    number=pr_data.get("number"),
                    title=pr_data.get("title"),
                    state=state,
                    html_url=pr_data.get("html_url"),
                )
                db.add(pr)
            else:
                pr.title = pr_data.get("title")
                pr.state = state
            db.commit()

    elif event_type == "workflow_run":
        run_data = payload.get("workflow_run", {})
        repo_data = payload.get("repository", {})
        repo = db.query(GithubRepository).filter(GithubRepository.full_name == repo_data.get("full_name")).first()
        if repo:
            run = db.query(GithubWorkflowRun).filter(
                GithubWorkflowRun.repository_id == repo.id,
                GithubWorkflowRun.run_number == run_data.get("run_number"),
            ).first()
            if not run:
                run = GithubWorkflowRun(
                    repository_id=repo.id,
                    run_number=run_data.get("run_number"),
                    event=run_data.get("event"),
                    status=run_data.get("status"),
                    conclusion=run_data.get("conclusion"),
                    html_url=run_data.get("html_url"),
                )
                db.add(run)
            else:
                run.status = run_data.get("status")
                run.conclusion = run_data.get("conclusion")
            db.commit()

    return {"status": "processed"}
