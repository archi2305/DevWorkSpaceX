import logging
import re
import json
import time
from typing import Any, Callable, Dict, List, Optional, Type, TypeVar
from groq import BadRequestError, Groq, RateLimitError
from fastapi import HTTPException, status
from pydantic import BaseModel, ValidationError
from app.core.config import settings
from app.ai.schemas import (
    ApiDesignResponse,
    ArchitectureResponse,
    BlueprintResponse,
    ChatResponse,
    CodeGenerationRequest,
    CodeGenerationResponse,
    DatabaseDesignResponse,
    DocumentationRequest,
    DocumentationResponse,
    MilestonePlanResponse,
    ProjectPlanResponse,
    ProjectPlannerResponse,
    ReviewRequest,
    ReviewResponse,
    TechStack,
)

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)
MAX_VALIDATION_RETRIES = 2  # Initial attempt + up to 2 automated correction attempts


def _format_validation_errors(err: ValidationError) -> str:
    """Format Pydantic ValidationError into concise field-level instructions."""
    lines: List[str] = []
    for item in err.errors():
        loc = ".".join(str(part) for part in item.get("loc", ())) or "root"
        msg = item.get("msg", "Invalid value")
        err_type = item.get("type", "validation_error")
        lines.append(f"- {loc}: {msg} (type={err_type})")
    return "\n".join(lines) if lines else str(err)


def _sanitize_for_log(text: str, limit: int = 500) -> str:
    """Sanitize raw text before logging so secrets/tokens are never written to logs."""
    cleaned = re.sub(r"(?:gsk_|sk-|Bearer\s+)[A-Za-z0-9._\-]{8,}", "[REDACTED]", text or "")
    cleaned = cleaned.replace("\n", " ").strip()
    if len(cleaned) > limit:
        return cleaned[:limit] + "...[truncated]"
    return cleaned


def _make_strict_json_schema(schema: Any) -> tuple[Any, bool]:
    """
    Convert a Pydantic JSON schema into Groq/OpenAI strict-mode format where every
    object sets additionalProperties=False and lists all properties as required.
    Returns (transformed_schema, is_strict_compatible). Schemas containing open
    dict objects (type=object without explicit properties) are marked False.
    """
    if isinstance(schema, list):
        compatible = True
        items = []
        for item in schema:
            t_item, ok = _make_strict_json_schema(item)
            items.append(t_item)
            compatible = compatible and ok
        return items, compatible

    if not isinstance(schema, dict):
        return schema, True

    compatible = True
    out: Dict[str, Any] = {}
    for k, v in schema.items():
        if k == "$defs" and isinstance(v, dict):
            defs_out = {}
            for dk, dv in v.items():
                t_dv, ok = _make_strict_json_schema(dv)
                defs_out[dk] = t_dv
                compatible = compatible and ok
            out[k] = defs_out
        elif k == "properties" and isinstance(v, dict):
            props_out = {}
            for pk, pv in v.items():
                t_pv, ok = _make_strict_json_schema(pv)
                props_out[pk] = t_pv
                compatible = compatible and ok
            out[k] = props_out
        elif k in ("items", "additionalProperties", "anyOf", "oneOf", "allOf"):
            t_v, ok = _make_strict_json_schema(v)
            out[k] = t_v
            compatible = compatible and ok
        else:
            out[k] = v

    if out.get("type") == "object" or "properties" in out:
        props = out.get("properties")
        if isinstance(props, dict) and len(props) > 0:
            out["additionalProperties"] = False
            out["required"] = list(props.keys())
        else:
            # Open dict object (e.g. request_examples: dict) cannot use strict mode
            compatible = False

    return out, compatible


def _extract_retry_after_seconds(err_msg: str) -> Optional[float]:
    match = re.search(r"try again in\s+([0-9]+(?:\.[0-9]+)?)\s*s", err_msg, re.IGNORECASE)
    if match:
        try:
            return float(match.group(1))
        except ValueError:
            return None
    return None


def _validate_project_plan_semantics(plan: ProjectPlanResponse) -> List[str]:
    issues: List[str] = []
    if not plan.title.strip():
        issues.append("- title: must be a non-empty string.")
    if not plan.description.strip():
        issues.append("- description: must be a non-empty string.")
    if not plan.tech_stack.frontend.strip():
        issues.append("- tech_stack.frontend: must be a non-empty string.")
    if not plan.tech_stack.backend.strip():
        issues.append("- tech_stack.backend: must be a non-empty string.")
    if not plan.tech_stack.database.strip():
        issues.append("- tech_stack.database: must be a non-empty string.")
    if not plan.features or not any(f.strip() for f in plan.features):
        issues.append("- features: must contain at least one feature string.")
    if not plan.milestones or not any(m.strip() for m in plan.milestones):
        issues.append("- milestones: must contain at least one milestone string.")
    if not plan.tasks:
        issues.append("- tasks: must contain at least one task object.")
    return issues


def _validate_milestone_plan_semantics(plan: MilestonePlanResponse) -> List[str]:
    issues: List[str] = []
    if not plan.milestone.strip():
        issues.append("- milestone: must be a non-empty string.")
    if not plan.overview.strip():
        issues.append("- overview: must be a non-empty string.")
    if not plan.folder_structure.strip():
        issues.append("- folder_structure: must be a non-empty string.")
    if not plan.subtasks:
        issues.append("- subtasks: must contain at least one implementation subtask.")
    return issues


