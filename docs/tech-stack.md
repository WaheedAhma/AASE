# tech-stack.md — AASE Approved Technology Stack

> Companion to `AASE_Consolidated_Project_Documentation.md` §25. This is the **decided** stack. Do not introduce alternatives without an explicit measured-need justification recorded in `sprints.md`.

## 1. Decided MVP stack

| Layer | Choice | Notes |
|---|---|---|
| Core language | Python 3.12 | Backend/agent runtime |
| Backend framework | FastAPI + Pydantic | All API + schema validation |
| Orchestration | Microsoft Agent Framework (MAF) Graph Workflow API + native `asyncio` | No Ray in early phases |
| LLM gateway | LiteLLM Proxy | Provider-neutral; retries/fallbacks/budgets/telemetry |
| Relational DB | PostgreSQL | Single source of transactional truth |
| Vector store | pgvector (HNSW index) on the same PostgreSQL instance | No separate vector DB in MVP |
| Cache / ephemeral state | Valkey | Leases, cancellation flags, rate limits, stream offsets |
| Object storage | BlobStore interface — local filesystem (dev), S3 / Cloudflare R2 / Azure Blob (prod) | Vendor-neutral interface, swappable backend |
| Frontend | Next.js + TypeScript + Tailwind CSS | Streamlit allowed only for internal rapid prototyping |
| Graph/network UI | React Flow | Live agent-role visualization |
| Charts | Recharts | Scores, branches, disagreement, cost |
| Streaming | Server-Sent Events (primary), WebSocket (only for bidirectional control) | |
| Web research | httpx + trafilatura + Playwright (JS pages only) + SearXNG (self-hosted) + Docling (document parsing) | |
| Embeddings | BGE-M3 via FlagEmbedding | |
| Reranking | BGE-reranker-v2-m3 | |
| Observability | OpenTelemetry + Grafana/Prometheus-compatible backend | Traces, metrics, structured logs |
| Testing | pytest, pytest-asyncio, Playwright E2E, k6/Locust (load) | |
| Deployment (MVP) | Docker Compose (dev) → small managed container platform (MVP prod) | |

## 2. Explicitly deferred (do NOT add until a measured trigger is hit — see master doc §31)

| Component | Deferred until |
|---|---|
| Ray | Measured sustained concurrency ~100+ active independent agents and asyncio/MAF becomes operationally awkward |
| Neo4j / GraphRAG | Golden scenarios prove graph retrieval adds measurable value over pgvector/relational retrieval |
| Qdrant / Pinecone / Weaviate / Chroma | pgvector query/scale profile becomes a measured bottleneck |
| Kubernetes | Single-server ops are stable but scale/HA now requires orchestration |
| OASIS (social/public behavior simulation) | A problem genuinely needs platform-like social-interaction simulation; kept as an isolated Python 3.10–3.11 service, never a core runtime dependency |
| Calibrated probability UI (real % success wording) | Only after enough domain-specific backtest + real outcome data validates a calibration mapping — see ICS rules in `context.md` |
| Action connectors (real-world execution) | Only after a security/review model supports human-confirmed execution |

## 3. Explicitly rejected / reference-only

| Component | Status |
|---|---|
| MiroFish | Reference/study only — never a runtime dependency (AGPL-3.0 license conflict) |
| LangGraph / CrewAI / AutoGen | Considered in the earlier product-launch concept note; superseded by MAF for consistency |
| Redis | Superseded by Valkey |
| MinIO | Superseded by the BlobStore interface (local fs / S3 / R2 / Azure) |
| Custom-trained foundation model | Out of scope for MVP and beyond current roadmap |

## 4. Licensing constraints
- OASIS is Apache-2.0 — safe to use as an isolated adapter when eventually enabled.
- MiroFish is AGPL-3.0 — must never be forked into or linked with the core product runtime.

## 5. Environment notes
- OASIS (when enabled) requires Python `>=3.10,<3.12` and must run in a separate container/service from the core Python 3.12 project, communicating through a narrow internal API.
- All provider API keys and secrets live only in service environment configuration — never hard-coded, never logged, scanned out of any tool/model output before persistence.

## 6. Package/library reference (fill in exact pinned versions during Phase 1 setup)
- `fastapi`, `pydantic`, `uvicorn`
- `microsoft-agent-framework` (MAF) — graph workflow API
- `litellm`
- `psycopg` / `asyncpg`, `pgvector`
- `valkey` client
- `httpx`, `trafilatura`, `playwright`, `docling`
- `FlagEmbedding` (BGE-M3), BGE-reranker-v2-m3
- `opentelemetry-*`
- `pytest`, `pytest-asyncio`, `playwright` (test), `k6` or `locust`
- Frontend: `next`, `typescript`, `tailwindcss`, `reactflow`, `recharts`
