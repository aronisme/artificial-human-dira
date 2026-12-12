import json
import urllib.parse
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

# Tool hanya boleh dipanggil layer 1 (persepsi).
# "read" = boleh sendiri. "write_own" = menulis ke hidupnya sendiri
# (jadwal/ingatan), boleh sendiri. "external" = wajib izin pemilik.
TOOL_REGISTRY = {
    "web_search": {"permission": "read", "description": "Mencari informasi luar/terbaru di web"},
    "current_time": {"permission": "read", "description": "Waktu sekarang"},
    "search_memory": {"permission": "read", "description": "Mencari ingatan lama"},
    "schedule_create": {
        "permission": "write_own",
        "description": "Membuat jadwal: reminder untuk user (kind=reminder_user) "
                       "atau untuk dirinya sendiri (follow_up/check_in/diary/reflection). "
                       "args: kind, title, payload, due_at (ISO, Asia/Jakarta), "
                       "recurrence (once|daily|weekly|interval:<menit>)",
    },
    "schedule_list": {"permission": "read", "description": "Melihat jadwal aktif"},
    "schedule_cancel": {"permission": "write_own", "description": "Membatalkan jadwal (args: id)"},
}


def _get_json(url: str, headers: dict = None) -> dict:
    request = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read())


def _post_json(url: str, payload: dict, headers: dict = None) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", **(headers or {})},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read())


def web_search(config, query: str, max_results: int = 5) -> dict:
    """Pencarian web lewat provider yang bisa diganti.

    Hasilnya dinormalkan jadi daftar {title, url, snippet} supaya
    layer 1 menafsirkan sumbernya, bukan menempel data mentah.
    Query harus bersih dari data pribadi/ingatan — layer 1 hanya
    boleh mengirim kata kunci topiknya.
    """
    query = query.strip()[:200]
    provider = config.search_provider
    if provider == "tavily" and config.tavily_api_key:
        data = _post_json(
            "https://api.tavily.com/search",
            {"query": query, "max_results": max_results, "search_depth": "basic"},
            {"Authorization": f"Bearer {config.tavily_api_key}"},
        )
        results = [
            {"title": r.get("title", ""), "url": r.get("url", ""), "snippet": r.get("content", "")[:500]}
            for r in data.get("results", [])
        ]
    elif provider == "brave" and config.brave_api_key:
        url = "https://api.search.brave.com/res/v1/web/search?" + urllib.parse.urlencode(
            {"q": query, "count": max_results}
        )
        data = _get_json(url, {"X-Subscription-Token": config.brave_api_key, "Accept": "application/json"})
        results = [
            {"title": r.get("title", ""), "url": r.get("url", ""), "snippet": r.get("description", "")[:500]}
            for r in data.get("web", {}).get("results", [])
        ]
    elif provider == "searxng" and config.searxng_url:
        url = config.searxng_url.rstrip("/") + "/search?" + urllib.parse.urlencode(
            {"q": query, "format": "json"}
        )
        data = _get_json(url)
        results = [
            {"title": r.get("title", ""), "url": r.get("url", ""), "snippet": r.get("content", "")[:500]}
            for r in data.get("results", [])[:max_results]
        ]
    else:
        return {"ok": False, "error": "Pencarian web belum dikonfigurasi (SEARCH_PROVIDER + API key).", "results": []}
    return {"ok": True, "query": query, "results": results}


def run_tool(config, store, name: str, args: dict) -> dict:
    spec = TOOL_REGISTRY.get(name)
    if spec is None:
        return {"ok": False, "error": f"Tool tidak dikenal: {name}"}
    if spec["permission"] not in ("read", "write_own"):
        return {"ok": False, "error": f"Tool {name} butuh izin pemilik."}
    try:
        if name == "web_search":
            result = web_search(config, args.get("query", ""))
        elif name == "current_time":
            result = {"ok": True, "now": datetime.now(ZoneInfo("Asia/Jakarta")).isoformat()}
        elif name == "search_memory":
            from .memory import format_for_prompt, retrieve

            result = {"ok": True, "memories": format_for_prompt(retrieve(store, args.get("query", "")))}
        elif name == "schedule_create":
            from .scheduler import parse_due

            kind = args.get("kind", "reminder_user")
            created_by = "user" if kind == "reminder_user" else "self"
            schedule_id = store.create_schedule(
                created_by=created_by,
                kind=kind,
                title=str(args.get("title", ""))[:200],
                payload=str(args.get("payload", ""))[:1000],
                due_at=parse_due(args["due_at"]),
                recurrence=str(args.get("recurrence", "once")),
            )
            result = {"ok": True, "schedule_id": schedule_id, "kind": kind}
        elif name == "schedule_list":
            result = {"ok": True, "schedules": store.list_schedules()}
        elif name == "schedule_cancel":
            result = {"ok": store.cancel_schedule(int(args["id"]))}
        else:  # pragma: no cover
            result = {"ok": False, "error": "belum diimplementasikan"}
    except Exception as exc:  # kegagalan tool tidak boleh menjatuhkan percakapan
        result = {"ok": False, "error": str(exc)}
    store.log_tool(name, args, bool(result.get("ok")))
    return result
