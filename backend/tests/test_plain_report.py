from app.services.decision.plain_report import strip_stub_unknowns


def test_strip_stub_unknowns_without_evidence() -> None:
    rows = strip_stub_unknowns(
        [
            "Germany AI support TAM is documented at 12B EUR.",
            "Public list price benchmarks sit near 19 EUR per seat.",
        ],
        has_trusted_evidence=False,
    )
    assert rows
    assert all("Germany AI" not in row for row in rows)
    assert all("19 EUR" not in row for row in rows)
