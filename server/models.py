import json
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.json_schema import SkipJsonSchema

NOTICE = "Synthetic data · Illustrative policy · For demonstration only."
VERSION = "fy25-v1"
POLICY = "demo-v1"
PERIOD = "FY2025"
SCOPE = ("atlas", "cedar", "dune")


class Frozen(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)


class Snapshot(Frozen):
    name: str
    fixed_assets: Decimal
    inventory: Decimal
    receivables: Decimal
    cash: Decimal
    equity: Decimal
    debt: Decimal
    payables: Decimal
    overdraft: Decimal
    cash_flow: Decimal | None
    debt_service: Decimal | None


CASES = {
    key: Snapshot(**data)
    for key, data in json.loads(Path(__file__).with_name("cases.json").read_text()).items()
}


class Case(Frozen):
    case_id: Annotated[str, Field(pattern="^[a-z]{1,20}$")]
    period: Literal["FY2025"]


class CompanyOverrides(Frozen):
    """Only explicitly supplied annual flows may differ from the source."""

    # Missing means snapshot. Explicit null is invalid and must not be advertised to tools.
    cash_flow: (
        Annotated[str, Field(pattern=r"^-?[0-9]{1,9}(\.[0-9]{1,2})?$")] | SkipJsonSchema[None]
    ) = Field(
        default_factory=lambda: None,
        description="Hypothetical annual cash flow, -100000000 to 100000000 MAD. Omit for snapshot.",
    )
    debt_service: (
        Annotated[str, Field(pattern=r"^[0-9]{1,9}(\.[0-9]{1,2})?$")] | SkipJsonSchema[None]
    ) = Field(
        default_factory=lambda: None,
        description="Hypothetical existing annual debt payments, 0 to 100000000 MAD. Omit for snapshot.",
    )

    @field_validator("cash_flow", "debt_service")
    @classmethod
    def validate_flow(cls, value: str | None) -> str:
        if value is None or abs(Decimal(value)) > 100_000_000:
            raise ValueError(
                "Supply a decimal amount within the supported range or omit the field."
            )
        return format(Decimal(value) or Decimal(0), ".2f")


class Loan(Case):
    overrides: CompanyOverrides | None = None

    @field_validator("overrides")
    @classmethod
    def normalize_overrides(cls, value: CompanyOverrides | None) -> CompanyOverrides | None:
        return value if value and value.model_fields_set else None

    principal_mad: Annotated[
        str,
        Field(pattern=r"^[0-9]{1,8}(\.[0-9]{1,2})?$", description="Decimal string, 0–10000000 MAD"),
    ]
    annual_rate_pct: Annotated[
        str,
        Field(pattern=r"^[0-9]{1,2}(\.[0-9]{1,8})?$", description="Decimal string, 0–50 percent"),
    ]
    term_years: Annotated[int, Field(strict=True, ge=1, le=30)]

    @field_validator("principal_mad", "annual_rate_pct")
    @classmethod
    def validate_amount(cls, value, info) -> str:
        limit = 10_000_000 if info.field_name == "principal_mad" else 50
        if Decimal(value) > limit:
            raise ValueError(f"Maximum is {limit}")
        return format(Decimal(value).normalize(), "f")


class Search(Case):
    query: Annotated[str, Field(min_length=1, max_length=240, pattern=r"\S")]
    top_k: Annotated[int, Field(strict=True, ge=1, le=5)] = 3
