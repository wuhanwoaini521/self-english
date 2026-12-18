"""Learning database: lessons, progress, review cards. Separate from app.db."""

from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime, timezone
from contextlib import contextmanager
from pathlib import Path

from fastapi import HTTPException

from . import ai, catalog, seed
from .dialogue import MODE, MODE_ZH, hint_for, your_lines
from .srs import (
    KNOWN,
    KNOWN_DAYS,
    MARK_RESULTS,
    REMEMBERED_DAYS,
    RESULTS,
    RESULT_ZH,
    UNKNOWN,
    iso,
    schedule,
    schedule_mark,
    utcnow,
)

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_LEARNING_DB = ROOT / "data" / "learning.db"
SCHEMA_VERSION = 9
STEPS = seed.STEPS
VOCAB_PHASES = seed.VOCAB_PHASES


def learning_path() -> Path:
    import os

    override = os.environ.get("SELF_ENGLISH_LEARNING_DB")
    return Path(override) if override else DEFAULT_LEARNING_DB


@contextmanager
def connect() -> sqlite3.Connection:
    path = learning_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    finally:
        connection.close()


def _init_schema(connection: sqlite3.Connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS schema_version (
            version INTEGER PRIMARY KEY
        );
        CREATE TABLE IF NOT EXISTS lessons (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            title_zh TEXT NOT NULL,
            level TEXT NOT NULL,
            source TEXT NOT NULL,
            source_note TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS expressions (
            id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            english TEXT NOT NULL,
            chinese TEXT NOT NULL,
            kind TEXT NOT NULL,
            phonetic TEXT NOT NULL DEFAULT '',
            note_zh TEXT NOT NULL DEFAULT '',
            example_en TEXT NOT NULL DEFAULT '',
            example_zh TEXT NOT NULL DEFAULT '',
            mark TEXT NOT NULL DEFAULT '',
            audio_url TEXT,
            sort_order INTEGER NOT NULL,
            FOREIGN KEY (lesson_id) REFERENCES lessons(id)
        );
        CREATE TABLE IF NOT EXISTS dialogue_lines (
            id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            speaker TEXT NOT NULL,
            speaker_zh TEXT NOT NULL,
            english TEXT NOT NULL,
            chinese TEXT NOT NULL,
            audio_url TEXT,
            sort_order INTEGER NOT NULL,
            marks_json TEXT NOT NULL DEFAULT '[]',
            FOREIGN KEY (lesson_id) REFERENCES lessons(id)
        );
        CREATE TABLE IF NOT EXISTS passages (
            lesson_id TEXT PRIMARY KEY,
            title_zh TEXT NOT NULL,
            paragraphs_json TEXT NOT NULL,
            FOREIGN KEY (lesson_id) REFERENCES lessons(id)
        );
        CREATE TABLE IF NOT EXISTS questions (
            id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            prompt_en TEXT NOT NULL,
            prompt_zh TEXT NOT NULL,
            options_json TEXT NOT NULL,
            answer_id TEXT NOT NULL,
            sort_order INTEGER NOT NULL,
            FOREIGN KEY (lesson_id) REFERENCES lessons(id)
        );
        CREATE TABLE IF NOT EXISTS task_goals (
            id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            label_zh TEXT NOT NULL,
            keys_json TEXT NOT NULL,
            sort_order INTEGER NOT NULL,
            FOREIGN KEY (lesson_id) REFERENCES lessons(id)
        );
        CREATE TABLE IF NOT EXISTS lesson_progress (
            lesson_id TEXT PRIMARY KEY,
            step TEXT NOT NULL,
            vocab_index INTEGER NOT NULL DEFAULT 0,
            vocab_phase TEXT NOT NULL DEFAULT 'learn',
            listen_index INTEGER NOT NULL DEFAULT 0,
            hide_zh INTEGER NOT NULL DEFAULT 0,
            question_results_json TEXT NOT NULL DEFAULT '{}',
            task_results_json TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT NOT NULL,
            FOREIGN KEY (lesson_id) REFERENCES lessons(id)
        );
        CREATE TABLE IF NOT EXISTS headword_state (
            headword_id TEXT PRIMARY KEY,
            result TEXT NOT NULL,
            box INTEGER NOT NULL,
            interval_days INTEGER NOT NULL,
            due_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS review_cards (
            expression_id TEXT PRIMARY KEY,
            english TEXT NOT NULL,
            chinese TEXT NOT NULL,
            box INTEGER NOT NULL,
            interval_days INTEGER NOT NULL,
            due_at TEXT NOT NULL,
            last_result TEXT,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS review_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            expression_id TEXT NOT NULL,
            result TEXT NOT NULL,
            due_at TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS dialogue_sessions (
            lesson_id TEXT PRIMARY KEY,
            mode TEXT NOT NULL,
            order_text TEXT NOT NULL DEFAULT '',
            hints_shown INTEGER NOT NULL DEFAULT 0,
            completed_goals_json TEXT NOT NULL DEFAULT '[]',
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS progress_ops (
            operation_id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            applied_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS dialogue_ops (
            operation_id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            detail TEXT NOT NULL DEFAULT '',
            applied_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS dialogue_cache (
            operation_id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            order_text TEXT NOT NULL,
            turn_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """
    )
    _add_column(connection, "expressions", "phonetic", "TEXT NOT NULL DEFAULT ''")
    _add_column(connection, "expressions", "note_zh", "TEXT NOT NULL DEFAULT ''")
    _add_column(connection, "expressions", "example_en", "TEXT NOT NULL DEFAULT ''")
    _add_column(connection, "expressions", "example_zh", "TEXT NOT NULL DEFAULT ''")
    _add_column(connection, "expressions", "mark", "TEXT NOT NULL DEFAULT ''")
    _add_column(connection, "expressions", "teach_json", "TEXT NOT NULL DEFAULT '{}'")
    _add_column(connection, "lesson_progress", "vocab_phase", "TEXT NOT NULL DEFAULT 'learn'")
    _add_column(connection, "dialogue_lines", "marks_json", "TEXT NOT NULL DEFAULT '[]'")
    _add_column(connection, "lesson_progress", "revision", "INTEGER NOT NULL DEFAULT 1")
    _add_column(connection, "review_log", "operation_id", "TEXT")
    _add_column(connection, "dialogue_sessions", "coach_json", "TEXT NOT NULL DEFAULT '{}'")
    connection.execute("CREATE UNIQUE INDEX IF NOT EXISTS review_operation ON review_log(operation_id)")
    row = connection.execute("SELECT version FROM schema_version").fetchone()
    current = int(row["version"]) if row is not None else 0
    if current < 3:
        connection.execute(
            """
            UPDATE lesson_progress
            SET vocab_index = 0, vocab_phase = 'learn'
            WHERE step != 'done'
            """
        )
    if row is None:
        connection.execute("INSERT INTO schema_version (version) VALUES (?)", (SCHEMA_VERSION,))
    else:
        connection.execute("UPDATE schema_version SET version = ?", (SCHEMA_VERSION,))
    connection.commit()


def _add_column(connection: sqlite3.Connection, table: str, name: str, spec: str) -> None:
    columns = {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}
    if name not in columns:
        connection.execute(f"ALTER TABLE {table} ADD COLUMN {name} {spec}")


def seed_lesson(connection: sqlite3.Connection) -> None:
    for lesson in seed.LESSONS:
        connection.execute(
            """
            INSERT INTO lessons (id, title, title_zh, level, source, source_note)
            VALUES (:id, :title, :title_zh, :level, :source, :source_note)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                title_zh = excluded.title_zh,
                level = excluded.level,
                source = excluded.source,
                source_note = excluded.source_note
            """,
            lesson,
        )
        for item in lesson["expressions"]:
            connection.execute(
                """
                INSERT INTO expressions (
                    id, lesson_id, english, chinese, kind, phonetic, note_zh,
                    example_en, example_zh, mark, teach_json, audio_url, sort_order
                ) VALUES (
                    :id, :lesson_id, :english, :chinese, :kind, :phonetic, :note_zh,
                    :example_en, :example_zh, :mark, :teach_json, NULL, :sort_order
                )
                ON CONFLICT(id) DO UPDATE SET
                    english = excluded.english,
                    chinese = excluded.chinese,
                    kind = excluded.kind,
                    phonetic = excluded.phonetic,
                    note_zh = excluded.note_zh,
                    example_en = excluded.example_en,
                    example_zh = excluded.example_zh,
                    mark = excluded.mark,
                    teach_json = excluded.teach_json,
                    sort_order = excluded.sort_order
                """,
                {**item, "lesson_id": lesson["id"], "teach_json": item.get("teach_json") or "{}"},
            )
        for item in lesson["dialogue"]:
            connection.execute(
                """
                INSERT INTO dialogue_lines
                (id, lesson_id, speaker, speaker_zh, english, chinese, audio_url, sort_order, marks_json)
                VALUES (:id, :lesson_id, :speaker, :speaker_zh, :english, :chinese, NULL, :sort_order, :marks_json)
                ON CONFLICT(id) DO UPDATE SET
                    speaker = excluded.speaker,
                    speaker_zh = excluded.speaker_zh,
                    english = excluded.english,
                    chinese = excluded.chinese,
                    sort_order = excluded.sort_order,
                    marks_json = excluded.marks_json
                """,
                {
                    **item,
                    "lesson_id": lesson["id"],
                    "marks_json": json.dumps(item.get("marks") or [], ensure_ascii=False),
                },
            )
        passage = lesson.get("passage") or {}
        connection.execute(
            """
            INSERT INTO passages (lesson_id, title_zh, paragraphs_json)
            VALUES (?, ?, ?)
            ON CONFLICT(lesson_id) DO UPDATE SET
                title_zh = excluded.title_zh,
                paragraphs_json = excluded.paragraphs_json
            """,
            (
                lesson["id"],
                passage.get("title_zh") or "短文",
                json.dumps(passage.get("paragraphs") or [], ensure_ascii=False),
            ),
        )
        for item in lesson["questions"]:
            connection.execute(
                """
                INSERT OR IGNORE INTO questions
                (id, lesson_id, prompt_en, prompt_zh, options_json, answer_id, sort_order)
                VALUES (:id, :lesson_id, :prompt_en, :prompt_zh, :options_json, :answer_id, :sort_order)
                """,
                {
                    "id": item["id"],
                    "lesson_id": lesson["id"],
                    "prompt_en": item["prompt_en"],
                    "prompt_zh": item["prompt_zh"],
                    "options_json": json.dumps(item["options"], ensure_ascii=False),
                    "answer_id": item["answer_id"],
                    "sort_order": item["sort_order"],
                },
            )
        for item in lesson["goals"]:
            connection.execute(
                """
                INSERT OR IGNORE INTO task_goals
                (id, lesson_id, label_zh, keys_json, sort_order)
                VALUES (:id, :lesson_id, :label_zh, :keys_json, :sort_order)
                """,
                {
                    "id": item["id"],
                    "lesson_id": lesson["id"],
                    "label_zh": item["label_zh"],
                    "keys_json": json.dumps(item["keys"], ensure_ascii=False),
                    "sort_order": item["sort_order"],
                },
            )
    connection.commit()


def init() -> None:
    with connect() as connection:
        _init_schema(connection)
        seed_lesson(connection)


def _lesson_row(connection: sqlite3.Connection, lesson_id: str) -> sqlite3.Row:
    row = connection.execute("SELECT * FROM lessons WHERE id = ?", (lesson_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="没有这一课。")
    return row


def _progress_row(connection: sqlite3.Connection, lesson_id: str) -> sqlite3.Row | None:
    return connection.execute(
        "SELECT * FROM lesson_progress WHERE lesson_id = ?", (lesson_id,)
    ).fetchone()


def _default_progress(lesson_id: str) -> dict:
    return {
        "lesson_id": lesson_id,
        "step": "vocab",
        "vocab_index": 0,
        "listen_index": 0,
        "vocab_phase": "learn",
        "hide_zh": False,
        "question_results": {},
        "task_results": {},
        "updated_at": None,
        "revision": 0,
    }


def _progress_out(row: sqlite3.Row | None, lesson_id: str) -> dict:
    if row is None:
        return _default_progress(lesson_id)
    return {
        "lesson_id": row["lesson_id"],
        "step": row["step"],
        "vocab_index": row["vocab_index"],
        "vocab_phase": row["vocab_phase"] if "vocab_phase" in row.keys() else "learn",
        "listen_index": row["listen_index"],
        "hide_zh": bool(row["hide_zh"]),
        "question_results": json.loads(row["question_results_json"]),
        "task_results": json.loads(row["task_results_json"]),
        "updated_at": row["updated_at"],
        "revision": int(row["revision"]) if "revision" in row.keys() and row["revision"] is not None else 0,
    }


def _goals(connection: sqlite3.Connection, lesson_id: str) -> list[dict]:
    rows = connection.execute(
        "SELECT * FROM task_goals WHERE lesson_id = ? ORDER BY sort_order",
        (lesson_id,),
    ).fetchall()
    return [
        {
            "id": row["id"],
            "label_zh": row["label_zh"],
            "keys": json.loads(row["keys_json"]),
        }
        for row in rows
    ]


def _marks_out(raw) -> list[dict]:
    if not raw:
        return []
    items = json.loads(raw) if isinstance(raw, str) else raw
    out: list[dict] = []
    last_end = 0
    for item in items or []:
        kind = item.get("kind")
        if kind not in ("vocab", "grammar", "phrase"):
            continue
        try:
            start = int(item.get("start"))
            end = int(item.get("end"))
        except (TypeError, ValueError):
            continue
        if end <= start or start < last_end:
            continue
        out.append(
            {
                "start": start,
                "end": end,
                "kind": kind,
                "headword": item.get("headword") or "",
                "phonetic": item.get("phonetic") or "",
                "pos": item.get("pos") or "",
                "sense_zh": item.get("sense_zh") or "",
            }
        )
        last_end = end
    return out


def _paragraphs_out(raw) -> list[dict]:
    items = json.loads(raw) if isinstance(raw, str) else (raw or [])
    paragraphs: list[dict] = []
    for item in items:
        english = item.get("english") or ""
        paragraphs.append(
            {
                "english": english,
                "chinese": item.get("chinese") or "",
                "marks": _marks_out(item.get("marks") or []),
            }
        )
    return paragraphs


def _teach_out(raw) -> dict:
    try:
        data = json.loads(raw) if isinstance(raw, str) else (raw or {})
    except json.JSONDecodeError:
        return {}
    if not isinstance(data, dict):
        return {}

    def pairs(key: str) -> list[dict]:
        out: list[dict] = []
        for item in data.get(key) or []:
            if not isinstance(item, dict):
                continue
            zh = str(item.get("zh") or "").strip()
            en = str(item.get("en") or "").strip()
            if zh or en:
                out.append({"zh": zh, "en": en})
        return out

    why_lines = [str(line).strip() for line in data.get("why_lines") or [] if str(line).strip()]
    teach = {
        "ask": str(data.get("ask") or "").strip(),
        "ask_en": str(data.get("ask_en") or "").strip(),
        "ask_zh": str(data.get("ask_zh") or "").strip(),
        "replies": pairs("replies"),
        "swaps": pairs("swaps"),
        "why_title": str(data.get("why_title") or "").strip(),
        "why_lines": why_lines,
    }
    if not any([teach["ask"], teach["ask_en"], teach["replies"], teach["swaps"], teach["why_title"], teach["why_lines"]]):
        return {}
    return teach


def _passage_out(connection: sqlite3.Connection, lesson_id: str) -> dict | None:
    row = connection.execute(
        "SELECT title_zh, paragraphs_json FROM passages WHERE lesson_id = ?",
        (lesson_id,),
    ).fetchone()
    if row is None:
        return None
    paragraphs = _paragraphs_out(row["paragraphs_json"])
    if not paragraphs:
        return None
    return {"title_zh": row["title_zh"], "paragraphs": paragraphs}


def _lines(connection: sqlite3.Connection, lesson_id: str) -> list[dict]:
    rows = connection.execute(
        "SELECT * FROM dialogue_lines WHERE lesson_id = ? ORDER BY sort_order",
        (lesson_id,),
    ).fetchall()
    return [
        {
            "id": row["id"],
            "speaker": row["speaker"],
            "speaker_zh": row["speaker_zh"],
            "english": row["english"],
            "chinese": row["chinese"],
            "marks": _marks_out(row["marks_json"] if "marks_json" in row.keys() else "[]"),
            "audio": "system",
            "audio_label": "系统朗读",
        }
        for row in rows
    ]


def lesson_payload(lesson_id: str) -> dict:
    with connect() as connection:
        lesson = _lesson_row(connection, lesson_id)
        expressions = [
            {
                "id": row["id"],
                "english": row["english"],
                "chinese": row["chinese"],
                "kind": row["kind"],
                "phonetic": row["phonetic"] if "phonetic" in row.keys() else "",
                "note_zh": row["note_zh"] if "note_zh" in row.keys() else "",
                "example_en": row["example_en"] if "example_en" in row.keys() else "",
                "example_zh": row["example_zh"] if "example_zh" in row.keys() else "",
                "mark": row["mark"] if "mark" in row.keys() else "",
                "teach": _teach_out(row["teach_json"] if "teach_json" in row.keys() else ""),
                "audio": "system" if not row["audio_url"] else "file",
                "audio_label": "系统朗读" if not row["audio_url"] else "课文音频",
            }
            for row in connection.execute(
                "SELECT * FROM expressions WHERE lesson_id = ? ORDER BY sort_order",
                (lesson_id,),
            )
        ]
        questions = [
            {
                "id": row["id"],
                "prompt_en": row["prompt_en"],
                "prompt_zh": row["prompt_zh"],
                "options": json.loads(row["options_json"]),
                "answer_id": row["answer_id"],
            }
            for row in connection.execute(
                "SELECT * FROM questions WHERE lesson_id = ? ORDER BY sort_order",
                (lesson_id,),
            )
        ]
        return {
            "id": lesson["id"],
            "title": lesson["title"],
            "title_zh": lesson["title_zh"],
            "level": lesson["level"],
            "source": lesson["source"],
            "source_note": lesson["source_note"],
            "scene_only": bool(lesson_meta(lesson_id).get("scene_only")),
            "steps": list(STEPS),
            "step_zh": seed.STEP_ZH,
            "expressions": expressions,
            "dialogue": _lines(connection, lesson_id),
            "passage": _passage_out(connection, lesson_id) if lesson_meta(lesson_id).get("passage") is not None else None,
            "questions": questions,
            "goals": [
                {"id": item["id"], "label_zh": item["label_zh"]}
                for item in _goals(connection, lesson_id)
            ],
            "task": lesson_meta(lesson_id)["task"],
            "progress": _progress_out(_progress_row(connection, lesson_id), lesson_id),
            "chat": ai.chat_status(),
        }


def explain_expression(lesson_id: str, expression_id: str, question: str = "") -> dict:
    with connect() as connection:
        lesson = _lesson_row(connection, lesson_id)
        row = connection.execute(
            "SELECT * FROM expressions WHERE id = ? AND lesson_id = ?",
            (expression_id, lesson_id),
        ).fetchone()
        if row is None:
            row = connection.execute("SELECT * FROM expressions WHERE id = ?", (expression_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="没有这条表达。")
        item = {
            "title_zh": lesson["title_zh"],
            "english": row["english"],
            "chinese": row["chinese"],
            "kind": row["kind"] if "kind" in row.keys() else "",
            "note_zh": row["note_zh"] if "note_zh" in row.keys() else "",
            "phonetic": row["phonetic"] if "phonetic" in row.keys() else "",
            "example_en": row["example_en"] if "example_en" in row.keys() else "",
            "example_zh": row["example_zh"] if "example_zh" in row.keys() else "",
            "teach": _teach_out(row["teach_json"] if "teach_json" in row.keys() else ""),
            "question": _explain_question(question),
        }
    if not ai.chat_available():
        raise HTTPException(status_code=503, detail="还没配 DeepSeek。把密钥写进 .env 后重启服务。")
    try:
        return ai.explain_grammar(item)
    except ai.ChatError as exc:
        raise HTTPException(status_code=503, detail=_explain_error_zh(exc)) from exc


def _explain_question(raw) -> str:
    if raw is None or raw == "":
        return ""
    if not isinstance(raw, str):
        raise HTTPException(status_code=400, detail="问题格式不对。")
    text = raw.strip()
    if len(text) > 200:
        raise HTTPException(status_code=400, detail="问题太长，先缩短再问。")
    return text


def _explain_error_zh(exc: Exception) -> str:
    code = str(exc)
    if code == "empty":
        return "DeepSeek 没有返回讲解，请再试一次。"
    if code in {"http 401", "http 403"}:
        return "DeepSeek 密钥无效，检查 .env 后重启服务。"
    if code == "http 402":
        return "DeepSeek 余额不足。"
    return "DeepSeek 暂时不可用，过一会儿再试。"


def lesson_meta(lesson_id: str) -> dict:
    lesson = seed.lesson_by_id(lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="没有这一课。")
    return lesson


def _current_lesson(connection: sqlite3.Connection) -> tuple[dict, dict, bool]:
    last = seed.READING_LESSONS[-1]
    last_progress = _progress_out(_progress_row(connection, last["id"]), last["id"])
    for lesson in seed.READING_LESSONS:
        progress = _progress_out(_progress_row(connection, lesson["id"]), lesson["id"])
        if progress["step"] != "done":
            return lesson, progress, False
    return last, last_progress, True


def headword_id(headword: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (headword or "").strip().lower()).strip("-")


def _surface_keys(token: str) -> list[str]:
    word = (token or "").strip().lower().replace("’", "'")
    word = word.strip(".,;:!?\"()[]")
    keys: list[str] = []

    def add(value: str) -> None:
        key = headword_id(value)
        if key and key not in keys:
            keys.append(key)

    add(word)
    if word.endswith("'s") and len(word) > 3:
        add(word[:-2])
    return keys


def _display_word(surface: str) -> str:
    word = (surface or "").strip().strip(".,;:!?\"“”()[]")
    return word or (surface or "").strip()


def _remember_gloss(index: dict, mark: dict) -> None:
    headword = (mark.get("headword") or mark.get("text") or "").strip()
    if not headword:
        return
    gloss = {
        "headword": headword,
        "kind": mark.get("kind") or "vocab",
        "phonetic": mark.get("phonetic") or "",
        "pos": mark.get("pos") or "",
        "sense_zh": mark.get("sense_zh") or "",
    }
    for key in (headword_id(headword), headword_id(mark.get("text") or "")):
        if key and key not in index:
            index[key] = gloss


_LESSON_GLOSS: dict | None = None


def _lesson_gloss_index() -> dict:
    global _LESSON_GLOSS
    if _LESSON_GLOSS is not None:
        return _LESSON_GLOSS
    index: dict = {}
    for lesson in seed.LESSONS:
        passage = lesson.get("passage") or {}
        for para in passage.get("paragraphs") or []:
            for mark in para.get("marks") or []:
                _remember_gloss(index, mark)
        for line in lesson.get("dialogue") or []:
            for mark in line.get("marks") or []:
                _remember_gloss(index, mark)
    _LESSON_GLOSS = index
    return index


def _catalog_gloss(key: str) -> dict | None:
    if not key or not catalog.ready():
        return None
    try:
        with catalog.connect() as connection:
            row = connection.execute(
                """
                SELECT headword, pos, phonetic, translation
                FROM words
                WHERE lower(headword) = ?
                LIMIT 1
                """,
                (key,),
            ).fetchone()
    except HTTPException:
        return None
    if row is None:
        return None
    phonetic = row["phonetic"] or ""
    if phonetic and not phonetic.startswith("/"):
        phonetic = f"/{phonetic}/"
    return {
        "headword": row["headword"],
        "kind": "vocab",
        "phonetic": phonetic,
        "pos": row["pos"] or "",
        "sense_zh": row["translation"] or "",
    }


def _resolve_gloss(surface: str) -> dict:
    for key in _surface_keys(surface):
        gloss = _lesson_gloss_index().get(key)
        if gloss:
            return {**gloss, "found": True}
    for key in _surface_keys(surface):
        gloss = _catalog_gloss(key)
        if gloss:
            return {**gloss, "found": True}
    return {
        "headword": _display_word(surface),
        "kind": "vocab",
        "phonetic": "",
        "pos": "",
        "sense_zh": "",
        "found": False,
    }


def _status_of(state_row, now: str | None = None) -> str:
    now = now or iso()
    if state_row is None:
        return "unknown"
    if state_row["result"] == KNOWN and _mark_is_visible(state_row, now):
        return "due"
    if state_row["result"] == KNOWN:
        return KNOWN
    return "unknown"


def gloss_word(surface: str) -> dict:
    gloss = _resolve_gloss(surface)
    hw_id = headword_id(gloss["headword"])
    if not hw_id:
        raise HTTPException(status_code=400, detail="缺少词条。")
    with connect() as connection:
        state = connection.execute(
            "SELECT * FROM headword_state WHERE headword_id = ?",
            (hw_id,),
        ).fetchone()
    sense = gloss["sense_zh"]
    if not gloss["found"] and not sense:
        sense = "词库里没有这条释义。"
    return {
        "headword": gloss["headword"],
        "headword_id": hw_id,
        "kind": gloss["kind"],
        "phonetic": gloss["phonetic"],
        "pos": gloss["pos"],
        "sense_zh": sense,
        "status": _status_of(state),
    }


def _ensure_expression(connection: sqlite3.Connection, gloss: dict) -> sqlite3.Row:
    hw_id = headword_id(gloss["headword"])
    expr_id = f"hw.{hw_id}"
    connection.execute(
        """
        INSERT INTO expressions (
            id, lesson_id, english, chinese, kind, phonetic, note_zh,
            example_en, example_zh, mark, teach_json, audio_url, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, '', '', '', '', '{}', NULL, 10000)
        ON CONFLICT(id) DO NOTHING
        """,
        (
            expr_id,
            seed.FIRST_LESSON_ID,
            gloss["headword"],
            gloss.get("sense_zh") or "",
            gloss.get("kind") or "vocab",
            gloss.get("phonetic") or "",
        ),
    )
    row = connection.execute("SELECT * FROM expressions WHERE id = ?", (expr_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="没有这个词条。")
    return row


def _mark_is_visible(state_row, now: str) -> bool:
    if state_row is None:
        return True
    if state_row["result"] == UNKNOWN:
        return True
    return str(state_row["due_at"]) <= now


def _headword_states(connection) -> dict:
    return {row["headword_id"]: row for row in connection.execute("SELECT * FROM headword_state")}


def _expression_for_headword(connection, headword: str):
    hw_id = headword_id(headword)
    if not hw_id:
        return None
    row = connection.execute("SELECT * FROM expressions WHERE id = ?", (f"hw.{hw_id}",)).fetchone()
    if row is not None:
        return row
    return connection.execute(
        "SELECT * FROM expressions WHERE lower(english) = lower(?) LIMIT 1",
        (headword.strip(),),
    ).fetchone()


def readings_list() -> dict:
    now = iso()
    with connect() as connection:
        states = _headword_states(connection)
        items = []
        for lesson in seed.READING_LESSONS:
            passage = _passage_out(connection, lesson["id"])
            paras = (passage or {}).get("paragraphs") or []
            words = sum(len((para.get("english") or "").split()) for para in paras)
            marks = [mark for para in paras for mark in para.get("marks") or []]
            visible = [
                mark
                for mark in marks
                if _mark_is_visible(states.get(headword_id(mark.get("headword") or "")), now)
            ]
            progress = _progress_out(_progress_row(connection, lesson["id"]), lesson["id"])
            items.append(
                {
                    "id": lesson["id"],
                    "title": lesson["title"],
                    "title_zh": lesson["title_zh"],
                    "level": lesson["level"],
                    "word_count": words,
                    "mark_total": len(marks),
                    "mark_visible": len(visible),
                    "done": progress["step"] == "done",
                }
            )
        return {"items": items}


def _decorate_marks(paragraphs: list[dict], states: dict, now: str) -> list[dict]:
    out = []
    for para in paragraphs:
        kept = []
        for mark in para.get("marks") or []:
            hw = headword_id(mark.get("headword") or "")
            state = states.get(hw)
            shown = _mark_is_visible(state, now)
            status = "unknown"
            if state is not None:
                if state["result"] == KNOWN and shown:
                    status = "due"
                elif state["result"] == KNOWN:
                    status = KNOWN
                else:
                    status = "unknown"
            item = {**mark, "headword_id": hw, "status": status}
            if shown:
                kept.append(item)
        out.append({**para, "marks": kept})
    return out


def reading_payload(lesson_id: str) -> dict:
    payload = lesson_payload(lesson_id)
    if payload.get("passage") is None:
        raise HTTPException(status_code=404, detail="这是对话话题，请到对话页打开。")
    now = iso()
    with connect() as connection:
        states = _headword_states(connection)
    passage = payload.get("passage") or {}
    paragraphs = _decorate_marks(passage.get("paragraphs") or [], states, now)
    payload["passage"] = {**passage, "paragraphs": paragraphs} if passage else None
    return payload


def _vocab_item(expr, hw_id: str, status: str, due_at: str, box: int) -> dict:
    return {
        "id": expr["id"],
        "headword_id": hw_id,
        "lesson_id": expr["lesson_id"] if "lesson_id" in expr.keys() else "",
        "english": expr["english"],
        "chinese": expr["chinese"],
        "kind": expr["kind"],
        "phonetic": expr["phonetic"] if "phonetic" in expr.keys() else "",
        "note_zh": expr["note_zh"] if "note_zh" in expr.keys() else "",
        "example_en": expr["example_en"] if "example_en" in expr.keys() else "",
        "example_zh": expr["example_zh"] if "example_zh" in expr.keys() else "",
        "teach": _teach_out(expr["teach_json"] if "teach_json" in expr.keys() else ""),
        "status": status,
        "due_at": due_at,
        "box": box,
    }


def vocab_queue() -> dict:
    now = iso()
    with connect() as connection:
        states = _headword_states(connection)
        due_items = []
        unknown_items = []
        for expr in connection.execute(
            "SELECT * FROM expressions WHERE id LIKE 'hw.%' ORDER BY lesson_id, sort_order, id"
        ):
            hw_id = expr["id"][3:]
            state = states.get(hw_id)
            if state is None or state["result"] != KNOWN:
                unknown_items.append(_vocab_item(expr, hw_id, "unknown", "", 0))
                continue
            if str(state["due_at"]) > now:
                continue
            due_items.append(
                _vocab_item(expr, hw_id, "due", state["due_at"], int(state["box"]))
            )
        return {"items": due_items + unknown_items}


def talk_topics() -> dict:
    return {
        "items": [
            {
                "id": lesson["id"],
                "title": lesson["title"],
                "title_zh": lesson["title_zh"],
                "month": lesson["month"],
                "lesson_no": index,
                "group_zh": lesson.get("group_zh", ""),
                "scene_only": bool(lesson.get("scene_only", lesson.get("passage") is None)),
            }
            for index, lesson in enumerate(seed.TALK_TOPICS, start=1)
        ]
    }


def _operation_id(operation_id, label: str):
    if operation_id is None:
        return None
    if not isinstance(operation_id, str) or not 1 <= len(operation_id) <= 120:
        raise HTTPException(400, f"{label}不对。")
    return operation_id


def _headword_out(saved, expression_id: str) -> dict:
    return {
        "headword_id": saved["headword_id"],
        "result": saved["result"],
        "box": saved["box"],
        "interval_days": saved["interval_days"],
        "due_at": saved["due_at"],
        "expression_id": expression_id,
    }


def mark_headword(headword: str, result: str, operation_id=None) -> dict:
    mapping = {"会": KNOWN, "不会": UNKNOWN, "known": KNOWN, "unknown": UNKNOWN}
    if isinstance(result, str) and result in mapping:
        result = mapping[result]
    if result not in MARK_RESULTS:
        raise HTTPException(status_code=400, detail="只能选会或不会。")
    operation_id = _operation_id(operation_id, "标词编号")
    gloss = _resolve_gloss(headword)
    canonical = gloss["headword"] or headword
    hw_id = headword_id(canonical)
    if not hw_id:
        raise HTTPException(status_code=400, detail="缺少词条。")
    now = iso()
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        expr = _expression_for_headword(connection, canonical)
        if expr is None:
            expr = _ensure_expression(connection, gloss)
        if operation_id:
            prior_op = connection.execute(
                "SELECT expression_id, result FROM review_log WHERE operation_id = ?",
                (operation_id,),
            ).fetchone()
            if prior_op is not None:
                if prior_op["expression_id"] != expr["id"] or prior_op["result"] != result:
                    raise HTTPException(409, "标词编号已被使用。")
                saved = connection.execute(
                    "SELECT * FROM headword_state WHERE headword_id = ?", (hw_id,)
                ).fetchone()
                return _headword_out(saved, expr["id"])
        prior = connection.execute(
            "SELECT * FROM headword_state WHERE headword_id = ?", (hw_id,)
        ).fetchone()
        prior_result = prior["result"] if prior is not None else None
        prior_box = int(prior["box"]) if prior is not None else 0
        box, days, due_at = schedule_mark(prior_box, result, prior=prior_result, now=utcnow())
        connection.execute(
            """
            INSERT INTO headword_state (headword_id, result, box, interval_days, due_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(headword_id) DO UPDATE SET
                result = excluded.result,
                box = excluded.box,
                interval_days = excluded.interval_days,
                due_at = excluded.due_at,
                updated_at = excluded.updated_at
            """,
            (hw_id, result, box, days, due_at, now),
        )
        connection.execute(
            """
            INSERT INTO review_cards (
                expression_id, english, chinese, box, interval_days, due_at, last_result, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(expression_id) DO UPDATE SET
                box = excluded.box,
                interval_days = excluded.interval_days,
                due_at = excluded.due_at,
                last_result = excluded.last_result,
                updated_at = excluded.updated_at
            """,
            (expr["id"], expr["english"], expr["chinese"], box, days, due_at, result, now),
        )
        connection.execute(
            """
            INSERT INTO review_log (expression_id, result, due_at, created_at, operation_id)
            VALUES (?, ?, ?, ?, ?)
            """,
            (expr["id"], result, due_at, now, operation_id),
        )
        saved = connection.execute(
            "SELECT * FROM headword_state WHERE headword_id = ?", (hw_id,)
        ).fetchone()
        return _headword_out(saved, expr["id"])


def today() -> dict:
    with connect() as connection:
        lesson, progress, all_done = _current_lesson(connection)
        due = _due_review_count(connection)
        step = progress["step"]
        index = seed.lesson_index(lesson["id"])
        if all_done:
            action = "再看阅读"
            page = "reading"
        elif progress["updated_at"] is None:
            action = "去阅读"
            page = "reading"
        else:
            action = "继续阅读"
            page = "reading"
        lessons = []
        for item in seed.READING_LESSONS:
            item_progress = _progress_out(_progress_row(connection, item["id"]), item["id"])
            no = seed.lesson_index(item["id"])
            if item_progress["step"] == "done":
                status = "done"
                label = "已完成"
            elif item["id"] == lesson["id"] and not all_done:
                status = "current"
                label = "正在读"
            else:
                status = "unread"
                label = "可读"
            lessons.append(
                {
                    "id": item["id"],
                    "title_zh": item["title_zh"],
                    "month": item["month"],
                    "lesson_no": no,
                    "step": item_progress["step"],
                    "status": status,
                    "label": label,
                }
            )
        return {
            "lesson_id": lesson["id"],
            "title_zh": lesson["title_zh"],
            "level": lesson["level"],
            "lesson_no": index,
            "lesson_total": len(seed.READING_LESSONS),
            "has_next": (not all_done) and index < len(seed.READING_LESSONS),
            "lessons": lessons,
            "progress": progress,
            "due_count": due,
            "action": action,
            "page": page,
        }


def save_progress(lesson_id: str, payload: dict) -> dict:
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        return _save_progress(connection, lesson_id, payload)


def _answer_conflicts(server: dict, client: dict) -> list[dict]:
    conflicts = []
    for key, value in client.items():
        if key in server and server[key] != value:
            conflicts.append({"id": str(key), "server": server[key], "client": value})
    return conflicts


def _union_answers(server: dict, client: dict, prefer_client: bool) -> dict:
    merged = dict(server)
    for key, value in client.items():
        if key not in server or server[key] == value or prefer_client:
            merged[key] = value
    return merged


def _save_progress(connection, lesson_id: str, payload: dict) -> dict:
    _lesson_row(connection, lesson_id)
    operation_id = _operation_id(payload.get("operation_id"), "进度编号")
    if operation_id:
        prior_op = connection.execute(
            "SELECT lesson_id FROM progress_ops WHERE operation_id = ?",
            (operation_id,),
        ).fetchone()
        if prior_op is not None:
            if prior_op["lesson_id"] != lesson_id:
                raise HTTPException(409, "进度编号已被使用。")
            return _progress_out(_progress_row(connection, lesson_id), lesson_id)
    current = _progress_out(_progress_row(connection, lesson_id), lesson_id)
    expected = payload.get("expected_revision")
    if "expected_revision" in payload:
        try:
            expected = int(expected)
        except (TypeError, ValueError):
            raise HTTPException(400, "进度版本不对。")
        if expected < 0:
            raise HTTPException(400, "进度版本不对。")
        conflict = int(current["revision"] or 0) != expected
    elif "expected_updated_at" in payload:
        conflict = current["updated_at"] != payload.get("expected_updated_at")
    else:
        conflict = current["updated_at"] is not None
    values = {**current, **payload}
    step = values["step"]
    vocab_phase = values["vocab_phase"]
    if step not in STEPS or vocab_phase not in VOCAB_PHASES:
        raise HTTPException(400, "学习步骤不对。")
    step = max((step, current["step"]), key=STEPS.index)
    vocab_index, listen_index = values["vocab_index"], values["listen_index"]
    if any(type(idx) is not int or not 0 <= idx <= 2147483647 for idx in (vocab_index, listen_index)):
        raise HTTPException(400, "学习位置不对。")
    question_results, task_results = values["question_results"], values["task_results"]
    if not isinstance(question_results, dict) or not isinstance(task_results, dict):
        raise HTTPException(400, "答题结果格式不对。")
    accept_client = payload.get("accept_client") is True
    if conflict and operation_id:
        question_conflicts = _answer_conflicts(current["question_results"], question_results)
        task_conflicts = _answer_conflicts(current["task_results"], task_results)
        if (question_conflicts or task_conflicts) and not accept_client:
            raise HTTPException(409, {
                "message": "另一端已经更新了进度。",
                "progress": current,
                "conflicts": {"questions": question_conflicts, "tasks": task_conflicts},
            })
        vocab_index = max(int(current["vocab_index"]), int(vocab_index))
        listen_index = max(int(current["listen_index"]), int(listen_index))
        question_results = _union_answers(current["question_results"], question_results, accept_client)
        task_results = _union_answers(current["task_results"], task_results, accept_client)
    elif conflict:
        raise HTTPException(409, {"message": "另一端已经更新了进度。", "progress": current})
    hide_zh = int(bool(values["hide_zh"]))
    now = datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")
    cursor = connection.execute(
        """
        INSERT INTO lesson_progress (
            lesson_id, step, vocab_index, vocab_phase, listen_index, hide_zh,
            question_results_json, task_results_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(lesson_id) DO UPDATE SET
            revision = lesson_progress.revision + 1,
            step = excluded.step,
            vocab_index = excluded.vocab_index,
            vocab_phase = excluded.vocab_phase,
            listen_index = excluded.listen_index,
            hide_zh = excluded.hide_zh,
            question_results_json = excluded.question_results_json,
            task_results_json = excluded.task_results_json,
            updated_at = excluded.updated_at
        WHERE lesson_progress.revision = ?
        """,
        (
            lesson_id,
            step,
            vocab_index,
            vocab_phase,
            listen_index,
            hide_zh,
            json.dumps(question_results, ensure_ascii=False),
            json.dumps(task_results, ensure_ascii=False),
            now,
            current["revision"],
        ),
    )
    saved = _progress_out(_progress_row(connection, lesson_id), lesson_id)
    if cursor.rowcount == 0:
        raise HTTPException(409, {"message": "另一端已经更新了进度。", "progress": saved})
    if operation_id:
        connection.execute(
            "INSERT INTO progress_ops (operation_id, lesson_id, applied_at) VALUES (?, ?, ?)",
            (operation_id, lesson_id, now),
        )
    return saved


def add_review(expression_id: str) -> dict:
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT * FROM expressions WHERE id = ?", (expression_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="没有这个表达。")
        existing = connection.execute(
            "SELECT * FROM review_cards WHERE expression_id = ?",
            (expression_id,),
        ).fetchone()
        if existing is not None:
            return {**dict(existing), "created": False}
        now = iso()
        connection.execute(
            """
            INSERT INTO review_cards (
                expression_id, english, chinese, box, interval_days, due_at, last_result, updated_at
            ) VALUES (?, ?, ?, 1, 0, ?, NULL, ?)
            """,
            (expression_id, row["english"], row["chinese"], now, now),
        )
        connection.commit()
        saved = connection.execute(
            "SELECT * FROM review_cards WHERE expression_id = ?",
            (expression_id,),
        ).fetchone()
        return {**dict(saved), "created": True}


def grade_review(expression_id: str, result: str, operation_id=None, progress_patch=None, expected_due=None) -> dict:
    if result not in RESULTS:
        raise HTTPException(status_code=400, detail="只能选忘了、模糊或记得。")
    if operation_id is not None and (not isinstance(operation_id, str) or not 1 <= len(operation_id) <= 100):
        raise HTTPException(400, "评分编号不对。")
    if progress_patch is not None and (not isinstance(progress_patch, dict) or not operation_id):
        raise HTTPException(400, "缺少本次评分的进度或编号。")
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        expression = connection.execute(
            "SELECT * FROM expressions WHERE id = ?",
            (expression_id,),
        ).fetchone()
        if expression is None:
            raise HTTPException(status_code=404, detail="没有这个表达。")
        card = connection.execute(
            "SELECT * FROM review_cards WHERE expression_id = ?",
            (expression_id,),
        ).fetchone()
        prior = connection.execute(
            "SELECT expression_id, result FROM review_log WHERE operation_id = ?", (operation_id,)
        ).fetchone()
        if prior:
            if prior["expression_id"] != expression_id or prior["result"] != result:
                raise HTTPException(409, "评分编号已被使用。")
            saved = dict(card)
            if progress_patch is not None:
                lesson_id = expression["lesson_id"]
                saved["progress"] = _progress_out(_progress_row(connection, lesson_id), lesson_id)
            return saved
        if expected_due is not None and (card is None or expected_due != card["due_at"]):
            raise HTTPException(409, "这张卡已经在另一端复习过，请刷新。")
        saved_progress = None
        if progress_patch is not None:
            saved_progress = _save_progress(connection, expression["lesson_id"], progress_patch)
        if card is None:
            now = iso()
            connection.execute(
                """
                INSERT INTO review_cards (
                    expression_id, english, chinese, box, interval_days, due_at, last_result, updated_at
                ) VALUES (?, ?, ?, 1, 0, ?, NULL, ?)
                """,
                (expression_id, expression["english"], expression["chinese"], now, now),
            )
            card = connection.execute(
                "SELECT * FROM review_cards WHERE expression_id = ?",
                (expression_id,),
            ).fetchone()
        box, days, due_at = schedule(card["box"], result)
        now = iso()
        connection.execute(
            """
            UPDATE review_cards
            SET box = ?, interval_days = ?, due_at = ?, last_result = ?, updated_at = ?
            WHERE expression_id = ?
            """,
            (box, days, due_at, result, now, expression_id),
        )
        connection.execute(
            """
            INSERT INTO review_log (expression_id, result, due_at, created_at, operation_id)
            VALUES (?, ?, ?, ?, ?)
            """,
            (expression_id, result, due_at, now, operation_id),
        )
        connection.commit()
        saved = connection.execute(
            "SELECT * FROM review_cards WHERE expression_id = ?",
            (expression_id,),
        ).fetchone()
        return {**dict(saved), **({"progress": saved_progress} if saved_progress else {})}


def _due_review_count(connection: sqlite3.Connection) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*) FROM review_cards
        WHERE due_at <= ? AND (last_result IS NULL OR last_result NOT IN (?, ?))
        """,
        (iso(), *MARK_RESULTS),
    ).fetchone()
    return int(row[0])


def due_cards() -> list[dict]:
    with connect() as connection:
        rows = connection.execute(
            """
            SELECT
                cards.*,
                expressions.lesson_id,
                expressions.phonetic,
                expressions.note_zh,
                expressions.example_en,
                expressions.example_zh,
                expressions.kind,
                lessons.title_zh AS lesson_title_zh
            FROM review_cards AS cards
            LEFT JOIN expressions ON expressions.id = cards.expression_id
            LEFT JOIN lessons ON lessons.id = expressions.lesson_id
            WHERE cards.due_at <= ?
              AND (cards.last_result IS NULL OR cards.last_result NOT IN (?, ?))
            ORDER BY cards.due_at, cards.expression_id
            """,
            (iso(), *MARK_RESULTS),
        ).fetchall()
        return [dict(row) for row in rows]


def review_log(limit: int = 20) -> list[dict]:
    with connect() as connection:
        rows = connection.execute(
            """
            SELECT log.result, log.due_at, log.created_at, cards.english, cards.chinese, log.expression_id
            FROM review_log AS log
            JOIN review_cards AS cards ON cards.expression_id = log.expression_id
            ORDER BY log.id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(row) for row in rows]


def dialogue_state(lesson_id: str) -> dict:
    with connect() as connection:
        _lesson_row(connection, lesson_id)
        session = connection.execute(
            "SELECT * FROM dialogue_sessions WHERE lesson_id = ?",
            (lesson_id,),
        ).fetchone()
        goals = _goals(connection, lesson_id)
        lines = _lines(connection, lesson_id)
        if session is None:
            return {
                "lesson_id": lesson_id,
                "mode": MODE,
                "mode_zh": MODE_ZH,
                "order_text": "",
                "hints_shown": 0,
                "completed_goals": [],
                "goals": [{"id": item["id"], "label_zh": item["label_zh"], "done": False} for item in goals],
                "hint": None,
                "reply_en": "",
                "coach_zh": "",
                "degraded": False,
                "chat": ai.chat_status(),
                "voice": ai.voice_status(),
                "updated_at": None,
            }
        completed = json.loads(session["completed_goals_json"])
        coach = _coach_out(session)
        mode = session["mode"] or MODE
        return {
            "lesson_id": lesson_id,
            "mode": mode,
            "mode_zh": coach.get("mode_zh") or MODE_ZH,
            "order_text": session["order_text"],
            "hints_shown": session["hints_shown"],
            "completed_goals": completed,
            "goals": [
                {"id": item["id"], "label_zh": item["label_zh"], "done": item["id"] in completed}
                for item in goals
            ],
            "hint": hint_for(lines, session["hints_shown"] - 1) if session["hints_shown"] else None,
            "reply_en": coach.get("reply_en") or "",
            "coach_zh": coach.get("coach_zh") or "",
            "degraded": bool(coach.get("degraded")),
            "chat": ai.chat_status(),
            "voice": ai.voice_status(),
            "updated_at": session["updated_at"],
        }


def _stored_dialogue_op(connection, operation_id: str, lesson_id: str, kind: str, detail: str | None) -> bool:
    prior = connection.execute(
        "SELECT lesson_id, kind, detail FROM dialogue_ops WHERE operation_id = ?",
        (operation_id,),
    ).fetchone()
    if prior is None:
        return False
    if prior["lesson_id"] != lesson_id or prior["kind"] != kind or (detail is not None and prior["detail"] != detail):
        raise HTTPException(409, "对话编号已被使用。")
    return True


def _insert_dialogue_op(connection, operation_id: str, lesson_id: str, kind: str, detail: str) -> None:
    connection.execute(
        """
        INSERT INTO dialogue_ops (operation_id, lesson_id, kind, detail, applied_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (operation_id, lesson_id, kind, detail, iso()),
    )


def _turn_payload(turn) -> dict:
    return {
        "completed_ids": list(turn.completed_ids),
        "mode": turn.mode,
        "mode_zh": turn.mode_zh,
        "reply_en": turn.reply_en,
        "coach_zh": turn.coach_zh,
        "degraded": turn.degraded,
        "provider": turn.provider,
    }


def _turn_from_payload(data: dict):
    return ai.TalkReview(
        completed_ids=list(data.get("completed_ids") or []),
        mode=data.get("mode") or MODE,
        mode_zh=data.get("mode_zh") or MODE_ZH,
        reply_en=data.get("reply_en") or "",
        coach_zh=data.get("coach_zh") or "",
        degraded=bool(data.get("degraded")),
        provider=data.get("provider") or "script",
    )


def _cached_turn(lesson_id: str, text: str, operation_id: str):
    with connect() as connection:
        row = connection.execute(
            "SELECT lesson_id, order_text, turn_json FROM dialogue_cache WHERE operation_id = ?",
            (operation_id,),
        ).fetchone()
    if row is None:
        return None
    if row["lesson_id"] != lesson_id or row["order_text"] != text:
        raise HTTPException(409, "对话编号已被使用。")
    try:
        data = json.loads(row["turn_json"])
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    return _turn_from_payload(data)


def _remember_turn(lesson_id: str, text: str, operation_id: str, turn) -> None:
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute(
            """
            INSERT INTO dialogue_cache (operation_id, lesson_id, order_text, turn_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(operation_id) DO NOTHING
            """,
            (operation_id, lesson_id, text, json.dumps(_turn_payload(turn), ensure_ascii=False), iso()),
        )
        connection.commit()


def _dialogue_response(lesson_id: str, saved=None) -> dict:
    response = dialogue_state(lesson_id)
    if saved is not None:
        response["progress"] = saved
        return response
    with connect() as connection:
        response["progress"] = _progress_out(_progress_row(connection, lesson_id), lesson_id)
    return response


def show_dialogue_hint(lesson_id: str, operation_id=None) -> dict:
    operation_id = _operation_id(operation_id, "提示编号")
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        _lesson_row(connection, lesson_id)
        if operation_id and _stored_dialogue_op(connection, operation_id, lesson_id, "hint", None):
            connection.commit()
        else:
            lines = _lines(connection, lesson_id)
            session = connection.execute(
                "SELECT * FROM dialogue_sessions WHERE lesson_id = ?",
                (lesson_id,),
            ).fetchone()
            ceiling = max(len(your_lines(lines)), 1)
            shown = 1 if session is None else min(ceiling, session["hints_shown"] + 1)
            _upsert_dialogue(connection, lesson_id, session, hints_shown=shown)
            if operation_id:
                _insert_dialogue_op(connection, operation_id, lesson_id, "hint", str(shown))
            connection.commit()
    return dialogue_state(lesson_id)


def submit_order(lesson_id: str, text: str, expected_revision=None, operation_id=None, accept_client: bool = False) -> dict:
    operation_id = _operation_id(operation_id, "对话编号")
    if not isinstance(text, str):
        raise HTTPException(400, "请输入英文文本。")
    text = (text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail=lesson_meta(lesson_id)["task"]["empty_error"])
    if len(text) > 500:
        raise HTTPException(status_code=400, detail="这句话太长了。")
    if operation_id:
        with connect() as connection:
            if _stored_dialogue_op(connection, operation_id, lesson_id, "order", text):
                return _dialogue_response(lesson_id)
    turn = _cached_turn(lesson_id, text, operation_id) if operation_id else None
    if turn is None:
        with connect() as connection:
            _lesson_row(connection, lesson_id)
            goals = _goals(connection, lesson_id)
        turn = ai.review_talk(lesson_meta(lesson_id), goals, text)
        if operation_id:
            _remember_turn(lesson_id, text, operation_id, turn)
    saved = None
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        _lesson_row(connection, lesson_id)
        if operation_id and _stored_dialogue_op(connection, operation_id, lesson_id, "order", text):
            connection.commit()
        else:
            goals = _goals(connection, lesson_id)
            done = turn.completed_ids
            session = connection.execute(
                "SELECT * FROM dialogue_sessions WHERE lesson_id = ?",
                (lesson_id,),
            ).fetchone()
            if expected_revision is not None:
                saved = _save_progress(connection, lesson_id, {
                    "expected_revision": expected_revision,
                    "step": "talk",
                    "task_results": {goal["id"]: goal["id"] in done for goal in goals},
                    "operation_id": f"{operation_id}:progress" if operation_id else None,
                    "accept_client": bool(accept_client),
                })
            _upsert_dialogue(
                connection,
                lesson_id,
                session,
                order_text=text,
                completed=done,
                mode=turn.mode,
                coach={
                    "reply_en": turn.reply_en,
                    "coach_zh": turn.coach_zh,
                    "degraded": turn.degraded,
                    "provider": turn.provider,
                    "mode_zh": turn.mode_zh,
                },
            )
            if operation_id:
                _insert_dialogue_op(connection, operation_id, lesson_id, "order", text)
            connection.commit()
    response = dialogue_state(lesson_id)
    if saved is not None:
        response["progress"] = saved
    return response


def _coach_out(session: sqlite3.Row | None) -> dict:
    if session is None or "coach_json" not in session.keys():
        return {}
    try:
        data = json.loads(session["coach_json"] or "{}")
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def _upsert_dialogue(
    connection: sqlite3.Connection,
    lesson_id: str,
    session: sqlite3.Row | None,
    *,
    hints_shown: int | None = None,
    order_text: str | None = None,
    completed: list[str] | None = None,
    mode: str | None = None,
    coach: dict | None = None,
) -> None:
    now = iso()
    current_coach = _coach_out(session)
    if coach is not None:
        current_coach = coach
    coach_json = json.dumps(current_coach, ensure_ascii=False)
    current_mode = mode or (session["mode"] if session is not None else MODE) or MODE
    if session is None:
        connection.execute(
            """
            INSERT INTO dialogue_sessions
            (lesson_id, mode, order_text, hints_shown, completed_goals_json, updated_at, coach_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                lesson_id,
                current_mode,
                order_text or "",
                hints_shown or 0,
                json.dumps(completed or [], ensure_ascii=False),
                now,
                coach_json,
            ),
        )
        return
    connection.execute(
        """
        UPDATE dialogue_sessions
        SET mode = ?, order_text = ?, hints_shown = ?, completed_goals_json = ?, updated_at = ?, coach_json = ?
        WHERE lesson_id = ?
        """,
        (
            current_mode,
            session["order_text"] if order_text is None else order_text,
            session["hints_shown"] if hints_shown is None else hints_shown,
            session["completed_goals_json"] if completed is None else json.dumps(completed, ensure_ascii=False),
            now,
            coach_json,
            lesson_id,
        ),
    )


def _month_done(connection: sqlite3.Connection, month: int) -> bool:
    lessons = [item for item in seed.READING_LESSONS if item["month"] == month]
    if not lessons:
        return False
    for lesson in lessons:
        progress = _progress_out(_progress_row(connection, lesson["id"]), lesson["id"])
        if progress["step"] != "done":
            return False
    return True


def progress_overview() -> dict:
    with connect() as connection:
        due = _due_review_count(connection)
        cards = connection.execute("SELECT COUNT(*) FROM review_cards").fetchone()[0]
        box_map = {
            int(row["box"]): row["n"]
            for row in connection.execute(
                "SELECT box, COUNT(*) AS n FROM review_cards GROUP BY box"
            )
        }
        result_map = {
            row["result"]: row["n"]
            for row in connection.execute(
                "SELECT result, COUNT(*) AS n FROM review_log GROUP BY result"
            )
        }
        log = review_log(8)
        completed = []
        lessons = []
        for lesson in seed.READING_LESSONS:
            progress = _progress_out(_progress_row(connection, lesson["id"]), lesson["id"])
            started = progress["updated_at"] is not None
            lessons.append(
                {
                    "id": lesson["id"],
                    "title_zh": lesson["title_zh"],
                    "month": lesson["month"],
                    "step": progress["step"] if started else "idle",
                    "step_zh": seed.STEP_ZH.get(progress["step"], progress["step"]) if started else "未开始",
                    "started": started,
                }
            )
            if progress["step"] == "done":
                completed.append(
                    {
                        "id": lesson["id"],
                        "title_zh": lesson["title_zh"],
                        "at": progress["updated_at"],
                    }
                )
        roadmap = []
        previous_done = True
        for item in seed.ROADMAP:
            month = item["month"]
            has_lessons = any(lesson["month"] == month for lesson in seed.READING_LESSONS)
            if has_lessons and _month_done(connection, month):
                status = "done"
                label = "已完成"
            elif has_lessons and previous_done:
                status = "in_progress"
                label = "进行中"
            else:
                status = "pending"
                label = "未开始"
            previous_done = status == "done"
            roadmap.append({**item, "status": status, "label": label})
        boxes = [
            {
                "box": box,
                "label_zh": f"第 {box} 格",
                "hint_zh": f"隔 {REMEMBERED_DAYS[box]} 天",
                "count": box_map.get(box, 0),
            }
            for box in (1, 2, 3, 4)
        ]
        results = [
            {"id": key, "label_zh": RESULT_ZH[key], "count": result_map.get(key, 0)}
            for key in RESULTS
        ]
        return {
            "completed_lessons": completed,
            "lesson_total": len(seed.READING_LESSONS),
            "lessons": lessons,
            "due_count": due,
            "card_count": cards,
            "boxes": boxes,
            "results": results,
            "review_log": log,
            "roadmap": roadmap,
            "month_done": sum(1 for item in roadmap if item["status"] == "done"),
            "month_total": len(seed.ROADMAP),
        }
