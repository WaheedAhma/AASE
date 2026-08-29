from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_deferred_scale_stack_not_introduced() -> None:
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8").lower()
    prod = (ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8").lower()
    pyproject = (ROOT / "backend" / "pyproject.toml").read_text(encoding="utf-8").lower()
    for blob in (compose, prod):
        assert "image: neo4j" not in blob
        assert "image: qdrant" not in blob
        assert "kind:" not in blob
    assert "neo4j" not in pyproject
    assert "qdrant" not in pyproject
    assert "ray" not in pyproject
    assert "kubernetes" not in compose
