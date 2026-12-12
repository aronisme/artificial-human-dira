import argparse
import json

from .config import Config
from .db import Store
from .layers import Companion
from .llm import LLM
from .telegram_bot import TelegramBot


def build() -> Companion:
    config = Config()
    soul = json.loads(config.soul_path.read_text(encoding="utf-8"))
    return Companion(config, Store(config.db_path), LLM(config), soul)


def main() -> None:
    parser = argparse.ArgumentParser(description="Artificial Human companion")
    parser.add_argument("--demo", metavar="PESAN", help="Uji pipa 3 layer dari terminal")
    parser.add_argument("--telegram", action="store_true", help="Jalankan bot Telegram")
    parser.add_argument("--heartbeat", action="store_true", help="Jalankan satu heartbeat")
    args = parser.parse_args()

    companion = build()
    if args.demo:
        for bubble in companion.handle_message(args.demo):
            print(bubble)
        state = companion.store.load_state()
        print("\n[state emosi]", json.dumps(state["emotions"], ensure_ascii=False))
        print("[hubungan]", json.dumps(state["relationship"], ensure_ascii=False))
    elif args.heartbeat:
        print(companion.heartbeat())
    elif args.telegram:
        TelegramBot(companion.config, companion).run()
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
