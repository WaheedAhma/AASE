# Critical-path coverage (Phase 7)

CI runs the full pytest suite on every PR. Approximate focus for the hardening cut:

| Path | Evidence |
|---|---|
| Trust gate | `tests/test_trust_gate.py`, `tests/test_security_hardening.py` |
| Run state machine | `tests/test_state_machine.py`, kill-switch rehearsal |
| ICS scoring | `tests/test_simulation_scoring.py` |
| DecisionPack synthesis | `tests/test_simulation_scoring.py`, `tests/test_golden.py`, `tests/test_product_ux_api.py` |
| Retention/deletion | `tests/test_api.py::test_delete_cascade_leaves_no_orphans`, `tests/test_retention_hardening.py` |
| Observability | `tests/test_observability.py` |

Local coverage snapshot:

```bash
cd backend
pytest -q --cov=app.services.trust_gate --cov=app.services.state_machine --cov=app.services.simulation.scoring --cov=app.services.pipeline --cov-report=term-missing
```

Load (k6/Locust) is **not** on every PR; see `.github/workflows/reliability.yml`.
