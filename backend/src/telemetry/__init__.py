"""Neutral telemetry contracts and helpers shared by Go and Python layers.

Go files in this package define the control-plane schema and recorder; Python files
provide provider instrumentation and bridge emitters. Neither side imports higher layers.
"""

from .telemetry_models import (
    SCHEMA_VERSION,
    SpanRecord,
    TokenUsage,
    ModelCallRecord,
    USAGE_SOURCE_PROVIDER,
    USAGE_SOURCE_UNAVAILABLE,
)
from .telemetry_recorder import (
    TelemetryRecorder,
    NullRecorder,
    CollectingRecorder,
    AggregatingRecorder,
)

__all__ = [
    "SCHEMA_VERSION",
    "SpanRecord",
    "TokenUsage",
    "ModelCallRecord",
    "USAGE_SOURCE_PROVIDER",
    "USAGE_SOURCE_UNAVAILABLE",
    "TelemetryRecorder",
    "NullRecorder",
    "CollectingRecorder",
    "AggregatingRecorder",
]
