import json
import urllib.request


class LLM:
    """Klien OpenAI-compatible sederhana. Tanpa API key = mode mock untuk demo."""

    def __init__(self, config):
        self.config = config
        self.mock = not config.llm_api_key

    def chat(self, model: str, system: str, user: str, json_mode: bool = False) -> str:
        if self.mock:
            return self._mock(system, user, json_mode)
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "temperature": 0.7,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        request = urllib.request.Request(
            self.config.llm_base_url.rstrip("/") + "/chat/completions",
            data=json.dumps(payload).encode(),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.config.llm_api_key}",
            },
        )
        with urllib.request.urlopen(request, timeout=120) as response:
            data = json.loads(response.read())
        return data["choices"][0]["message"]["content"]

    def chat_json(self, model: str, system: str, user: str) -> dict:
        text = self.chat(model, system, user, json_mode=True)
        text = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        return json.loads(text)

    # -- mock: cukup untuk menguji pipa 3 layer tanpa API key ----------
    def _mock(self, system: str, user: str, json_mode: bool) -> str:
        lowered = user.lower()
        if "kamu layer 1" in system.lower():
            needs_search = any(
                word in lowered
                for word in ["berita", "cuaca", "harga", "hari ini", "terbaru", "cari", "siapa presiden"]
            )
            wants_reminder = any(
                word in lowered for word in ["ingatkan", "reminder", "jadwalkan"]
            )
            hurt = any(word in lowered for word in ["terserah", "diam", "bodo", "pergi sana"])
            happy = any(word in lowered for word in ["senang", "berhasil", "makasih", "sayang"])
            return json.dumps({
                "understood": "(mock) pesan diterima dan ditafsirkan",
                "user_emotion": {},
                "appraisal": {"pleasant": 0.7 if happy else 0.2, "hurt": 0.6 if hurt else 0.0,
                              "threat": 0.0, "novelty": 0.3, "value_conflict": 0.0, "controllable": 0.5},
                "my_emotion_shift": {"sadness": 0.2, "anger": 0.15} if hurt else {"joy": 0.2, "affection": 0.1} if happy else {"joy": 0.05},
                "triggered_memories": [],
                "initiative": {"type": "follow_up_question", "strength": 0.5,
                               "reason": "(mock) penasaran", "content": "tanya lanjutannya"},
                "tool_requests": (
                    [{"name": "schedule_create", "args": {
                        "kind": "reminder_user", "title": user[:80],
                        "payload": "", "due_at": "2099-01-01T08:00:00+07:00",
                        "recurrence": "once"}}]
                    if wants_reminder and "hasil tool" not in lowered
                    else [{"name": "web_search", "args": {"query": user[:120]}}]
                    if needs_search and "hasil tool" not in lowered else []
                ),
                "intent": "menanggapi dengan jujur sesuai rasaku",
                "stance": "hangat" if not hurt else "menjaga jarak sedikit",
                "reply_timing": "now",
            })
        if "kamu layer 3" in system.lower():
            return json.dumps({
                "memory": None,
                "relationship_shift": {"closeness": 0.01},
                "open_loops": [],
                "diary": "(mock) hari ini ngobrol lagi.",
            })
        return "(mock) aku dengar kamu. ceritain lagi dong."
