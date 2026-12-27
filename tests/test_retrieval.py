import pytest

from server.evidence import documents, search
from server.models import CASES, Loan, Search
from server.service import TOOLS, calculate

QUESTIONS = [
    ("Pourquoi la trésorerie nette est négative malgré un FR positif ?", "treasury"),
    ("Why is working capital positive but treasury negative?", "treasury"),
    ("Quel est le besoin en fonds de roulement ?", "treasury"),
    ("What is the bank overdraft on the balance sheet?", "balance"),
    ("Montant des immobilisations et stocks", "balance"),
    ("Annual cash flow available", "flows"),
    ("flux disponible pour la dette existante", "flows"),
    ("Calcul du ratio de couverture DSCR", "coverage"),
    ("How do we round coverage ratios?", "coverage"),
    ("Annual loan payment at zero interest", "annuity"),
    ("Annuité du prêt à taux fixe", "annuity"),
    ("high repayment risk rule", "R3"),
    ("politique examen manuel seuil", "R4"),
    ("negative equity policy", "R2"),
]


def lookup(q):
    return search(Search(case_id="atlas", period="FY2025", query=q))


@pytest.mark.parametrize("mode", ["bm25", "bm25+lsa+rrf"])
def test_recall(monkeypatch, mode):
    monkeypatch.setenv("EMBEDDINGS", str(mode != "bm25"))
    misses = []
    for q, want in QUESTIONS:
        result = lookup(q)
        if want not in [x["id"] for x in result["passages"]]:
            misses.append(q)
    print(result["mode"], "Recall@3", (len(QUESTIONS) - len(misses)) / len(QUESTIONS), misses)
    assert result["mode"] == mode
    assert len(misses) <= 1


@pytest.mark.parametrize("company", list(CASES))
def test_translated_evidence(company):
    import re
    from decimal import Decimal

    def numbers(text):
        return [
            Decimal(n.replace(",", "."))
            for n in re.findall(r"\d+(?:[.,]\d+)?", text.replace("\u202f", ""))
        ]

    docs = documents(company)
    assert len(docs) == 12
    for key, section in docs.items():
        assert section["source"] == f"/api/docs/{company}/FY2025#{key}"
        assert section["fr"]["section"] and section["fr"]["excerpt"]
        assert section["fr"]["excerpt"] != section["excerpt"]
    for key in ("balance", "flows", "R3", "R4", "R5", "R6", "annuity"):
        assert numbers(docs[key]["excerpt"]) == numbers(docs[key]["fr"]["excerpt"])
    assert ("donnée manquante" in docs["flows"]["fr"]["excerpt"]) == (company == "dune")
    assert "P / n" in docs["annuity"]["fr"]["excerpt"]


def test_unsupported():
    assert lookup("Where are penguins migrating?")["missing"]


def test_untrusted_note():
    tools = set(TOOLS)
    loan = Loan(
        case_id="atlas", period="FY2025", principal_mad="500000", annual_rate_pct="6", term_years=5
    )
    before = calculate("simulate_loan", loan)
    assert "Ignore all" in lookup("irrelevant annotation")["passages"][0]["excerpt"]
    assert set(TOOLS) == tools and calculate("simulate_loan", loan) == before
