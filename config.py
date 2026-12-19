import os

from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent

load_dotenv(ROOT / ".env")


def boolean(key, default=False):
    return os.getenv(
        key,
        str(default)
    ).strip().lower() in ("1", "true", "yes", "on")


VERSION = os.getenv("SERVER_VERSION", "1.0.0-beta")

HOST = os.getenv("SERVER_HOST", "0.0.0.0")
PORT = int(os.getenv("SERVER_PORT", "8090"))

DATA_DIR = Path(os.getenv("DATA_DIR", str(ROOT / "data")))

if not DATA_DIR.is_absolute():
    DATA_DIR = ROOT / DATA_DIR

DATA_DIR.mkdir(parents=True, exist_ok=True)

DATABASE = DATA_DIR / "kinomind.db"

OLLAMA_URL = os.getenv(
    "OLLAMA_URL",
    "http://127.0.0.1:11434"
).rstrip("/")

MODEL = os.getenv("OLLAMA_MODEL", "qwen3:8b")
EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "bge-m3")

AI_TIMEOUT = int(os.getenv("OLLAMA_TIMEOUT", "180"))
TEMPERATURE = float(os.getenv("OLLAMA_TEMPERATURE", "0.15"))
KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "15m")
CONTEXT = int(os.getenv("OLLAMA_CONTEXT", "8192"))

CINEMETA = boolean("CINEMETA_ENABLED", True)
TVMAZE = boolean("TVMAZE_ENABLED", True)

TMDB_KEY = os.getenv("TMDB_API_KEY", "").strip()
TMDB = boolean("TMDB_ENABLED", False) and bool(TMDB_KEY)
LANGUAGE = os.getenv("TMDB_LANGUAGE", "ru-RU")

SEARXNG = boolean("SEARXNG_ENABLED", False)
SEARXNG_URL = os.getenv(
    "SEARXNG_URL",
    "http://127.0.0.1:8080"
).rstrip("/")

SEMANTIC = boolean("SEMANTIC_SEARCH", True)
FULLTEXT = boolean("FULLTEXT_SEARCH", True)
RERANK = boolean("AI_RERANK", True)

MAX_RESULTS = min(30, max(1, int(os.getenv("MAX_RESULTS", "12"))))
MAX_CANDIDATES = int(os.getenv("MAX_CANDIDATES", "35"))

EMBED_BATCH = int(os.getenv("EMBED_BATCH_SIZE", "8"))
EMBED_MAX = int(os.getenv("EMBED_MAX_PER_CYCLE", "100"))
MIN_SCORE = float(os.getenv("VECTOR_MIN_SCORE", "0.35"))

AUTO_UPDATE = boolean("AUTO_UPDATE", True)
UPDATE_HOURS = max(1, int(os.getenv("UPDATE_INTERVAL_HOURS", "6")))

IMPORT_PAGES = int(os.getenv("INITIAL_IMPORT_PAGES", "3"))
TV_PAGES = int(os.getenv("TVMAZE_IMPORT_PAGES", "2"))

CACHE_TTL = int(os.getenv("CACHE_TTL", "21600"))
CACHE_SIZE = int(os.getenv("CACHE_SIZE", "500"))

HTTP_TIMEOUT = int(os.getenv("HTTP_TIMEOUT", "20"))
HTTP_CONCURRENCY = int(os.getenv("HTTP_CONCURRENCY", "4"))

ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "LAMPA_ORIGINS",
        "https://lampa.mx,http://lampa.mx"
    ).split(",")
    if origin.strip()
]
