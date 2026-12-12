import re
import time

STOPWORDS = {
    "yang", "dan", "di", "ke", "dari", "aku", "kamu", "ini", "itu",
    "nggak", "tidak", "ada", "aja", "sih", "ya", "lah", "kok", "buat",
}


def _tokens(text: str) -> set:
    return {t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOPWORDS and len(t) > 2}


def retrieve(store, query_text: str, limit: int = 6) -> list:
    """Ambil ingatan: relevansi kata/pemicu + intensitas emosi + kebaruan + kepentingan.

    MVP memakai pencocokan kata. Nanti bisa diganti/ditambah embedding
    tanpa mengubah layer di atasnya.
    """
    query = _tokens(query_text)
    now = time.time()
    scored = []
    for memory in store.all_memories():
        haystack = _tokens(memory["event"] + " " + memory["meaning"] + " " + " ".join(memory["triggers"]))
        relevance = len(query & haystack) / max(1, len(query))
        age_days = (now - memory["created_at"]) / 86400
        recency = 1 / (1 + age_days / 30)
        unresolved_bonus = 0.15 if not memory["resolved"] and memory["valence"] < -0.3 else 0
        score = (
            relevance * 0.55
            + memory["intensity"] * 0.2
            + memory["importance"] * 0.15
            + recency * 0.1
            + unresolved_bonus
        )
        if relevance > 0 or memory["importance"] > 0.8:
            scored.append((score, memory))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [memory for _, memory in scored[:limit]]


def format_for_prompt(memories: list) -> str:
    if not memories:
        return "(belum ada ingatan yang relevan)"
    lines = []
    for m in memories:
        rasa = ", ".join(f"{k} {v:.2f}" for k, v in m["felt"].items()) or "-"
        status = "sudah selesai" if m["resolved"] else "belum selesai"
        lines.append(
            f"- [{m['id']}] {m['event']} | rasa: {rasa} | "
            f"{'bahagia' if m['valence'] > 0 else 'sakit'} {abs(m['valence']):.2f} | "
            f"makna: {m['meaning']} | {status}"
        )
    return "\n".join(lines)
