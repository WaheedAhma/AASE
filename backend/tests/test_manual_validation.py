from tools.manual_validation.stages import STAGES


def test_fourteen_stages_in_product_order() -> None:
    names = [stage["name"] for stage in STAGES]
    assert len(names) == 14
    assert names[0] == "Input"
    assert names[-2] == "Synthesis (DecisionPack)"
    assert names[-1] == "Follow-up"
    assert "Trust Gate" in names
    assert "Tournament" in names
