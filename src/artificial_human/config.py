import os
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv(ROOT / ".env")


@dataclass
class Config:
    # LLM (OpenAI-compatible). Kosong = mode mock untuk demo lokal.
    llm_api_key: str = os.getenv("LLM_API_KEY", "")
    llm_base_url: str = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
    perception_model: str = os.getenv("PERCEPTION_MODEL", "gpt-4o-mini")
    expression_model: str = os.getenv("EXPRESSION_MODEL", "gpt-4o-mini")
    consolidation_model: str = os.getenv("CONSOLIDATION_MODEL", "gpt-4o-mini")

    # Telegram
    telegram_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
    allowed_user_ids: tuple = tuple(
        int(x) for x in os.getenv("TELEGRAM_ALLOWED_USER_IDS", "").split(",") if x.strip()
    )

    # Pencarian web: tavily | brave | searxng | none
    search_provider: str = os.getenv("SEARCH_PROVIDER", "none").lower()
    tavily_api_key: str = os.getenv("TAVILY_API_KEY", "")
    brave_api_key: str = os.getenv("BRAVE_API_KEY", "")
    searxng_url: str = os.getenv("SEARXNG_URL", "")

    db_path: Path = ROOT / "data" / "companion.db"
    soul_path: Path = ROOT / "soul.json"
    heartbeat_minutes: int = int(os.getenv("HEARTBEAT_MINUTES", "30"))
    proactive_enabled: bool = os.getenv("PROACTIVE_ENABLED", "false").lower() == "true"
    proactive_max_per_day: int = int(os.getenv("PROACTIVE_MAX_PER_DAY", "3"))
    proactive_cooldown_hours: float = float(os.getenv("PROACTIVE_COOLDOWN_HOURS", "4"))
    quiet_start_hour: int = int(os.getenv("QUIET_START_HOUR", "23"))
    quiet_end_hour: int = int(os.getenv("QUIET_END_HOUR", "7"))
