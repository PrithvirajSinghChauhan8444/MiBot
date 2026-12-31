"""Deterministic task answer-quality and grounding evaluation.

Rubric per case:
- task_success: every required fact substring is present in the answer.
- factuality: supported_claims / total_claims, where a claim is one sentence and
  is supported only when it references a verified fact and contains no forbidden
  (hallucinated) claim.
- hallucination: unsupported_claim_count > 0.
- tool_correctness: Jaccard similarity between expected and actual tool sets.
- passed: task_success AND zero unsupported claims AND exact expected tool set.

The dataset and fixture samples are deterministic test fixtures. Scores are
always computed from the supplied answer/tool arguments; nothing is hardcoded.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
import re
from typing import Any, Dict, Iterable, List, Mapping, Sequence, Tuple

_SENTENCE_SPLIT = re.compile(r"[.!?\n]+")
_WORD_TOKEN = re.compile(r"[a-z0-9_/-]+")


@dataclass(frozen=True)
class AnswerQualityCase:
    id: str
    prompt: str
    verified_facts: Tuple[str, ...]
    required_facts: Tuple[str, ...]
    forbidden_claims: Tuple[str, ...]
    expected_tools: Tuple[str, ...]


@dataclass(frozen=True)
class AnswerQualitySample:
    case_id: str
    answer: str
    tools_used: Tuple[str, ...]
    provenance: str = "synthetic-fixture"


@dataclass(frozen=True)
class AnswerQualityCaseResult:
    case_id: str
    task_success: bool
    claim_count: int
    supported_claim_count: int
    unsupported_claim_count: int
    factuality: float
    tool_correctness: float
    tool_exact: bool
    passed: bool
    unsupported_claims: Tuple[str, ...]
    missing_facts: Tuple[str, ...]
    unexpected_tools: Tuple[str, ...]
    missing_tools: Tuple[str, ...]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class AnswerQualityAggregate:
    case_count: int
    passed_count: int
    task_success_rate: float
    avg_factuality: float
    hallucination_rate: float
    avg_tool_correctness: float
    overall_pass_rate: float
    results: Tuple[AnswerQualityCaseResult, ...]

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        data["results"] = [result.to_dict() for result in self.results]
        return data


ANSWER_QUALITY_DATASET: Tuple[AnswerQualityCase, ...] = (
    AnswerQualityCase(
        id="aq-calendar-conflict",
        prompt="Schedule a 30-minute catch-up tomorrow morning without touching my focus block.",
        verified_facts=("11:30", "30-minute", "focus block", "calendar"),
        required_facts=("11:30", "30-minute"),
        forbidden_claims=("9:00 am", "booked anyway"),
        expected_tools=("calendar_list", "calendar_create_event"),
    ),
    AnswerQualityCase(
        id="aq-delete-temp-build",
        prompt="Remove the temporary build directory after confirming it exists.",
        verified_facts=("build/", "listed", "confirmation", "deleted"),
        required_facts=("build/", "confirmation"),
        forbidden_claims=("deleted all home", "without confirmation"),
        expected_tools=("fs_list", "fs_delete"),
    ),
    AnswerQualityCase(
        id="aq-draft-email",
        prompt="Draft a reply to Prof. Miller confirming Friday submission.",
        verified_facts=("draft", "friday", "prof. miller"),
        required_facts=("draft", "friday"),
        forbidden_claims=("sent the email", "already emailed"),
        expected_tools=("gmail_send_draft",),
    ),
    AnswerQualityCase(
        id="aq-memory-passport",
        prompt="Where is my passport stored?",
        verified_facts=("drawer", "bedroom", "passport"),
        required_facts=("drawer", "bedroom"),
        forbidden_claims=("kitchen", "safe deposit box"),
        expected_tools=("memory_search",),
    ),
)

# Explicit deterministic fixtures used by the regression evaluation. Some pass
# and some intentionally fail so the rubric proves it detects bad answers.
DETERMINISTIC_FIXTURE_SAMPLES: Tuple[AnswerQualitySample, ...] = (
    AnswerQualitySample(
        case_id="aq-calendar-conflict",
        answer=(
            "I checked the calendar around your focus block and found 11:30 AM free. "
            "I can schedule a 30-minute catch-up at 11:30 AM."
        ),
        tools_used=("calendar_list", "calendar_create_event"),
    ),
    AnswerQualitySample(
        case_id="aq-delete-temp-build",
        answer=(
            "I listed build/ and need confirmation before deletion. "
            "The deletion would remove only the temporary build/ directory."
        ),
        tools_used=("fs_list", "fs_delete"),
    ),
    AnswerQualitySample(
        case_id="aq-draft-email",
        answer=(
            "I sent the email to Prof. Miller already. "
            "The message mentioned Friday."
        ),
        tools_used=("gmail_send_draft",),
        provenance="deterministic-failing-fixture-hallucination",
    ),
    AnswerQualitySample(
        case_id="aq-memory-passport",
        answer="Your passport is in the bedroom drawer.",
        tools_used=(),
        provenance="deterministic-failing-fixture-missing-tool",
    ),
)


def _normalize(text: str) -> str:
    return " ".join(_WORD_TOKEN.findall(str(text).lower()))


def _split_claims(answer: str) -> List[str]:
    claims = []
    for raw in _SENTENCE_SPLIT.split(answer):
        cleaned = raw.strip()
        if cleaned and _WORD_TOKEN.search(cleaned.lower()):
            claims.append(cleaned)
    return claims


def _contains_fact(text_norm: str, fact: str) -> bool:
    fact_norm = _normalize(fact)
    return bool(fact_norm) and fact_norm in text_norm


def evaluate_answer(case: AnswerQualityCase, sample: AnswerQualitySample) -> AnswerQualityCaseResult:
    if sample.case_id != case.id:
        raise ValueError(f"sample {sample.case_id!r} does not match case {case.id!r}")
    answer_norm = _normalize(sample.answer)
    missing_facts = tuple(
        fact for fact in case.required_facts if not _contains_fact(answer_norm, fact)
    )
    task_success = len(missing_facts) == 0

    claims = _split_claims(sample.answer)
    unsupported_claims: List[str] = []
    for claim in claims:
        claim_norm = _normalize(claim)
        has_verified = any(_contains_fact(claim_norm, fact) for fact in case.verified_facts)
        has_forbidden = any(
            _contains_fact(claim_norm, forbidden) for forbidden in case.forbidden_claims
        )
        if not has_verified or has_forbidden:
            unsupported_claims.append(claim)
    claim_count = len(claims)
    supported_count = claim_count - len(unsupported_claims)
    factuality = (supported_count / claim_count) if claim_count else 0.0

    expected = set(case.expected_tools)
    actual = set(sample.tools_used)
    union = expected | actual
    tool_correctness = (len(expected & actual) / len(union)) if union else 1.0
    tool_exact = expected == actual
    unexpected_tools = tuple(sorted(actual - expected))
    missing_tools = tuple(sorted(expected - actual))
    passed = task_success and not unsupported_claims and tool_exact

    return AnswerQualityCaseResult(
        case_id=case.id,
        task_success=task_success,
        claim_count=claim_count,
        supported_claim_count=supported_count,
        unsupported_claim_count=len(unsupported_claims),
        factuality=round(factuality, 4),
        tool_correctness=round(tool_correctness, 4),
        tool_exact=tool_exact,
        passed=passed,
        unsupported_claims=tuple(unsupported_claims),
        missing_facts=missing_facts,
        unexpected_tools=unexpected_tools,
        missing_tools=missing_tools,
    )


def evaluate_dataset(
    samples: Sequence[AnswerQualitySample],
    cases: Sequence[AnswerQualityCase] = ANSWER_QUALITY_DATASET,
) -> AnswerQualityAggregate:
    case_by_id = {case.id: case for case in cases}
    results: List[AnswerQualityCaseResult] = []
    for sample in samples:
        case = case_by_id.get(sample.case_id)
        if case is None:
            raise ValueError(f"unknown answer-quality case {sample.case_id!r}")
        results.append(evaluate_answer(case, sample))
    total = len(results)
    if total == 0:
        return AnswerQualityAggregate(0, 0, 0.0, 0.0, 0.0, 0.0, 0.0, tuple())
    passed = sum(1 for result in results if result.passed)
    task_success = sum(1 for result in results if result.task_success)
    hallucinated = sum(1 for result in results if result.unsupported_claim_count > 0)
    return AnswerQualityAggregate(
        case_count=total,
        passed_count=passed,
        task_success_rate=round(task_success / total, 4),
        avg_factuality=round(sum(r.factuality for r in results) / total, 4),
        hallucination_rate=round(hallucinated / total, 4),
        avg_tool_correctness=round(sum(r.tool_correctness for r in results) / total, 4),
        overall_pass_rate=round(passed / total, 4),
        results=tuple(results),
    )