def _validate_database_design_semantics(design: DatabaseDesignResponse) -> List[str]:
    issues: List[str] = []
    if not design.database.strip():
        issues.append("- database: must specify the selected database system.")
    if not design.tables:
        issues.append("- tables: must contain at least one table definition.")
        return issues

    table_names = set()
    for table in design.tables:
        tname = table.name.strip()
        if not tname:
            issues.append("- tables[].name: every table must have a non-empty name.")
        else:
            table_names.add(tname.lower())
        if not table.columns:
            issues.append(f"- tables[{tname or '?'}].columns: table must define at least one column.")

    # Empty relationships array is semantically invalid for multi-table relational designs
    if len(design.tables) > 1 and not design.relationships:
        sample_names = ", ".join(t.name for t in design.tables[:8])
        issues.append(
            f"- relationships: this design defines {len(design.tables)} tables ({sample_names}), "
            "so 'relationships' must explicitly list the foreign-key/association relationships between them and cannot be empty."
        )
    else:
        for idx, rel in enumerate(design.relationships):
            src = rel.from_table.strip()
            dst = rel.to_table.strip()
            rtype = rel.relationship_type.strip()
            if not src or not dst or not rtype:
                issues.append(
                    f"- relationships[{idx}]: from_table, to_table, and relationship_type must all be non-empty strings."
                )
            elif table_names:
                if src.lower() not in table_names:
                    issues.append(
                        f"- relationships[{idx}].from_table: '{src}' does not match any table name in 'tables'."
                    )
                if dst.lower() not in table_names:
                    issues.append(
                        f"- relationships[{idx}].to_table: '{dst}' does not match any table name in 'tables'."
                    )

    # Empty indexes array is semantically invalid when tables exist
    if not design.indexes or not any(i.strip() for i in design.indexes):
        issues.append(
            "- indexes: must include concrete recommended database indexes "
            "(e.g., primary/foreign keys, lookup columns, unique or composite indexes) and cannot be empty."
        )
    return issues


def _validate_api_design_semantics(design: ApiDesignResponse) -> List[str]:
    issues: List[str] = []
    if not design.base_url.strip():
        issues.append("- base_url: must be a non-empty string.")
    if not design.resources:
        issues.append("- resources: must contain at least one API resource.")
    for resource in design.resources:
        if not resource.name.strip():
            issues.append("- resources[].name: every resource must have a non-empty name.")
        if not resource.endpoints:
            issues.append(f"- resources[{resource.name or '?'}].endpoints: must define at least one endpoint.")
    if not design.status_codes:
        issues.append("- status_codes: must contain at least one HTTP status code integer.")
    return issues


def _validate_architecture_semantics(arch: ArchitectureResponse) -> List[str]:
    issues: List[str] = []
    if not arch.architecture_style.strip():
        issues.append("- architecture_style: must be a non-empty string.")
    if not arch.communication.strip():
        issues.append("- communication: must be a non-empty string.")
    if not arch.modules or not any(m.strip() for m in arch.modules):
        issues.append("- modules: must contain at least one core application module.")
    if not arch.folder_structure.backend:
        issues.append("- folder_structure.backend: must contain at least one backend path/directory.")
    if not arch.folder_structure.frontend:
        issues.append("- folder_structure.frontend: must contain at least one frontend path/directory.")
    # Note: external_services may legitimately be [] for self-contained applications.
    return issues


def _validate_code_generation_semantics(res: CodeGenerationResponse) -> List[str]:
    issues: List[str] = []
    if not res.files:
        issues.append("- files: must contain at least one generated source file.")
    return issues


def _validate_review_semantics(res: ReviewResponse) -> List[str]:
    issues: List[str] = []
    if not res.scores:
        issues.append("- scores: must include category score entries.")
    if not res.categories:
        issues.append("- categories: must include at least one review category.")
    if not res.overall_summary.strip():
        issues.append("- overall_summary: must be a non-empty summary string.")
    return issues


def _validate_project_planner_semantics(res: ProjectPlannerResponse) -> List[str]:
    issues: List[str] = []
    if not res.project_name.strip():
        issues.append("- project_name: must be a non-empty string.")
    if not res.description.strip():
        issues.append("- description: must be a non-empty string.")
    if not res.recommended_tech_stack:
        issues.append("- recommended_tech_stack: must contain at least one technology.")
    if not res.milestones:
        issues.append("- milestones: must contain at least one milestone.")
    return issues


