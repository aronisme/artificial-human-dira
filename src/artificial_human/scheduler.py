import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Asia/Jakarta")


def parse_due(value) -> float:
    """Terima epoch, atau ISO datetime (dengan/ tanpa zona; default Asia/Jakarta)."""
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace("Z", "+00:00")
    parsed = datetime.fromisoformat(text)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=TZ)
    return parsed.timestamp()


def next_due(due_at: float, recurrence: str, now: float = None):
    """Jadwal berikutnya untuk pengulangan; None bila sekali saja."""
    now = now or time.time()
    if recurrence == "once":
        return None
    if recurrence == "daily":
        step = timedelta(days=1)
    elif recurrence == "weekly":
        step = timedelta(weeks=1)
    elif recurrence.startswith("interval:"):
        step = timedelta(minutes=float(recurrence.split(":", 1)[1]))
    else:
        return None
    nxt = datetime.fromtimestamp(due_at, TZ)
    while nxt.timestamp() <= now:
        nxt += step
    return nxt.timestamp()


def evaluate_initiative(state: dict, idle_hours, unresolved: int,
                        proactive_today: int, hours_since_proactive,
                        hour_local: int, config) -> dict:
    """Keputusan inisiatif: menyapa duluan, atau memilih diam.

    Bukan layer 3 saja. Layer 3 menanam niat (open loop, jadwal diri),
    heartbeat yang menilai saatnya: kebutuhan sosial, lama tidak kontak,
    hal belum selesai, emosi yang menggantung — dikurangi risiko
    mengganggu (jam tenang, sudah sering menyapa, baru saja menyapa).
    """
    reasons = []
    score = 0.0
    if idle_hours is not None:
        if idle_hours >= 12:
            score += 0.35
            reasons.append("lama tidak ada kabar")
        elif idle_hours >= 4:
            score += 0.15
            reasons.append("sudah beberapa jam diam")
        elif idle_hours >= 0.5 and unresolved:
            # Di tengah percakapan aktif pun dia bisa melanjutkan
            # sendiri tanpa menunggu user membalas.
            score += 0.2
            reasons.append("percakapan menggantung, ada yang belum selesai")
    if state["social_need"] >= 0.7:
        score += 0.25
        reasons.append("lagi butuh ditemani")
    if unresolved:
        score += min(0.3, unresolved * 0.1)
        reasons.append("ada hal yang belum selesai")
    strongest = max(state["emotions"].values())
    if strongest >= 0.5:
        score += 0.15
        reasons.append("ada emosi yang menggantung")
    if state["emotions"].get("boredom", 0) >= 0.5:
        score += 0.15
        reasons.append("bosan, penasaran ingin cerita/mencari sesuatu")
    if state["emotions"].get("affection", 0) >= 0.6 and (idle_hours or 0) >= 2:
        score += 0.15
        reasons.append("kangen, ingin menyapa")

    quiet = hour_local >= config.quiet_start_hour or hour_local < config.quiet_end_hour
    if quiet:
        score -= 0.5
        reasons.append("jam tenang")
    if proactive_today >= config.proactive_max_per_day:
        score -= 1.0
        reasons.append("sudah mencapai batas menyapa hari ini")
    if hours_since_proactive is not None and hours_since_proactive < config.proactive_cooldown_hours:
        score -= 0.5
        reasons.append("baru saja menyapa duluan")
    if state["energy"] < 0.25:
        score -= 0.2
        reasons.append("lagi lelah, ingin sendiri")

    return {"act": score >= 0.5, "score": round(score, 2), "reasons": reasons}
