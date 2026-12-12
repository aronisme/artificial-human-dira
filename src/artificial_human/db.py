import json
import sqlite3
import time
from pathlib import Path

EMOTIONS = [
    "joy", "sadness", "anger", "fear", "anxiety", "shame",
    "affection", "jealousy", "boredom", "relief", "disappointment", "pride",
]

DEFAULT_STATE = {
    "emotions": {e: 0.0 for e in EMOTIONS},
    "mood": 0.0,
    "energy": 0.7,
    "social_need": 0.5,
    "relationship": {
        "status": "kenalan", "stage_index": 0,
        "trust": 0.5, "closeness": 0.3, "safety": 0.5,
        "affection_bond": 0.2, "commitment": 0.1, "respect": 0.5,
        "unresolved_hurt": 0.0,
        "consent_user": False, "consent_self": False,
        "milestones": [],
    },
    # Hasil belajar layer 3 soal inisiatif di percakapan aktif:
    # jenis inisiatif -> -1 (sering bikin risih) .. 1 (sering disambut).
    "initiative_preferences": {},
    "recent_initiatives": [],
    "updated_at": None,
}


class Store:
    """SQLite: state emosi, ingatan, episode, diary, log tool."""

    def __init__(self, db_path: Path):
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at REAL NOT NULL,
                kind TEXT NOT NULL,
                event TEXT NOT NULL,
                felt TEXT NOT NULL DEFAULT '{}',
                valence REAL NOT NULL DEFAULT 0,
                intensity REAL NOT NULL DEFAULT 0.3,
                triggers TEXT NOT NULL DEFAULT '[]',
                meaning TEXT NOT NULL DEFAULT '',
                resolved INTEGER NOT NULL DEFAULT 0,
                importance REAL NOT NULL DEFAULT 0.3
            );
            CREATE TABLE IF NOT EXISTS episodes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at REAL NOT NULL,
                user_text TEXT NOT NULL,
                perception TEXT NOT NULL,
                reply TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS diary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at REAL NOT NULL,
                entry TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tool_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at REAL NOT NULL,
                tool TEXT NOT NULL,
                args TEXT NOT NULL,
                ok INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS schedules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at REAL NOT NULL,
                created_by TEXT NOT NULL,          -- user | self
                kind TEXT NOT NULL,                -- reminder_user | follow_up | check_in | diary | reflection | curiosity
                title TEXT NOT NULL,
                payload TEXT NOT NULL DEFAULT '',
                due_at REAL NOT NULL,
                recurrence TEXT NOT NULL DEFAULT 'once',  -- once | daily | weekly | interval:<menit>
                status TEXT NOT NULL DEFAULT 'active',    -- active | done | cancelled
                last_run_at REAL
            );
            CREATE TABLE IF NOT EXISTS proactive_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at REAL NOT NULL,
                reason TEXT NOT NULL
            );
            """
        )
        self.conn.commit()

    # -- state ---------------------------------------------------------
    def load_state(self) -> dict:
        row = self.conn.execute("SELECT data FROM state WHERE id = 1").fetchone()
        if row is None:
            return json.loads(json.dumps(DEFAULT_STATE))
        state = json.loads(row["data"])
        for key, value in DEFAULT_STATE.items():
            state.setdefault(key, value)
        for emotion in EMOTIONS:
            state["emotions"].setdefault(emotion, 0.0)
        for key, value in DEFAULT_STATE["relationship"].items():
            state["relationship"].setdefault(key, value)
        return state

    def save_state(self, state: dict) -> None:
        state["updated_at"] = time.time()
        self.conn.execute(
            "INSERT INTO state (id, data) VALUES (1, ?) "
            "ON CONFLICT(id) DO UPDATE SET data = excluded.data",
            (json.dumps(state),),
        )
        self.conn.commit()

    # -- memory --------------------------------------------------------
    def add_memory(self, memory: dict) -> int:
        cur = self.conn.execute(
            """INSERT INTO memories
               (created_at, kind, event, felt, valence, intensity,
                triggers, meaning, resolved, importance)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                time.time(),
                memory.get("kind", "emotional"),
                memory["event"],
                json.dumps(memory.get("felt", {})),
                float(memory.get("valence", 0)),
                float(memory.get("intensity", 0.3)),
                json.dumps(memory.get("triggers", [])),
                memory.get("meaning", ""),
                1 if memory.get("resolved") else 0,
                float(memory.get("importance", 0.3)),
            ),
        )
        self.conn.commit()
        return cur.lastrowid

    def all_memories(self, limit: int = 500) -> list:
        rows = self.conn.execute(
            "SELECT * FROM memories ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
        memories = []
        for row in rows:
            item = dict(row)
            item["felt"] = json.loads(item["felt"])
            item["triggers"] = json.loads(item["triggers"])
            memories.append(item)
        return memories

    # -- misc ----------------------------------------------------------
    def add_episode(self, user_text: str, perception: dict, reply: str) -> None:
        self.conn.execute(
            "INSERT INTO episodes (created_at, user_text, perception, reply) VALUES (?, ?, ?, ?)",
            (time.time(), user_text, json.dumps(perception), reply),
        )
        self.conn.commit()

    def add_diary(self, entry: str) -> None:
        self.conn.execute(
            "INSERT INTO diary (created_at, entry) VALUES (?, ?)", (time.time(), entry)
        )
        self.conn.commit()

    def log_tool(self, tool: str, args: dict, ok: bool) -> None:
        self.conn.execute(
            "INSERT INTO tool_log (created_at, tool, args, ok) VALUES (?, ?, ?, ?)",
            (time.time(), tool, json.dumps(args), 1 if ok else 0),
        )
        self.conn.commit()

    def last_episode_at(self):
        row = self.conn.execute("SELECT MAX(created_at) AS t FROM episodes").fetchone()
        return row["t"]

    def episode_count(self) -> int:
        row = self.conn.execute("SELECT COUNT(*) AS n FROM episodes").fetchone()
        return row["n"]

    def last_episode(self):
        """Episode terakhir (pesan, persepsi, balasan) — dipakai layer 3
        untuk menilai reaksi lawan bicara terhadap inisiatif sebelumnya."""
        row = self.conn.execute(
            "SELECT * FROM episodes ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if row is None:
            return None
        episode = dict(row)
        episode["perception"] = json.loads(episode["perception"])
        return episode

    # -- schedules -------------------------------------------------------
    def create_schedule(self, created_by, kind, title, payload, due_at, recurrence="once") -> int:
        cur = self.conn.execute(
            """INSERT INTO schedules
               (created_at, created_by, kind, title, payload, due_at, recurrence)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (time.time(), created_by, kind, title, payload, float(due_at), recurrence),
        )
        self.conn.commit()
        return cur.lastrowid

    def list_schedules(self, status="active") -> list:
        rows = self.conn.execute(
            "SELECT * FROM schedules WHERE status = ? ORDER BY due_at", (status,)
        ).fetchall()
        return [dict(r) for r in rows]

    def due_schedules(self, now=None) -> list:
        now = now or time.time()
        rows = self.conn.execute(
            "SELECT * FROM schedules WHERE status = 'active' AND due_at <= ? ORDER BY due_at",
            (now,),
        ).fetchall()
        return [dict(r) for r in rows]

    def finish_schedule(self, schedule_id: int, next_due=None) -> None:
        if next_due:
            self.conn.execute(
                "UPDATE schedules SET due_at = ?, last_run_at = ? WHERE id = ?",
                (float(next_due), time.time(), schedule_id),
            )
        else:
            self.conn.execute(
                "UPDATE schedules SET status = 'done', last_run_at = ? WHERE id = ?",
                (time.time(), schedule_id),
            )
        self.conn.commit()

    def cancel_schedule(self, schedule_id: int) -> bool:
        cur = self.conn.execute(
            "UPDATE schedules SET status = 'cancelled' WHERE id = ? AND status = 'active'",
            (schedule_id,),
        )
        self.conn.commit()
        return cur.rowcount > 0

    def log_proactive(self, reason: str) -> None:
        self.conn.execute(
            "INSERT INTO proactive_log (created_at, reason) VALUES (?, ?)",
            (time.time(), reason),
        )
        self.conn.commit()

    def proactive_count_since(self, since: float) -> int:
        row = self.conn.execute(
            "SELECT COUNT(*) AS n FROM proactive_log WHERE created_at >= ?", (since,)
        ).fetchone()
        return row["n"]

    def last_proactive_at(self):
        row = self.conn.execute("SELECT MAX(created_at) AS t FROM proactive_log").fetchone()
        return row["t"]