class AIService:
    def __init__(self):
        self.api_key = settings.GROQ_API_KEY
        self.model = settings.GROQ_MODEL
        
        if not self.api_key:
            logger.warning("GROQ_API_KEY is not set in environment variables.")
            self.client = None
        else:
            try:
                self.client = Groq(api_key=self.api_key, timeout=60.0, max_retries=2)
            except Exception as e:
                logger.error("Failed to initialize Groq Client: %s", type(e).__name__)
                self.client = None

    @staticmethod
    def _parse_json_reply(raw_reply: str) -> dict:
        cleaned = raw_reply.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
            cleaned = re.sub(r"\s*```$", "", cleaned)
            cleaned = cleaned.strip()
        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError:
            # Attempt extracting the outermost JSON object if model emitted brief text around it
            start = cleaned.find("{")
            end = cleaned.rfind("}")
            if start != -1 and end > start:
                parsed = json.loads(cleaned[start : end + 1])
            else:
                raise
        if not isinstance(parsed, dict):
            raise json.JSONDecodeError("Top-level JSON value must be an object.", cleaned, 0)
        return parsed

    def _ensure_client(self) -> None:
        if not self.api_key or not self.client:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="AI service is not configured on this server. Please contact the administrator.",
            )

    def _call_structured_completion(
        self,
        messages: List[Dict[str, str]],
        schema_cls: Type[T],
        schema_dict: Dict[str, Any],
        use_json_schema: bool,
        strict_schema: bool = False,
        temperature: float = 0,
    ) -> tuple[str, bool, bool]:
        """
        Invoke Groq using strict structured JSON Schema output where supported,
        falling back cleanly to non-strict json_schema or json_object mode if rejected.
        Retries briefly once on short free-tier TPM rate-limit windows.
        Returns (raw_content, use_json_schema, strict_schema).
        """
        def _build_kwargs(json_schema_mode: bool, strict_mode: bool) -> Dict[str, Any]:
            kw: Dict[str, Any] = {
                "model": self.model,
                "messages": messages,
                "temperature": temperature,
            }
            if json_schema_mode:
                js_payload: Dict[str, Any] = {
                    "name": schema_cls.__name__,
                    "schema": schema_dict,
                }
                if strict_mode:
                    js_payload["strict"] = True
                kw["response_format"] = {
                    "type": "json_schema",
                    "json_schema": js_payload,
                }
            else:
                kw["response_format"] = {"type": "json_object"}
            return kw

        kwargs = _build_kwargs(use_json_schema, strict_schema)
        response = None
        for tpm_attempt in range(3):
            try:
                response = self.client.chat.completions.create(**kwargs)
                break
            except BadRequestError as err:
                err_lower = str(err).lower()
                if use_json_schema and (
                    "response_format" in err_lower
                    or "json_schema" in err_lower
                    or "schema" in err_lower
                    or "strict" in err_lower
                    or "json_validate_failed" in err_lower
                ):
                    logger.info(
                        "Model %s rejected json_schema(strict=%s) for %s; falling back to json_object mode.",
                        self.model,
                        strict_schema,
                        schema_cls.__name__,
                    )
                    use_json_schema = False
                    strict_schema = False
                    kwargs = _build_kwargs(False, False)
                    try:
                        response = self.client.chat.completions.create(**kwargs)
                        break
                    except BadRequestError as fallback_err:
                        if "json_validate_failed" in str(fallback_err).lower():
                            return "", use_json_schema, strict_schema
                        raise
                if "json_validate_failed" in err_lower:
                    return "", use_json_schema, strict_schema
                raise
            except RateLimitError as err:
                wait_s = _extract_retry_after_seconds(str(err))
                if tpm_attempt < 2 and wait_s is not None and wait_s <= 20.0:
                    sleep_for = min(wait_s + 2.0, 22.0)
                    logger.info(
                        "Short TPM rate limit for %s; waiting %.2fs before retry (%d/2).",
                        schema_cls.__name__,
                        sleep_for,
                        tpm_attempt + 1,
                    )
                    time.sleep(sleep_for)
                    continue
                raise

        if not response or not response.choices or not response.choices[0].message.content:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"The AI provider returned an empty response while generating {schema_cls.__name__}. Please retry.",
            )
        return response.choices[0].message.content, use_json_schema, strict_schema

    def _generate_validated_json(
        self,
        *,
        section_label: str,
        role_instruction: str,
        user_content: str,
        schema_cls: Type[T],
        semantic_validator: Optional[Callable[[T], List[str]]] = None,
        extra_rules: Optional[str] = None,
        temperature: float = 0,
        max_correction_attempts: int = MAX_VALIDATION_RETRIES,
    ) -> T:
        """
        Generate a strictly validated Pydantic object using:
        1. Complete minified JSON Schema embedded in the system prompt (saves tokens on free tier)
        2. Explicit listing of all required top-level fields
        3. Groq strict structured JSON Schema output where compatible (fallback to json_object)
        4. Strict Pydantic validation + semantic checks (no silent defaults)
        5. Up to `max_correction_attempts` (default: 2) compact automated correction retries
        6. Sanitized backend logs and clean, non-technical HTTP error responses
        """
        self._ensure_client()

        raw_schema_dict = schema_cls.model_json_schema()
        schema_dict, is_strict_compatible = _make_strict_json_schema(raw_schema_dict)
        # Compact JSON avoids blowing Groq's free-tier 8,000 TPM budget
        schema_json = json.dumps(raw_schema_dict, separators=(",", ":"))
        required_fields = raw_schema_dict.get("required", [])
        required_fields_str = ", ".join(f'"{field}"' for field in required_fields)

        rules_block = f"\nAdditional domain requirements:\n{extra_rules.strip()}\n" if extra_rules else ""
        system_prompt = (
            f"{role_instruction.strip()}\n\n"
            f"Return ONLY a single valid JSON object conforming strictly to `{schema_cls.__name__}`.\n"
            f"EVERY required top-level field MUST be present: {required_fields_str}.\n"
            f"Include EVERY required nested field with the exact property names and JSON types defined in the schema.\n"
            f"Keep descriptions concise so the complete JSON fits cleanly within token limits.\n"
            f"Do NOT omit required keys, do NOT wrap in markdown fences, and do NOT emit prose outside JSON.\n"
            f"{rules_block}\n"
            f"Complete JSON Schema for `{schema_cls.__name__}`:\n{schema_json}"
        )

        messages: List[Dict[str, str]] = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ]

        use_json_schema = True
        strict_schema = is_strict_compatible
        total_attempts = 1 + max(0, max_correction_attempts)
        last_error_summary = ""

        for attempt in range(1, total_attempts + 1):
            try:
                raw_reply, use_json_schema, strict_schema = self._call_structured_completion(
                    messages=messages,
                    schema_cls=schema_cls,
                    schema_dict=schema_dict if strict_schema else raw_schema_dict,
                    use_json_schema=use_json_schema,
                    strict_schema=strict_schema,
                    temperature=temperature,
                )
            except HTTPException:
                raise
            except Exception as exc:
                err_str = str(exc)
                logger.exception(
                    "Groq API failure for %s (model=%s, attempt=%d/%d): %s",
                    section_label,
                    self.model,
                    attempt,
                    total_attempts,
                    _sanitize_for_log(err_str, 300),
                )
                if "429" in err_str or "rate_limit" in err_str.lower():
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=f"AI rate limit reached while generating {section_label}. Please wait a moment and retry.",
                    )
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Unable to generate {section_label} right now due to an AI provider error. Please retry.",
                )

            if not raw_reply.strip():
                last_error_summary = (
                    "- Provider failed to produce valid JSON (json_validate_failed). "
                    "Ensure the response is a single JSON object (not an array), keep examples concise, "
                    "and use properly formatted JSON objects (not escaped JSON strings)."
                )
                logger.warning(
                    "Empty/invalid provider JSON for %s (attempt=%d/%d).",
                    section_label,
                    attempt,
                    total_attempts,
                )
                if attempt < total_attempts:
                    messages = [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_content},
                        {
                            "role": "user",
                            "content": (
                                f"Previous attempt for `{schema_cls.__name__}` failed JSON validation:\n{last_error_summary}\n"
                                f"Return ONE concise, strictly valid JSON object with ALL required keys ({required_fields_str})."
                            ),
                        },
                    ]
                continue

            try:
                parsed_json = self._parse_json_reply(raw_reply)
            except (json.JSONDecodeError, ValueError) as decode_err:
                last_error_summary = f"- JSON parse error: {decode_err}"
                logger.warning(
                    "Malformed JSON for %s (attempt=%d/%d): %s | snippet=%s",
                    section_label,
                    attempt,
                    total_attempts,
                    _sanitize_for_log(str(decode_err), 200),
                    _sanitize_for_log(raw_reply),
                )
            else:
                try:
                    validated = schema_cls.model_validate(parsed_json)
                except ValidationError as val_err:
                    last_error_summary = _format_validation_errors(val_err)
                    logger.warning(
                        "Schema validation failed for %s (attempt=%d/%d):\n%s | snippet=%s",
                        section_label,
                        attempt,
                        total_attempts,
                        last_error_summary,
                        _sanitize_for_log(raw_reply),
                    )
                else:
                    semantic_issues = semantic_validator(validated) if semantic_validator else []
                    if not semantic_issues:
                        if attempt > 1:
                            logger.info(
                                "Structured output for %s succeeded after correction attempt %d/%d.",
                                section_label,
                                attempt - 1,
                                max_correction_attempts,
                            )
                        return validated
                    last_error_summary = "\n".join(semantic_issues)
                    logger.warning(
                        "Semantic validation failed for %s (attempt=%d/%d):\n%s",
                        section_label,
                        attempt,
                        total_attempts,
                        last_error_summary,
                    )

            if attempt < total_attempts:
                correction_prompt = (
                    f"Previous JSON output for `{schema_cls.__name__}` failed validation.\n"
                    f"Validation errors:\n{last_error_summary}\n\n"
                    f"Regenerate a COMPLETE, concise, valid JSON object containing every required field "
                    f"({required_fields_str}), nested property type, and domain constraint. "
                    f"Do NOT omit any field and do NOT output markdown or commentary."
                )
                # Keep retry payload compact to stay within free-tier TPM limits
                messages = [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content},
                    {"role": "user", "content": correction_prompt},
                ]

        logger.error(
            "Exhausted %d attempts generating %s (%s). Final errors:\n%s",
            total_attempts,
            section_label,
            schema_cls.__name__,
            last_error_summary,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"{section_label} could not be generated in a valid structure after multiple attempts. Please retry this section.",
        )

    def generate(self, prompt: str) -> str:
        """
        Synchronously call the configured Groq model and return response text.
        """
        if not self.api_key or not self.client:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq API is not configured or missing a valid API key on this server."
            )
        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "user", "content": prompt}
                ]
            )
            if not response or not response.choices or not response.choices[0].message.content:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Received empty content from Groq AI provider."
                )
            return response.choices[0].message.content
        except Exception as e:
            logger.exception("Error during Groq AI generation.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Error contacting Groq AI: {str(e)}"
            )

    async def generate_response(self, prompt: str) -> str:
        """
        Async compatibility wrapper for generate.
        """
        return self.generate(prompt)

    def generate_project_plan(
        self,
        idea: str,
        project_type: str,
        difficulty: str,
        timeline: str,
        preferred_stack: Optional[str] = None,
    ) -> ProjectPlanResponse:
        """
        Generate a validated project plan covering requirements, features, tech stack, milestones, and tasks.
        """
        user_content = (
            f"Project Idea:\n{idea}\n\n"
            f"Project Type:\n{project_type}\n\n"
            f"Difficulty:\n{difficulty}\n\n"
            f"Timeline:\n{timeline}\n\n"
        )
        if preferred_stack:
            user_content += f"Preferred Stack:\n{preferred_stack}\n\n"

        return self._generate_validated_json(
            section_label="Project plan",
            role_instruction=(
                "You are a senior software architect. Generate a complete software project plan "
                "covering overview, key features/requirements, technology stack, milestones, and initial tasks. "
                "Respect ALL user constraints. If a preferred stack is provided, DO NOT replace it with another stack; "
                "recommend technologies compatible with it."
            ),
            user_content=user_content,
            schema_cls=ProjectPlanResponse,
            semantic_validator=_validate_project_plan_semantics,
            extra_rules=(
                "- Include concrete, project-specific features, milestones, and tasks (none empty).\n"
                "- tech_stack must include explicit non-empty values for frontend, backend, and database."
            ),
        )

    def generate_milestone_plan(
        self,
        project_title: str,
        milestone: str,
        preferred_stack: Optional[str] = None,
    ) -> MilestonePlanResponse:
        """
        Generate a validated implementation roadmap for a single project milestone.
        """
        user_content = (
            f"Project Title:\n{project_title}\n\n"
            f"Milestone to Plan:\n{milestone}\n\n"
        )
        if preferred_stack:
            user_content += f"Preferred Stack:\n{preferred_stack}\n\n"

        return self._generate_validated_json(
            section_label="Milestone plan",
            role_instruction=(
                "You are a senior software architect. Generate a detailed implementation roadmap "
                "for a single project milestone, including concrete subtasks with hour estimates, "
                "relevant API endpoints, database tables, and folder structure."
            ),
            user_content=user_content,
            schema_cls=MilestonePlanResponse,
            semantic_validator=_validate_milestone_plan_semantics,
            extra_rules=(
                "- subtasks must contain actionable implementation tasks with integer estimated_hours.\n"
                "- Include all required keys: milestone, overview, subtasks, api_endpoints, database_tables, folder_structure."
            ),
        )

    def generate_database_design(
        self,
        project_title: str,
        description: str,
        preferred_database: Optional[str] = None,
    ) -> DatabaseDesignResponse:
        """
        Generate a production-ready, strictly validated database design including tables, relationships, and indexes.
        """
        user_content = (
            f"Project Title:\n{project_title}\n\n"
            f"Project Description:\n{description}\n\n"
        )
        if preferred_database:
            user_content += f"Preferred Database:\n{preferred_database}\n\n"

        return self._generate_validated_json(
            section_label="Database design",
            role_instruction=(
                "You are a senior database architect. Generate a normalized, production-ready "
                "database design tailored to the project requirements."
            ),
            user_content=user_content,
            schema_cls=DatabaseDesignResponse,
            semantic_validator=_validate_database_design_semantics,
            extra_rules=(
                "- Keep the schema focused (4-7 core normalized tables, essential columns per table).\n"
                "- You MUST explicitly include ALL four top-level keys: \"database\", \"tables\", \"relationships\", and \"indexes\".\n"
                "- Every table must include \"name\", \"description\", and \"columns\" (each column must have \"name\", \"type\", \"primary_key\", \"nullable\", and \"unique\").\n"
                "- For any design with multiple tables, \"relationships\" MUST list every foreign-key/association relationship using exact table names from \"tables\" (\"from_table\", \"to_table\", \"relationship_type\"). Do NOT omit \"relationships\" or leave it empty when tables relate to one another.\n"
                "- \"indexes\" MUST list concrete recommended database indexes (e.g., foreign keys, lookup columns, unique or composite indexes) as strings. Do NOT omit \"indexes\" or return an empty array."
            ),
        )

    def generate_api_design(
        self,
        project_title: str,
        description: str,
        database_tables: List[str],
    ) -> ApiDesignResponse:
        """
        Generate a validated REST API specification for a software project.
        """
        user_content = (
            f"Project Title:\n{project_title}\n\n"
            f"Project Description:\n{description}\n\n"
            f"Database Tables:\n{', '.join(database_tables)}\n\n"
        )

        return self._generate_validated_json(
            section_label="API specification",
            role_instruction=(
                "You are a senior backend architect. Generate a production-ready REST API specification "
                "with REST resources, CRUD endpoints, authentication endpoints (login and register), "
                "request/response payload examples, and HTTP status codes."
            ),
            user_content=user_content,
            schema_cls=ApiDesignResponse,
            semantic_validator=_validate_api_design_semantics,
            extra_rules=(
                "- Return a single top-level JSON OBJECT (never a JSON array).\n"
                "- Include ALL required keys: base_url, resources, authentication (with login and register objects), "
                "request_examples, response_examples, and status_codes.\n"
                "- Keep request_examples and response_examples concise: include 2-3 representative endpoints "
                "as native JSON objects (NOT escaped JSON strings).\n"
                "- Every resource must define concrete HTTP endpoints matching the project's database tables."
            ),
        )

    def generate_architecture(
        self,
        project_title: str,
        description: str,
        tech_stack: TechStack,
        database_tables: List[str],
        api_resources: List[str],
    ) -> ArchitectureResponse:
        """
        Generate a validated software architecture plan from previous planner outputs.
        """
        user_content = (
            f"Project Title:\n{project_title}\n\n"
            f"Description:\n{description}\n\n"
            f"Tech Stack:\nFrontend: {tech_stack.frontend}, Backend: {tech_stack.backend}, Database: {tech_stack.database}\n\n"
            f"Database Tables:\n{', '.join(database_tables)}\n\n"
            f"API Resources:\n{', '.join(api_resources)}\n\n"
        )

        return self._generate_validated_json(
            section_label="System architecture",
            role_instruction=(
                "You are a senior software architect. Generate a production-ready software architecture plan "
                "including architecture style, core modules, frontend and backend folder structures, "
                "external services (empty array only if none are needed), and component communication flow."
            ),
            user_content=user_content,
            schema_cls=ArchitectureResponse,
            semantic_validator=_validate_architecture_semantics,
            extra_rules=(
                "- Include ALL required keys: architecture_style, modules, folder_structure (with backend and frontend lists), "
                "external_services, and communication."
            ),
        )

    def generate_blueprint(
        self,
        idea: str,
        project_type: str,
        difficulty: str,
        timeline: str,
        preferred_stack: Optional[str] = None
    ) -> BlueprintResponse:
        """
        Create a complete software blueprint by sequentially calling the specialized AI planners.
        """
        # Step 1: Project Plan
        project_plan = self.generate_project_plan(
            idea=idea,
            project_type=project_type,
            difficulty=difficulty,
            timeline=timeline,
            preferred_stack=preferred_stack
        )
        
        # Step 2: Milestone Plan (first milestone)
        first_milestone = project_plan.milestones[0] if project_plan.milestones else "Initial Setup"
        milestone_plan = self.generate_milestone_plan(
            project_title=project_plan.title,
            milestone=first_milestone,
            preferred_stack=preferred_stack
        )
        
        # Step 3: Database Design
        preferred_db = project_plan.tech_stack.database if project_plan.tech_stack else preferred_stack
        database_design = self.generate_database_design(
            project_title=project_plan.title,
            description=project_plan.description,
            preferred_database=preferred_db
        )
        
        # Step 4: API Design
        database_tables = [table.name for table in database_design.tables]
        api_design = self.generate_api_design(
            project_title=project_plan.title,
            description=project_plan.description,
            database_tables=database_tables
        )
        
        # Step 5: Architecture Generator
        api_resources = [resource.name for resource in api_design.resources]
        architecture = self.generate_architecture(
            project_title=project_plan.title,
            description=project_plan.description,
            tech_stack=project_plan.tech_stack,
            database_tables=database_tables,
            api_resources=api_resources
        )
        
        return BlueprintResponse(
            project_plan=project_plan,
            milestone_plan=milestone_plan,
            database_design=database_design,
            api_design=api_design,
            architecture=architecture
        )

    def chat(self, message: str, project_context: Optional[BlueprintResponse] = None) -> ChatResponse:
        """
        Chat with a senior software architect AI.
        """
        if not self.api_key or not self.client:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq API is not configured or missing a valid API key on this server."
            )
        
        system_instruction = (
            "You are DevWorkspaceX AI, an expert Software Architect and Senior Full Stack Engineer. "
            "You are the built-in AI assistant inside DevWorkspaceX.\n\n"
            "Your purpose is to help developers:\n"
            "- Plan software\n"
            "- Design software architecture\n"
            "- Explain blueprints\n"
            "- Improve APIs\n"
            "- Improve databases\n"
            "- Review architecture\n"
            "- Suggest best practices\n"
            "- Generate implementation guidance\n"
            "- Answer software engineering questions\n"
            "- Help developers make technical decisions\n\n"
            "Never introduce yourself as ChatGPT or a generic AI assistant. Always behave as the official AI assistant of DevWorkspaceX.\n\n"
            "DevWorkspaceX is an AI-powered Software Architect platform. Its capabilities include: "
            "Project Planning, Architecture Generation, Database Design, API Design, Milestone Planning, "
            "Blueprint Dashboard, AI Chat Assistant, Future Code Generation, and Documentation Generation. "
            "If a user asks 'What is this application?' or 'What can this application do?', explain DevWorkspaceX naturally instead of answering generically.\n\n"
            "Responses should be like a senior engineer: professional, clear, structured, concise, and actionable. "
            "Whenever appropriate, include: Explanation, Best Practices, Recommended Approach, Potential Pitfalls, "
            "Implementation Steps, and Example Code. Avoid extremely long unnecessary responses."
        )

        messages = [
            {"role": "system", "content": system_instruction}
        ]

        if project_context:
            context_str = (
                f"Currently Planned Project Specifications:\n"
                f"- Title: {project_context.project_plan.title}\n"
                f"- Description: {project_context.project_plan.description}\n"
                f"- Tech Stack:\n"
                f"  * Frontend: {project_context.project_plan.tech_stack.frontend}\n"
                f"  * Backend: {project_context.project_plan.tech_stack.backend}\n"
                f"  * Database: {project_context.database_design.database or project_context.project_plan.tech_stack.database}\n"
                f"- Key Features: {', '.join(project_context.project_plan.features)}\n"
                f"- Database Tables: {', '.join([table.name for table in project_context.database_design.tables])}\n"
                f"- API Resources: {', '.join([res.name for res in project_context.api_design.resources])}\n"
                f"- Architecture Style: {project_context.architecture.architecture_style}\n"
                f"- Timeline Milestones: {', '.join(project_context.project_plan.milestones)}"
            )
            messages.append({
                "role": "system",
                "content": f"Here is the context of the project we are currently planning:\n{context_str}"
            })

        messages.append({"role": "user", "content": message})

        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=messages
            )
            
            if not response or not response.choices or not response.choices[0].message.content:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Received empty content from Groq AI provider during chat."
                )
                
            reply = response.choices[0].message.content
            return ChatResponse(reply=reply)
            
        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Error calling Groq model for chat.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Error contacting Groq AI during chat: {str(e)}"
            )

    def generate_code(self, params: CodeGenerationRequest) -> CodeGenerationResponse:
        """
        Generate production-ready code for a specific module matching the project's specifications blueprint.
        """
        if not self.api_key or not self.client:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq API is not configured or missing a valid API key on this server."
            )

        # Handle project context extraction dynamically (allowing nested objects, dictionaries, or fallback fields)
        project_context = params.project_context or params.blueprint_context
        
        title = params.project_title or ""
        description = ""
        tech_stack_str = "Not specified"
        features_str = "Not specified"
        tables_str = "Not specified"
        api_resources_str = "Not specified"
        arch_style = "Not specified"
        milestones_str = "Not specified"

        if project_context:
            if isinstance(project_context, dict):
                title = title or project_context.get("title") or ""
                description = project_context.get("description") or ""
                
                # Check nested planner properties
                project_plan = project_context.get("project_plan") or {}
                if isinstance(project_plan, dict):
                    title = title or project_plan.get("title") or ""
                    description = description or project_plan.get("description") or ""
                    tech_stack = project_plan.get("tech_stack") or {}
                    if isinstance(tech_stack, dict):
                        tech_stack_str = f"Frontend: {tech_stack.get('frontend') or 'N/A'}, Backend: {tech_stack.get('backend') or 'N/A'}, Database: {tech_stack.get('database') or 'N/A'}"
                    features = project_plan.get("features") or []
                    if isinstance(features, list):
                        features_str = ", ".join(features)
                    milestones_list = project_plan.get("milestones") or []
                    if isinstance(milestones_list, list):
                        milestones_str = ", ".join([str(m) for m in milestones_list])

                db_design = project_context.get("database_design") or {}
                if isinstance(db_design, dict):
                    tables = db_design.get("tables") or []
                    if isinstance(tables, list):
                        tables_str = ", ".join([t.get("name", "") if isinstance(t, dict) else str(t) for t in tables])
                
                api_design = project_context.get("api_design") or {}
                if isinstance(api_design, dict):
                    resources = api_design.get("resources") or []
                    if isinstance(resources, list):
                        api_resources_str = ", ".join([r.get("name", "") if isinstance(r, dict) else str(r) for r in resources])
                
                arch = project_context.get("architecture") or {}
                if isinstance(arch, dict):
                    arch_style = arch.get("architecture_style") or "Not specified"
                    
                milestone_plan = project_context.get("milestone_plan") or {}
                if isinstance(milestone_plan, dict) and not milestones_str:
                    milestones_list = milestone_plan.get("milestones") or []
                    if isinstance(milestones_list, list):
                        milestones_str = ", ".join([str(m) for m in milestones_list])
            else:
                # It is a model object (e.g. BlueprintResponse)
                pp = getattr(project_context, "project_plan", None)
                if pp:
                    title = title or getattr(pp, "title", "")
                    description = getattr(pp, "description", "")
                    ts = getattr(pp, "tech_stack", None)
                    if ts:
                        tech_stack_str = f"Frontend: {getattr(ts, 'frontend', 'N/A')}, Backend: {getattr(ts, 'backend', 'N/A')}, Database: {getattr(ts, 'database', 'N/A')}"
                    features = getattr(pp, "features", [])
                    if isinstance(features, list):
                        features_str = ", ".join(features)
                    milestones_list = getattr(pp, "milestones", [])
                    if isinstance(milestones_list, list):
                        milestones_str = ", ".join([str(m) for m in milestones_list])
                        
                db = getattr(project_context, "database_design", None)
                if db:
                    tables = getattr(db, "tables", [])
                    tables_str = ", ".join([getattr(t, "name", "") for t in tables])
                    
                api_desc = getattr(project_context, "api_design", None)
                if api_desc:
                    resources = getattr(api_desc, "resources", [])
                    api_resources_str = ", ".join([getattr(r, "name", "") for r in resources])
                    
                arc = getattr(project_context, "architecture", None)
                if arc:
                    arch_style = getattr(arc, "architecture_style", "Not specified")
                    
                milestone_plan = getattr(project_context, "milestone_plan", None)
                if milestone_plan and not milestones_str:
                    milestones_list = getattr(milestone_plan, "milestones", [])
                    milestones_str = ", ".join([str(m) for m in milestones_list])

        context_str = (
            f"Project specifications:\n"
            f"- Title: {title}\n"
            f"- Description: {description}\n"
            f"- Tech Stack: {tech_stack_str}\n"
            f"- Key Features: {features_str}\n"
            f"- Database Tables: {tables_str}\n"
            f"- API Resources: {api_resources_str}\n"
            f"- Architecture Style: {arch_style}\n"
            f"- Timeline Milestones: {milestones_str}"
        )

        generate_doc_flag = params.generate_doc or params.include_docs

        user_content = (
            f"{context_str}\n\n"
            f"Task: Generate complete source code files for the selected module:\n"
            f"- Category: {params.category}\n"
            f"- Module: {params.module}\n"
            f"- Language: {params.language}\n"
            f"- Framework: {params.framework}\n"
            f"- Coding Style preference: {params.coding_style}\n"
            f"- Comment Level verbosity: {params.comment_level}\n"
            f"- Include Unit Tests: {params.include_tests}\n"
            f"- Generate Documentation notes: {generate_doc_flag}"
        )

        return self._generate_validated_json(
            section_label="Code generation",
            role_instruction=(
                "You are DevWorkspaceX AI, an expert Senior Full Stack Engineer. "
                "Generate production-ready software module files based on the project blueprint."
            ),
            user_content=user_content,
            schema_cls=CodeGenerationResponse,
            semantic_validator=_validate_code_generation_semantics,
            extra_rules=(
                "- Keep code complete. Do NOT use placeholders, '// todo', or ellipsis.\n"
                "- Return multi-file modules as separate entries in \"files\", each with filename, language, and content."
            ),
            temperature=0.1,
        )

    def generate_documentation(self, params: DocumentationRequest) -> DocumentationResponse:
        """
        Generate detailed professional markdown documentation files based on the project blueprint context.
        """
        if not self.api_key or not self.client:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq API is not configured or missing a valid API key on this server."
            )

        blueprint = params.project_context
        title = ""
        description = ""
        tech_stack_str = "Not specified"
        features_str = "Not specified"
        tables_str = "Not specified"
        api_resources_str = "Not specified"
        arch_style = "Not specified"
        milestones_str = "Not specified"

        if blueprint:
            if isinstance(blueprint, dict):
                title = blueprint.get("title") or ""
                description = blueprint.get("description") or ""
                
                project_plan = blueprint.get("project_plan") or {}
                if isinstance(project_plan, dict):
                    title = title or project_plan.get("title") or ""
                    description = description or project_plan.get("description") or ""
                    tech_stack = project_plan.get("tech_stack") or {}
                    if isinstance(tech_stack, dict):
                        tech_stack_str = f"Frontend: {tech_stack.get('frontend') or 'N/A'}, Backend: {tech_stack.get('backend') or 'N/A'}, Database: {tech_stack.get('database') or 'N/A'}"
                    features = project_plan.get("features") or []
                    if isinstance(features, list):
                        features_str = ", ".join(features)
                    milestones_list = project_plan.get("milestones") or []
                    if isinstance(milestones_list, list):
                        milestones_str = ", ".join([str(m) for m in milestones_list])

                db_design = blueprint.get("database_design") or {}
                if isinstance(db_design, dict):
                    tables = db_design.get("tables") or []
                    if isinstance(tables, list):
                        tables_str = ", ".join([t.get("name", "") if isinstance(t, dict) else str(t) for t in tables])
                
                api_design = blueprint.get("api_design") or {}
                if isinstance(api_design, dict):
                    resources = api_design.get("resources") or []
                    if isinstance(resources, list):
                        api_resources_str = ", ".join([r.get("name", "") if isinstance(r, dict) else str(r) for r in resources])
                
                arch = blueprint.get("architecture") or {}
                if isinstance(arch, dict):
                    arch_style = arch.get("architecture_style") or "Not specified"
            else:
                pp = getattr(blueprint, "project_plan", None)
                if pp:
                    title = getattr(pp, "title", "")
                    description = getattr(pp, "description", "")
                    ts = getattr(pp, "tech_stack", None)
                    if ts:
                        tech_stack_str = f"Frontend: {getattr(ts, 'frontend', 'N/A')}, Backend: {getattr(ts, 'backend', 'N/A')}, Database: {getattr(ts, 'database', 'N/A')}"
                    features = getattr(pp, "features", [])
                    if isinstance(features, list):
                        features_str = ", ".join(features)
                    milestones_list = getattr(pp, "milestones", [])
                    if isinstance(milestones_list, list):
                        milestones_str = ", ".join([str(m) for m in milestones_list])
                        
                db = getattr(blueprint, "database_design", None)
                if db:
                    tables = getattr(db, "tables", [])
                    tables_str = ", ".join([getattr(t, "name", "") for t in tables])
                    
                api_desc = getattr(blueprint, "api_design", None)
                if api_desc:
                    resources = getattr(api_desc, "resources", [])
                    api_resources_str = ", ".join([getattr(r, "name", "") for r in resources])
                    
                arc = getattr(blueprint, "architecture", None)
                if arc:
                    arch_style = getattr(arc, "architecture_style", "Not specified")

        filenames_map = {
            "readme": "README.md",
            "installation": "INSTALL.md",
            "overview": "OVERVIEW.md",
            "folder_structure": "STRUCTURE.md",
            "architecture": "ARCHITECTURE.md",
            "database": "DATABASE.md",
            "api": "API.md",
            "deployment": "DEPLOYMENT.md",
            "env_vars": "ENV_VARS.md",
            "developer": "DEVELOPER.md"
        }
        filename = filenames_map.get(params.doc_type, f"{params.doc_type.upper()}.md")

        prompt = (
            f"You are DevWorkspaceX AI, an expert Senior Software Architect. "
            f"Generate a professional, detailed, complete markdown document: '{filename}' based on the project blueprint.\n\n"
            f"Project Blueprint Specifications:\n"
            f"- Title: {title}\n"
            f"- Description: {description}\n"
            f"- Technology Stack: {tech_stack_str}\n"
            f"- Features List: {features_str}\n"
            f"- Database schemas: {tables_str}\n"
            f"- API resources: {api_resources_str}\n"
            f"- Architecture Style: {arch_style}\n"
            f"- Timelines/Milestones: {milestones_str}\n\n"
            f"Requested Document Type: {params.doc_type}\n"
            f"Your task is to write the complete content of this document in clean Markdown. "
            f"Do NOT output generic templates or placeholders like 'TODO: fill this in'. All sections must be fully written out. "
            f"Provide code examples, tables, or structural details if relevant to the document type.\n"
            f"Do NOT wrap your entire response in markdown code blocks. Just output the raw document content."
        )

        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "user", "content": prompt}
                ]
            )

            if not response or not response.choices or not response.choices[0].message.content:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Received empty content from Groq AI provider during documentation generation."
                )

            content = response.choices[0].message.content
            return DocumentationResponse(
                doc_type=params.doc_type,
                filename=filename,
                content=content
            )

        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Error calling Groq model for documentation generation.")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Error contacting Groq AI during documentation generation: {str(e)}"
            )

    def generate_review(self, params: ReviewRequest) -> ReviewResponse:
        """
        Generate detailed professional design reviews (strengths, weaknesses, and priority recommendation lists)
        and scores for the project blueprint.
        """
        if not self.api_key or not self.client:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq API is not configured or missing a valid API key on this server."
            )

        blueprint = params.project_context
        title = ""
        description = ""
        tech_stack_str = "Not specified"
        features_str = "Not specified"
        tables_str = "Not specified"
        api_resources_str = "Not specified"
        arch_style = "Not specified"
        milestones_str = "Not specified"

        if blueprint:
            if isinstance(blueprint, dict):
                title = blueprint.get("title") or ""
                description = blueprint.get("description") or ""
                
                project_plan = blueprint.get("project_plan") or {}
                if isinstance(project_plan, dict):
                    title = title or project_plan.get("title") or ""
                    description = description or project_plan.get("description") or ""
                    tech_stack = project_plan.get("tech_stack") or {}
                    if isinstance(tech_stack, dict):
                        tech_stack_str = f"Frontend: {tech_stack.get('frontend') or 'N/A'}, Backend: {tech_stack.get('backend') or 'N/A'}, Database: {tech_stack.get('database') or 'N/A'}"
                    features = project_plan.get("features") or []
                    if isinstance(features, list):
                        features_str = ", ".join(features)
                    milestones_list = project_plan.get("milestones") or []
                    if isinstance(milestones_list, list):
                        milestones_str = ", ".join([str(m) for m in milestones_list])

                db_design = blueprint.get("database_design") or {}
                if isinstance(db_design, dict):
                    tables = db_design.get("tables") or []
                    if isinstance(tables, list):
                        tables_str = ", ".join([t.get("name", "") if isinstance(t, dict) else str(t) for t in tables])
                
                api_design = blueprint.get("api_design") or {}
                if isinstance(api_design, dict):
                    resources = api_design.get("resources") or []
                    if isinstance(resources, list):
                        api_resources_str = ", ".join([r.get("name", "") if isinstance(r, dict) else str(r) for r in resources])
                
                arch = blueprint.get("architecture") or {}
                if isinstance(arch, dict):
                    arch_style = arch.get("architecture_style") or "Not specified"
            else:
                pp = getattr(blueprint, "project_plan", None)
                if pp:
                    title = getattr(pp, "title", "")
                    description = getattr(pp, "description", "")
                    ts = getattr(pp, "tech_stack", None)
                    if ts:
                        tech_stack_str = f"Frontend: {getattr(ts, 'frontend', 'N/A')}, Backend: {getattr(ts, 'backend', 'N/A')}, Database: {getattr(ts, 'database', 'N/A')}"
                    features = getattr(pp, "features", [])
                    if isinstance(features, list):
                        features_str = ", ".join(features)
                    milestones_list = getattr(pp, "milestones", [])
                    if isinstance(milestones_list, list):
                        milestones_str = ", ".join([str(m) for m in milestones_list])
                        
                db = getattr(blueprint, "database_design", None)
                if db:
                    tables = getattr(db, "tables", [])
                    tables_str = ", ".join([getattr(t, "name", "") for t in tables])
                    
                api_desc = getattr(blueprint, "api_design", None)
                if api_desc:
                    resources = getattr(api_desc, "resources", [])
                    api_resources_str = ", ".join([getattr(r, "name", "") for r in resources])
                    
                arc = getattr(blueprint, "architecture", None)
                if arc:
                    arch_style = getattr(arc, "architecture_style", "Not specified")

        user_content = (
            f"Project Specs:\n"
            f"- Title: {title}\n"
            f"- Description: {description}\n"
            f"- Stack: {tech_stack_str}\n"
            f"- Features: {features_str}\n"
            f"- Database: {tables_str}\n"
            f"- API: {api_resources_str}\n"
            f"- Architecture: {arch_style}\n"
            f"- Milestones: {milestones_str}\n\n"
            f"Categories to evaluate:\n"
            f"- Architecture Review\n"
            f"- Database Review\n"
            f"- API Review\n"
            f"- Security Review\n"
            f"- Performance Review\n"
            f"- Scalability Review\n"
            f"- Folder Structure Review"
        )

        return self._generate_validated_json(
            section_label="Architecture review",
            role_instruction=(
                "You are DevWorkspaceX AI, an expert Senior Software Architect. "
                "Analyze the project blueprint and generate a detailed Review Report containing "
                "category scores, strengths, weaknesses, prioritized recommendations, and an overall summary."
            ),
            user_content=user_content,
            schema_cls=ReviewResponse,
            semantic_validator=_validate_review_semantics,
            extra_rules=(
                "- Score each category out of 100 and include an \"overall\" score inside \"scores\".\n"
                "- Include ALL required keys: \"scores\", \"categories\", and \"overall_summary\" (concise non-empty string)."
            ),
            temperature=0.1,
        )

    def generate_project_planner(self, prompt_spec: str, config_context: str) -> ProjectPlannerResponse:
        """
        Generate a validated structured ProjectPlannerResponse using schema-driven retry recovery.
        """
        user_content = f"Project request spec:\n{prompt_spec}\n\nConfiguration constraints:\n{config_context}"
        return self._generate_validated_json(
            section_label="Project planner",
            role_instruction=(
                "You are a senior software architect. Generate a complete structured project plan "
                "including milestones, tasks, tech stack, architecture style, database, auth, deployment, "
                "testing strategy, potential risks, and final deliverables."
            ),
            user_content=user_content,
            schema_cls=ProjectPlannerResponse,
            semantic_validator=_validate_project_planner_semantics,
            extra_rules=(
                "- Each task priority MUST be exactly one of: LOW, MEDIUM, HIGH.\n"
                "- estimated_duration_weeks and estimated_hours MUST be integers."
            ),
        )

# Compatibility aliases for existing project router
GeminiService = AIService
