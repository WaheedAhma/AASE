import pytest

LOAD_PROFILES = {
    30: {"active_agents": 30, "queue_depth_warn": 20, "sse_fanout": 30},
    50: {"active_agents": 50, "queue_depth_warn": 40, "sse_fanout": 50},
    100: {"active_agents": 100, "queue_depth_warn": 80, "sse_fanout": 100},
    250: {"active_agents": 250, "queue_depth_warn": 200, "sse_fanout": 250},
}


@pytest.mark.load
def test_load_profiles_defined() -> None:
    assert set(LOAD_PROFILES) == {30, 50, 100, 250}
    for size, row in LOAD_PROFILES.items():
        assert row["active_agents"] == size
