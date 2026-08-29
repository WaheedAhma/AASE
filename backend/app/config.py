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

    aase_model_micro: str = "aase-micro"
    aase_model_standard: str = "aase-standard"
    aase_model_expert: str = "aase-expert"
    aase_model_judge_b: str = "aase-judge-family-b"

    aase_retention_days: int = 90
    aase_retention_interval_seconds: int = 3600
    aase_sse_max_seconds: float = 120.0
    aase_blob_root: str = "./data/blobstore"

    # Runtime price table used by the dry-run estimator (USD per 1M tokens).
    # Overridden at runtime if LiteLLM exposes live prices; never hard-code
    # a product SLA from these brochure numbers.
    price_input_usd_per_m: float = 2.50
    price_output_usd_per_m: float = 10.00


settings = Settings()
