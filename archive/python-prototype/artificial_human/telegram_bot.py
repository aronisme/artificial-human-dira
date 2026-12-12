import json
import time
import urllib.request


class TelegramBot:
    """Long polling Telegram Bot API (tanpa library luar)."""

    def __init__(self, config, companion):
        self.config = config
        self.companion = companion
        self.base = f"https://api.telegram.org/bot{config.telegram_token}"
        self.offset = None

    def _call(self, method: str, payload: dict = None) -> dict:
        request = urllib.request.Request(
            f"{self.base}/{method}",
            data=json.dumps(payload or {}).encode(),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=70) as response:
            return json.loads(response.read())

    def send(self, chat_id: int, text: str) -> None:
        self._call("sendMessage", {"chat_id": chat_id, "text": text})

    def run(self) -> None:
        if not self.config.telegram_token:
            raise SystemExit("TELEGRAM_BOT_TOKEN belum diisi di .env")
        if not self.config.allowed_user_ids:
            raise SystemExit("TELEGRAM_ALLOWED_USER_IDS belum diisi — bot harus hanya untuk pemiliknya.")
        print("Companion hidup di Telegram. Ctrl+C untuk berhenti.")
        last_heartbeat = 0.0
        last_tick = 0.0
        owner_chat_id = None
        while True:
            try:
                data = self._call(
                    "getUpdates",
                    {"timeout": 50, **({"offset": self.offset} if self.offset else {})},
                )
            except Exception as exc:
                print("getUpdates gagal:", exc)
                time.sleep(5)
                continue
            for update in data.get("result", []):
                self.offset = update["update_id"] + 1
                message = update.get("message") or {}
                sender = (message.get("from") or {}).get("id")
                chat_id = (message.get("chat") or {}).get("id")
                text = message.get("text")
                if sender not in self.config.allowed_user_ids or not chat_id:
                    continue  # bukan pemilik: diam saja
                owner_chat_id = chat_id
                if not text:
                    self.send(chat_id, "aku baru bisa baca teks dulu ya. suara dan foto menyusul.")
                    continue
                self._call("sendChatAction", {"chat_id": chat_id, "action": "typing"})
                for bubble in self.companion.handle_message(text):
                    self.send(chat_id, bubble)
                    time.sleep(min(2.0, 0.4 + len(bubble) / 80))
            if time.time() - last_tick > 60:
                last_tick = time.time()
                # Jadwal jatuh tempo (reminder user & jadwal dirinya)
                # dan sapaan inisiatif, dikirim ke chat pemilik.
                if owner_chat_id:
                    for bubble in self.companion.tick_due_schedules():
                        self.send(owner_chat_id, bubble)
                    for bubble in self.companion.tick_initiative():
                        self.send(owner_chat_id, bubble)
            if time.time() - last_heartbeat > self.config.heartbeat_minutes * 60:
                last_heartbeat = time.time()
                print(self.companion.heartbeat())
