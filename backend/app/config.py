from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    aase_env: str = "development"
    aase_log_level: str = "INFO"
    aase_secret_key: str = "change-me-in-production"

    database_url: str = "sqlite:///./aase.sqlite"
    valkey_url: str = "valkey://localhost:6379/0"

    litellm_base_url: str = "http://localhost:4000"
    litellm_master_key: str = "sk-aase-dev-master"
    dashscope_api_key: str | None = None
    dashscope_base_url: str = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"

    aase_model_micro: str = "aase-micro"
    aase_model_standard: str = "aase-standard"
    aase_model_expert: str = "aase-expert"
    aase_model_judge_b: str = "aase-judge-family-b"

    aase_retention_days: int = 90
    aase_retention_interval_seconds: int = 3600
    aase_sse_max_seconds: float = 120.0
    aase_blob_root: str = "./data/blobstore"

    searxng_url: str = "http://localhost:8080"
    aase_http_timeout_seconds: float = 8.0
    aase_http_max_bytes: int = 2_000_000
    aase_http_max_redirects: int = 3
    aase_fetch_min_interval_seconds: float = 0.4
    aase_live_research: bool = False
    aase_live_llm: bool = False
    aase_live_http: bool = False
    aase_playwright_fallback: bool = False
    aase_max_upload_bytes: int = 20_000_000
    clamav_url: str | None = None
    aase_injection_classifier: str = "stub"
    aase_embedding_backend: str = "stub"
    aase_embedding_dims: int = 32
    aase_search_result_limit: int = 5
    aase_pipeline_sync: bool = False
    aase_evidence_stale_days: int = 365
    aase_ops_token: str = "dev-ops"
    aase_oasis_enabled: bool = False
    aase_run_rate_per_project_hour: int = 120
    aase_otel_service_name: str = "aase-backend"

    # Runtime price table used by the dry-run estimator (USD per 1M tokens).
    # Overridden at runtime if LiteLLM exposes live prices; never hard-code
    # a product SLA from these brochure numbers.
    price_input_usd_per_m: float = 2.50
    price_output_usd_per_m: float = 10.00


settings = Settings()
