.PHONY: up down backend frontend test

up:
	docker compose up --build

down:
	docker compose down

backend:
	cd backend && python -m pip install -e ".[dev]" && uvicorn app.main:app --reload --port 8000

frontend:
	cd frontend && npm install && npm run dev

test:
	cd backend && pytest -q
	cd frontend && npm test
