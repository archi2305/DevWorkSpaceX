from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from jose import jwt, JWTError

from app.core.config import settings
from app.core.security import create_access_token
from app.dependencies.auth import get_current_user, oauth2_scheme
from app.dependencies.db import get_db
from app.models.activity import ActivityLog
from app.models.token_blacklist import BlacklistedToken
from app.models.user import User
from app.schemas.user import Token, UserLogin, UserRegister, UserResponse
from app.services.auth import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _issue_login_response(user: User, db: Session) -> dict:
    access_token = create_access_token(subject=str(user.id))
    db.add(
        ActivityLog(
            user_id=user.id,
            category="login",
            event_type="login",
            action="User Login",
            details=f"User {user.full_name} logged in",
            target_type="User",
            target_name=user.full_name,
            target_id=user.id,
        )
    )
    db.commit()
    return {
        "access_token": access_token,
        "token_type": "bearer",
    }


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user",
    description="Registers a new user in the system with their full name, email, and password.",
)
def register(user_data: UserRegister, db: Session = Depends(get_db)):
    user = AuthService.register_user(db, user_data)
    db.add(
        ActivityLog(
            user_id=user.id,
            category="login",
            event_type="create",
            action="User Registration",
            details=f"User {user.full_name} registered successfully",
            target_type="User",
            target_name=user.full_name,
            target_id=user.id,
        )
    )
    db.commit()
    return user


@router.post(
    "/login",
    response_model=Token,
    status_code=status.HTTP_200_OK,
    summary="Log in user (JSON)",
    description="Authenticates JSON email/password credentials and returns a JWT access token.",
)
def login(login_data: UserLogin, db: Session = Depends(get_db)):
    user = AuthService.authenticate_user(db, login_data)
    return _issue_login_response(user, db)


@router.post(
    "/token",
    response_model=Token,
    status_code=status.HTTP_200_OK,
    summary="OAuth2 token login (Swagger UI compatible)",
    description="Accepts application/x-www-form-urlencoded username (email) and password for Swagger UI Authorize.",
)
def login_for_access_token(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    login_data = UserLogin(email=form_data.username, password=form_data.password)
    user = AuthService.authenticate_user(db, login_data)
    return _issue_login_response(user, db)


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Log out user",
    description="Blacklists the active JWT token and logs logout activity.",
)
def logout(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    token: str = Depends(oauth2_scheme),
):
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        if isinstance(payload.get("exp"), (int, float)):
            expires_at = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
    except JWTError:
        pass

    existing = db.query(BlacklistedToken).filter(BlacklistedToken.token == token).first()
    if not existing:
        db.add(BlacklistedToken(token=token, expires_at=expires_at))

    db.add(
        ActivityLog(
            user_id=current_user.id,
            category="login",
            event_type="logout",
            action="User Logout",
            details=f"User {current_user.full_name} logged out",
            target_type="User",
            target_name=current_user.full_name,
            target_id=current_user.id,
        )
    )
    db.commit()
    return {"message": "Logged out successfully"}
