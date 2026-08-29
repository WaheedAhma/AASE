-- Enable pgvector on first boot. The image already includes the extension;
-- this script makes it available in the AASE database without manual psql.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
