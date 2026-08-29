# AASE backend

Python 3.12 service for the Adaptive Agent Society Engine.

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
```

Health: `GET /health`
