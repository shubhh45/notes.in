"""
Multiverse Notes — Python Backend Server (Flask + SQLite)
- Public / Student mode: Browse subjects & subsections, search, preview, download notes.
- Admin-only mode: Upload files, write notes, create/edit/delete sections & subsections,
  edit/move/pin/delete notes, backup/restore, and clear vault.
"""

from __future__ import annotations

import functools
import json
import mimetypes
import os
import secrets
import sqlite3
import time
import uuid
from collections import defaultdict, deque
from pathlib import Path
from typing import Any

from flask import (
    Flask,
    Response,
    abort,
    g,
    jsonify,
    make_response,
    request,
    send_file,
    send_from_directory,
)
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

# ---------------------------------------------------------------------------
# Configuration & Paths
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "vault.db"

SESSION_COOKIE_NAME = "mv_admin_session"
SESSION_TTL_SECONDS = 7 * 24 * 60 * 60  # 7 days
MAX_UPLOAD_MB = 50
MAX_LOGIN_ATTEMPTS = 6
LOGIN_WINDOW_SECONDS = 60

INLINE_SAFE_EXTS = {"pdf", "png", "jpg", "jpeg", "webp", "gif", "bmp", "txt", "md", "markdown", "log", "csv"}
CODE_EXTS = {
    "js", "ts", "jsx", "tsx", "py", "c", "cpp", "h", "java", "cs",
    "html", "css", "json", "sql", "sh", "xml", "yaml", "yml", "csv",
}
TEXT_EXTS = {"txt", "md", "markdown", "log"}
IMG_EXTS = {"png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"}

DEFAULT_ADMIN_USER = os.environ.get("ADMIN_USERNAME", "admin").strip() or "admin"
DEFAULT_ADMIN_PASS = os.environ.get("ADMIN_PASSWORD", "admin123")

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024

# Lightweight in-memory login throttle per client IP
_failed_logins: dict[str, deque[float]] = defaultdict(deque)


# ---------------------------------------------------------------------------
# Database Helpers
# ---------------------------------------------------------------------------
def get_db() -> sqlite3.Connection:
    conn = getattr(g, "_db", None)
    if conn is None:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        g._db = conn
    return conn


@app.teardown_appcontext
def close_db(_exc: BaseException | None) -> None:
    conn = getattr(g, "_db", None)
    if conn is not None:
        conn.close()


def init_db() -> None:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")

    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            admin_id INTEGER NOT NULL,
            username TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS sections (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            code TEXT DEFAULT '',
            semester TEXT DEFAULT '',
            emoji TEXT DEFAULT '📘',
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS subsections (
            id TEXT PRIMARY KEY,
            section_id TEXT NOT NULL,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            created_at INTEGER NOT NULL,
            FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS notes (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            section_id TEXT NOT NULL,
            subsection_id TEXT,
            type TEXT NOT NULL,
            file_name TEXT DEFAULT '',
            stored_name TEXT DEFAULT '',
            mime_type TEXT DEFAULT 'application/octet-stream',
            size INTEGER DEFAULT 0,
            tags_json TEXT DEFAULT '[]',
            pinned INTEGER DEFAULT 0,
            body TEXT DEFAULT '',
            created_at INTEGER NOT NULL,
            FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE,
            FOREIGN KEY (subsection_id) REFERENCES subsections(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        """
    )

    now_ms = int(time.time() * 1000)

    # Seed default admin if no admin account exists
    admin_count = conn.execute("SELECT COUNT(*) FROM admins").fetchone()[0]
    if admin_count == 0:
        conn.execute(
            "INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?)",
            (DEFAULT_ADMIN_USER, generate_password_hash(DEFAULT_ADMIN_PASS), now_ms),
        )

    # Seed sample college structure on first initialization
    seeded = conn.execute("SELECT value FROM meta WHERE key = 'seeded'").fetchone()
    if seeded is None:
        sections = [
            ("sec-cs", "Computer Science", "CS-301", "Sem 5", "⚡", now_ms - 50000),
            ("sec-math", "Engineering Maths", "MA-204", "Sem 5", "📐", now_ms - 40000),
            ("sec-phys", "Quantum Physics", "PH-109", "Sem 5", "⚛️", now_ms - 30000),
        ]
        conn.executemany(
            "INSERT OR IGNORE INTO sections (id, name, code, semester, emoji, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            sections,
        )

        subsections = [
            ("sub-cs-1", "sec-cs", "Unit 1: Graphs & Trees", "BFS, DFS, Dijkstra, MST & Traversals", now_ms - 49000),
            ("sub-cs-2", "sec-cs", "Unit 2: Dynamic Programming", "Memoization, Knapsack, LCS & LIS", now_ms - 48000),
            ("sub-cs-3", "sec-cs", "Lab Manuals & Code", "Weekly practical assignments & solutions", now_ms - 47000),
            ("sub-math-1", "sec-math", "Linear Algebra", "Eigenvalues, SVD & Vector Spaces", now_ms - 39000),
            ("sub-math-2", "sec-math", "PYQs & Formula Sheets", "Previous year question papers", now_ms - 38000),
            ("sub-phys-1", "sec-phys", "Wave Mechanics", "Schrödinger equation & barriers", now_ms - 29000),
        ]
        conn.executemany(
            "INSERT OR IGNORE INTO subsections (id, section_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)",
            subsections,
        )

        sample_notes = [
            (
                "note-sample-1",
                "Graph Algorithms Quick Cheat Sheet",
                "High-yield complexity table and BFS/DFS templates for midterms.",
                "sec-cs",
                "sub-cs-1",
                "note",
                "graph-cheat-sheet.md",
                "",
                "text/markdown",
                642,
                json.dumps(["Important", "Exam", "DSA"]),
                1,
                "# Graph Algorithms Cheat Sheet\n\n"
                "## Core Traversals\n"
                "- **BFS (Breadth-First Search)** — Queue based, shortest path in unweighted graphs. Time: `O(V + E)`\n"
                "- **DFS (Depth-First Search)** — Stack/recursion based, ideal for cycle detection & topological sort. Time: `O(V + E)`\n\n"
                "## Shortest Path\n"
                "- **Dijkstra's Algorithm** — Non-negative weights only. With Min-Heap: `O((V + E) log V)`\n"
                "- **Bellman-Ford** — Handles negative edge weights & detects negative cycles. Time: `O(V * E)`\n\n"
                "## Minimum Spanning Tree\n"
                "- **Kruskal's** — Sort edges + Union-Find (DSU)\n"
                "- **Prim's** — Greedy expansion with Priority Queue",
                now_ms - 24000,
            ),
            (
                "note-sample-2",
                "Dynamic Programming Patterns Guide",
                "Top 5 DP patterns to recognize fast during exams and interviews.",
                "sec-cs",
                "sub-cs-2",
                "note",
                "dp-patterns.md",
                "",
                "text/markdown",
                518,
                json.dumps(["DP", "Formula"]),
                0,
                "# Dynamic Programming — Top 5 Patterns\n\n"
                "1. **0/1 Knapsack** — Take or skip item `i` with capacity `W`\n"
                "2. **Unbounded Knapsack** — Coin change, rod cutting (infinite picks)\n"
                "3. **Longest Common Subsequence (LCS)** — Compare two strings `dp[i][j]`\n"
                "4. **Longest Increasing Subsequence (LIS)** — `O(n log n)` patience sorting\n"
                "5. **Matrix Chain / Interval DP** — Split `[l..r]` at every pivot `k`\n\n"
                "> Always define: **State**, **Transition**, **Base Case**, and **Final Answer**.",
                now_ms - 16000,
            ),
            (
                "note-sample-3",
                "Eigenvalues & Matrix Identities",
                "Must-remember formulas for Engineering Maths midterm.",
                "sec-math",
                "sub-math-1",
                "note",
                "eigenvalues-formulas.md",
                "",
                "text/markdown",
                404,
                json.dumps(["Formula", "Midterm"]),
                1,
                "# Eigenvalues & Linear Algebra\n\n"
                "- Characteristic equation: `det(A - λI) = 0`\n"
                "- **Sum of eigenvalues** = `Trace(A)`\n"
                "- **Product of eigenvalues** = `det(A)`\n"
                "- **Cayley-Hamilton Theorem:** Every square matrix satisfies its own characteristic equation.\n"
                "- Symmetric matrices always have **real** eigenvalues and **orthogonal** eigenvectors.",
                now_ms - 8000,
            ),
            (
                "note-sample-4",
                "Schrödinger Equation Summary",
                "Time-independent wave mechanics derivation checkpoints.",
                "sec-phys",
                "sub-phys-1",
                "note",
                "wave-mechanics.md",
                "",
                "text/markdown",
                356,
                json.dumps(["Physics", "Unit 1"]),
                0,
                "# Wave Mechanics Notes\n\n"
                "## Time-Independent Schrödinger Equation\n"
                "`-(ħ² / 2m) (d²ψ / dx²) + V(x)ψ = Eψ`\n\n"
                "## Key Postulates\n"
                "- `|ψ(x)|²` gives the **probability density** of finding a particle at position `x`.\n"
                "- Normalization condition: integral of `|ψ(x)|² dx = 1` over all space.\n"
                "- Particle in a 1D box energy levels: `Eₙ = n²h² / (8mL²)`.",
                now_ms - 3000,
            ),
        ]
        conn.executemany(
            """
            INSERT OR IGNORE INTO notes (
                id, title, description, section_id, subsection_id, type,
                file_name, stored_name, mime_type, size, tags_json, pinned, body, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            sample_notes,
        )
        conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')")

    conn.commit()
    conn.close()


# ---------------------------------------------------------------------------
# Helpers & Security
# ---------------------------------------------------------------------------
def uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


def get_ext(file_name: str) -> str:
    if "." not in file_name:
        return ""
    return file_name.rsplit(".", 1)[-1].lower()


def classify_file(file_name: str, mime_type: str) -> str:
    ext = get_ext(file_name)
    if ext == "pdf" or mime_type == "application/pdf":
        return "pdf"
    if ext in IMG_EXTS or (mime_type and mime_type.startswith("image/")):
        return "image"
    if ext in {"md", "markdown"}:
        return "note"
    if ext in CODE_EXTS or ext in TEXT_EXTS or (mime_type and mime_type.startswith("text/")):
        return "code"
    return "doc"


def parse_tags(raw: Any) -> list[str]:
    if isinstance(raw, list):
        return [str(t).strip() for t in raw if str(t).strip()][:12]
    if isinstance(raw, str):
        return [t.strip() for t in raw.split(",") if t.strip()][:12]
    return []


def serialize_section(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "code": row["code"] or "",
        "semester": row["semester"] or "",
        "emoji": row["emoji"] or "📘",
        "createdAt": row["created_at"],
    }


def serialize_subsection(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "sectionId": row["section_id"],
        "name": row["name"],
        "description": row["description"] or "",
        "createdAt": row["created_at"],
    }


def serialize_note(row: sqlite3.Row) -> dict[str, Any]:
    try:
        tags = json.loads(row["tags_json"] or "[]")
    except (ValueError, TypeError):
        tags = []
    return {
        "id": row["id"],
        "title": row["title"],
        "description": row["description"] or "",
        "sectionId": row["section_id"],
        "subsectionId": row["subsection_id"],
        "type": row["type"],
        "fileName": row["file_name"] or "",
        "mimeType": row["mime_type"] or "application/octet-stream",
        "size": int(row["size"] or 0),
        "tags": tags,
        "pinned": bool(row["pinned"]),
        "body": row["body"] or "",
        "hasFile": bool(row["stored_name"]),
        "createdAt": row["created_at"],
    }


def remove_stored_file(stored_name: str) -> None:
    if not stored_name:
        return
    try:
        target = (UPLOAD_DIR / stored_name).resolve()
        if target.parent == UPLOAD_DIR.resolve() and target.is_file():
            target.unlink()
    except OSError:
        pass


def current_admin() -> dict[str, Any] | None:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return None
    db = get_db()
    now_s = int(time.time())
    row = db.execute(
        "SELECT token, admin_id, username, expires_at FROM sessions WHERE token = ?",
        (token,),
    ).fetchone()
    if row is None:
        return None
    if row["expires_at"] < now_s:
        db.execute("DELETE FROM sessions WHERE token = ?", (token,))
        db.commit()
        return None
    return {"id": row["admin_id"], "username": row["username"], "token": row["token"]}


def require_admin(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        admin = current_admin()
        if not admin:
            return jsonify({"error": "Admin login required for this action."}), 401
        g.admin = admin
        return fn(*args, **kwargs)

    return wrapper


@app.after_request
def add_security_headers(resp: Response) -> Response:
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    return resp


@app.errorhandler(413)
def handle_file_too_large(_e):
    return jsonify({"error": f"File exceeds the {MAX_UPLOAD_MB} MB upload limit."}), 413


# ---------------------------------------------------------------------------
# Auth Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/auth/me")
def api_auth_me():
    admin = current_admin()
    if admin:
        return jsonify({"authenticated": True, "username": admin["username"]})
    return jsonify({"authenticated": False, "username": None})


@app.post("/api/auth/login")
def api_auth_login():
    ip = request.remote_addr or "local"
    now = time.time()
    attempts = _failed_logins[ip]
    while attempts and now - attempts[0] > LOGIN_WINDOW_SECONDS:
        attempts.popleft()
    if len(attempts) >= MAX_LOGIN_ATTEMPTS:
        return jsonify({"error": "Too many failed login attempts. Please wait a minute and try again."}), 429

    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip()
    password = str(data.get("password", ""))

    if not username or not password:
        return jsonify({"error": "Please enter both username and password."}), 400

    db = get_db()
    row = db.execute(
        "SELECT id, username, password_hash FROM admins WHERE username = ?",
        (username,),
    ).fetchone()

    if row is None or not check_password_hash(row["password_hash"], password):
        attempts.append(now)
        return jsonify({"error": "Invalid admin username or password."}), 401

    # Login success — clear throttle & create server-side session token
    attempts.clear()
    token = secrets.token_urlsafe(32)
    now_s = int(time.time())
    expires_at = now_s + SESSION_TTL_SECONDS
    db.execute("DELETE FROM sessions WHERE expires_at < ?", (now_s,))
    db.execute(
        "INSERT INTO sessions (token, admin_id, username, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
        (token, row["id"], row["username"], expires_at, now_s * 1000),
    )
    db.commit()

    resp = make_response(jsonify({"authenticated": True, "username": row["username"]}))
    resp.set_cookie(
        SESSION_COOKIE_NAME,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="Lax",
        path="/",
    )
    return resp


@app.post("/api/auth/logout")
def api_auth_logout():
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        db = get_db()
        db.execute("DELETE FROM sessions WHERE token = ?", (token,))
        db.commit()
    resp = make_response(jsonify({"authenticated": False}))
    resp.delete_cookie(SESSION_COOKIE_NAME, path="/")
    return resp


@app.post("/api/auth/change-password")
@require_admin
def api_change_password():
    data = request.get_json(silent=True) or {}
    current_pw = str(data.get("currentPassword", ""))
    new_pw = str(data.get("newPassword", ""))

    if len(new_pw) < 6:
        return jsonify({"error": "New password must be at least 6 characters long."}), 400

    db = get_db()
    row = db.execute("SELECT id, password_hash FROM admins WHERE id = ?", (g.admin["id"],)).fetchone()
    if row is None or not check_password_hash(row["password_hash"], current_pw):
        return jsonify({"error": "Current password is incorrect."}), 401

    db.execute(
        "UPDATE admins SET password_hash = ? WHERE id = ?",
        (generate_password_hash(new_pw), g.admin["id"]),
    )
    # Revoke all other sessions for security
    db.execute(
        "DELETE FROM sessions WHERE admin_id = ? AND token != ?",
        (g.admin["id"], g.admin["token"]),
    )
    db.commit()
    return jsonify({"ok": True, "message": "Admin password updated successfully."})


# ---------------------------------------------------------------------------
# Public Read Endpoints (Students & Admin)
# ---------------------------------------------------------------------------
@app.get("/api/data")
def api_get_data():
    db = get_db()
    sections = [
        serialize_section(r)
        for r in db.execute("SELECT * FROM sections ORDER BY created_at ASC").fetchall()
    ]
    subsections = [
        serialize_subsection(r)
        for r in db.execute("SELECT * FROM subsections ORDER BY created_at ASC").fetchall()
    ]
    notes = [
        serialize_note(r)
        for r in db.execute("SELECT * FROM notes ORDER BY created_at DESC").fetchall()
    ]
    return jsonify({"sections": sections, "subsections": subsections, "notes": notes})


@app.get("/api/notes/<note_id>/file")
def api_get_note_file(note_id: str):
    db = get_db()
    row = db.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    if row is None:
        return jsonify({"error": "Note not found."}), 404

    download = request.args.get("download") in ("1", "true", "yes")
    stored_name = row["stored_name"] or ""
    file_name = row["file_name"] or f"{row['title']}.md"

    if not stored_name:
        # Written markdown note — stream content on download
        body_bytes = (row["body"] or "").encode("utf-8")
        if not file_name.lower().endswith(".md"):
            safe_title = secure_filename(row["title"]) or "note"
            file_name = f"{safe_title}.md"
        resp = Response(body_bytes, mimetype="text/markdown; charset=utf-8")
        if download:
            resp.headers["Content-Disposition"] = f'attachment; filename="{file_name}"'
        return resp

    file_path = (UPLOAD_DIR / stored_name).resolve()
    if file_path.parent != UPLOAD_DIR.resolve() or not file_path.is_file():
        return jsonify({"error": "Stored file not found on server."}), 404

    ext = get_ext(file_name)
    mime = row["mime_type"] or mimetypes.guess_type(file_name)[0] or "application/octet-stream"
    # Prevent stored XSS: never serve HTML/SVG inline
    force_download = download or ext not in INLINE_SAFE_EXTS

    return send_file(
        file_path,
        mimetype=mime,
        as_attachment=force_download,
        download_name=file_name,
    )


# ---------------------------------------------------------------------------
# Admin-Only Sections CRUD
# ---------------------------------------------------------------------------
@app.post("/api/sections")
@require_admin
def api_create_section():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Section name is required."}), 400
    sec_id = uid("sec")
    now_ms = int(time.time() * 1000)
    code = str(data.get("code", "")).strip()[:32]
    semester = str(data.get("semester", "")).strip()[:32]
    emoji = str(data.get("emoji", "📘")).strip()[:8] or "📘"

    db = get_db()
    db.execute(
        "INSERT INTO sections (id, name, code, semester, emoji, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (sec_id, name, code, semester, emoji, now_ms),
    )
    db.commit()
    row = db.execute("SELECT * FROM sections WHERE id = ?", (sec_id,)).fetchone()
    return jsonify(serialize_section(row)), 201


@app.put("/api/sections/<sec_id>")
@require_admin
def api_update_section(sec_id: str):
    db = get_db()
    existing = db.execute("SELECT * FROM sections WHERE id = ?", (sec_id,)).fetchone()
    if existing is None:
        return jsonify({"error": "Section not found."}), 404
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", existing["name"])).strip()
    if not name:
        return jsonify({"error": "Section name is required."}), 400
    code = str(data.get("code", existing["code"])).strip()[:32]
    semester = str(data.get("semester", existing["semester"])).strip()[:32]
    emoji = str(data.get("emoji", existing["emoji"])).strip()[:8] or "📘"

    db.execute(
        "UPDATE sections SET name = ?, code = ?, semester = ?, emoji = ? WHERE id = ?",
        (name, code, semester, emoji, sec_id),
    )
    db.commit()
    row = db.execute("SELECT * FROM sections WHERE id = ?", (sec_id,)).fetchone()
    return jsonify(serialize_section(row))


@app.delete("/api/sections/<sec_id>")
@require_admin
def api_delete_section(sec_id: str):
    db = get_db()
    stored_files = db.execute(
        "SELECT stored_name FROM notes WHERE section_id = ? AND stored_name != ''",
        (sec_id,),
    ).fetchall()
    cur = db.execute("DELETE FROM sections WHERE id = ?", (sec_id,))
    if cur.rowcount == 0:
        return jsonify({"error": "Section not found."}), 404
    db.commit()
    for r in stored_files:
        remove_stored_file(r["stored_name"])
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Admin-Only Subsections CRUD
# ---------------------------------------------------------------------------
@app.post("/api/subsections")
@require_admin
def api_create_subsection():
    data = request.get_json(silent=True) or {}
    section_id = str(data.get("sectionId", "")).strip()
    name = str(data.get("name", "")).strip()
    description = str(data.get("description", "")).strip()[:240]

    if not section_id or not name:
        return jsonify({"error": "Parent section and subsection name are required."}), 400

    db = get_db()
    if db.execute("SELECT 1 FROM sections WHERE id = ?", (section_id,)).fetchone() is None:
        return jsonify({"error": "Parent section not found."}), 404

    sub_id = uid("sub")
    now_ms = int(time.time() * 1000)
    db.execute(
        "INSERT INTO subsections (id, section_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)",
        (sub_id, section_id, name, description, now_ms),
    )
    db.commit()
    row = db.execute("SELECT * FROM subsections WHERE id = ?", (sub_id,)).fetchone()
    return jsonify(serialize_subsection(row)), 201


@app.put("/api/subsections/<sub_id>")
@require_admin
def api_update_subsection(sub_id: str):
    db = get_db()
    existing = db.execute("SELECT * FROM subsections WHERE id = ?", (sub_id,)).fetchone()
    if existing is None:
        return jsonify({"error": "Subsection not found."}), 404
    data = request.get_json(silent=True) or {}
    section_id = str(data.get("sectionId", existing["section_id"])).strip()
    name = str(data.get("name", existing["name"])).strip()
    description = str(data.get("description", existing["description"])).strip()[:240]
    if not name:
        return jsonify({"error": "Subsection name is required."}), 400
    if db.execute("SELECT 1 FROM sections WHERE id = ?", (section_id,)).fetchone() is None:
        return jsonify({"error": "Parent section not found."}), 404

    db.execute(
        "UPDATE subsections SET section_id = ?, name = ?, description = ? WHERE id = ?",
        (section_id, name, description, sub_id),
    )
    db.commit()
    row = db.execute("SELECT * FROM subsections WHERE id = ?", (sub_id,)).fetchone()
    return jsonify(serialize_subsection(row))


@app.delete("/api/subsections/<sub_id>")
@require_admin
def api_delete_subsection(sub_id: str):
    db = get_db()
    cur = db.execute("DELETE FROM subsections WHERE id = ?", (sub_id,))
    if cur.rowcount == 0:
        return jsonify({"error": "Subsection not found."}), 404
    db.commit()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Admin-Only Notes CRUD & File Upload
# ---------------------------------------------------------------------------
@app.post("/api/notes/upload")
@require_admin
def api_upload_notes():
    section_id = str(request.form.get("sectionId", "")).strip()
    subsection_id = str(request.form.get("subsectionId", "")).strip() or None
    custom_title = str(request.form.get("title", "")).strip()
    description = str(request.form.get("description", "")).strip()[:400]
    tags = parse_tags(request.form.get("tags", ""))

    files = request.files.getlist("files")
    if not files or all(not f.filename for f in files):
        return jsonify({"error": "Please select at least one file to upload."}), 400

    db = get_db()
    if db.execute("SELECT 1 FROM sections WHERE id = ?", (section_id,)).fetchone() is None:
        return jsonify({"error": "Selected section does not exist."}), 404
    if subsection_id and db.execute("SELECT 1 FROM subsections WHERE id = ?", (subsection_id,)).fetchone() is None:
        subsection_id = None

    created_notes: list[dict[str, Any]] = []
    valid_files = [f for f in files if f and f.filename]
    single_file = len(valid_files) == 1

    for file_storage in valid_files:
        original_name = os.path.basename(file_storage.filename)
        safe_name = secure_filename(original_name) or f"note-{uuid.uuid4().hex[:8]}"
        stored_name = f"{uuid.uuid4().hex}_{safe_name}"
        dest_path = (UPLOAD_DIR / stored_name).resolve()
        if dest_path.parent != UPLOAD_DIR.resolve():
            continue

        file_storage.save(dest_path)
        size = dest_path.stat().st_size
        mime_type = file_storage.mimetype or mimetypes.guess_type(original_name)[0] or "application/octet-stream"
        note_type = classify_file(original_name, mime_type)

        # Extract searchable text for small text/markdown/code uploads
        body = ""
        if note_type in ("code", "note") and size <= 250 * 1024:
            try:
                body = dest_path.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                body = ""

        base_title = os.path.splitext(original_name)[0]
        title = custom_title if (single_file and custom_title) else base_title
        note_id = uid("note")
        now_ms = int(time.time() * 1000)

        db.execute(
            """
            INSERT INTO notes (
                id, title, description, section_id, subsection_id, type,
                file_name, stored_name, mime_type, size, tags_json, pinned, body, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (
                note_id, title, description, section_id, subsection_id, note_type,
                original_name, stored_name, mime_type, size, json.dumps(tags), body, now_ms,
            ),
        )
        row = db.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
        created_notes.append(serialize_note(row))

    db.commit()
    return jsonify({"notes": created_notes}), 201


@app.post("/api/notes/text")
@require_admin
def api_create_text_note():
    data = request.get_json(silent=True) or {}
    section_id = str(data.get("sectionId", "")).strip()
    subsection_id = str(data.get("subsectionId", "")).strip() or None
    title = str(data.get("title", "")).strip()
    description = str(data.get("description", "")).strip()[:400]
    body = str(data.get("body", "")).strip()
    tags = parse_tags(data.get("tags", []))

    if not section_id or not title or not body:
        return jsonify({"error": "Section, title, and note content are required."}), 400

    db = get_db()
    if db.execute("SELECT 1 FROM sections WHERE id = ?", (section_id,)).fetchone() is None:
        return jsonify({"error": "Selected section does not exist."}), 404
    if subsection_id and db.execute("SELECT 1 FROM subsections WHERE id = ?", (subsection_id,)).fetchone() is None:
        subsection_id = None

    note_id = uid("note")
    slug = secure_filename(title.lower()) or "note"
    file_name = f"{slug}.md"
    size = len(body.encode("utf-8"))
    now_ms = int(time.time() * 1000)

    db.execute(
        """
        INSERT INTO notes (
            id, title, description, section_id, subsection_id, type,
            file_name, stored_name, mime_type, size, tags_json, pinned, body, created_at
        ) VALUES (?, ?, ?, ?, ?, 'note', ?, '', 'text/markdown', ?, ?, 0, ?, ?)
        """,
        (note_id, title, description, section_id, subsection_id, file_name, size, json.dumps(tags), body, now_ms),
    )
    db.commit()
    row = db.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    return jsonify(serialize_note(row)), 201


@app.put("/api/notes/<note_id>")
@require_admin
def api_update_note(note_id: str):
    db = get_db()
    existing = db.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    if existing is None:
        return jsonify({"error": "Note not found."}), 404

    data = request.get_json(silent=True) or {}
    title = str(data.get("title", existing["title"])).strip() or existing["title"]
    description = str(data.get("description", existing["description"])).strip()[:400]
    section_id = str(data.get("sectionId", existing["section_id"])).strip()
    subsection_id = str(data.get("subsectionId", existing["subsection_id"] or "")).strip() or None
    tags = parse_tags(data.get("tags", json.loads(existing["tags_json"] or "[]")))

    if db.execute("SELECT 1 FROM sections WHERE id = ?", (section_id,)).fetchone() is None:
        return jsonify({"error": "Target section does not exist."}), 404
    if subsection_id and db.execute("SELECT 1 FROM subsections WHERE id = ?", (subsection_id,)).fetchone() is None:
        subsection_id = None

    body = existing["body"]
    size = existing["size"]
    if existing["type"] == "note" and not existing["stored_name"] and "body" in data:
        body = str(data.get("body", ""))
        size = len(body.encode("utf-8"))

    db.execute(
        """
        UPDATE notes
        SET title = ?, description = ?, section_id = ?, subsection_id = ?,
            tags_json = ?, body = ?, size = ?
        WHERE id = ?
        """,
        (title, description, section_id, subsection_id, json.dumps(tags), body, size, note_id),
    )
    db.commit()
    row = db.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    return jsonify(serialize_note(row))


@app.patch("/api/notes/<note_id>/pin")
@require_admin
def api_toggle_pin(note_id: str):
    db = get_db()
    existing = db.execute("SELECT pinned FROM notes WHERE id = ?", (note_id,)).fetchone()
    if existing is None:
        return jsonify({"error": "Note not found."}), 404
    new_val = 0 if existing["pinned"] else 1
    db.execute("UPDATE notes SET pinned = ? WHERE id = ?", (new_val, note_id))
    db.commit()
    return jsonify({"id": note_id, "pinned": bool(new_val)})


@app.delete("/api/notes/<note_id>")
@require_admin
def api_delete_note(note_id: str):
    db = get_db()
    existing = db.execute("SELECT stored_name FROM notes WHERE id = ?", (note_id,)).fetchone()
    if existing is None:
        return jsonify({"error": "Note not found."}), 404
    db.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    db.commit()
    remove_stored_file(existing["stored_name"] or "")
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Admin-Only Backup & Clear Vault
# ---------------------------------------------------------------------------
@app.get("/api/backup/export")
@require_admin
def api_export_backup():
    db = get_db()
    payload = {
        "app": "MultiverseNotes",
        "version": 2,
        "exportedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "sections": [serialize_section(r) for r in db.execute("SELECT * FROM sections").fetchall()],
        "subsections": [serialize_subsection(r) for r in db.execute("SELECT * FROM subsections").fetchall()],
        "notes": [serialize_note(r) for r in db.execute("SELECT * FROM notes").fetchall()],
    }
    resp = Response(
        json.dumps(payload, indent=2),
        mimetype="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="multiverse-notes-backup-{time.strftime("%Y-%m-%d")}.json"'
        },
    )
    return resp


@app.post("/api/backup/import")
@require_admin
def api_import_backup():
    data = request.get_json(silent=True) or {}
    sections = data.get("sections")
    subsections = data.get("subsections", [])
    notes = data.get("notes")

    if not isinstance(sections, list) or not isinstance(notes, list):
        return jsonify({"error": "Invalid backup JSON format."}), 400

    db = get_db()
    now_ms = int(time.time() * 1000)

    for s in sections:
        if not s.get("id") or not s.get("name"):
            continue
        db.execute(
            """
            INSERT OR REPLACE INTO sections (id, name, code, semester, emoji, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                str(s["id"]),
                str(s["name"]),
                str(s.get("code", "")),
                str(s.get("semester", "")),
                str(s.get("emoji", "📘")),
                int(s.get("createdAt") or now_ms),
            ),
        )

    for sub in subsections:
        if not sub.get("id") or not sub.get("sectionId") or not sub.get("name"):
            continue
        db.execute(
            """
            INSERT OR REPLACE INTO subsections (id, section_id, name, description, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                str(sub["id"]),
                str(sub["sectionId"]),
                str(sub["name"]),
                str(sub.get("description", "")),
                int(sub.get("createdAt") or now_ms),
            ),
        )

    for n in notes:
        if not n.get("id") or not n.get("sectionId") or not n.get("title"):
            continue
        existing = db.execute("SELECT stored_name FROM notes WHERE id = ?", (str(n["id"]),)).fetchone()
        stored_name = existing["stored_name"] if existing else ""
        db.execute(
            """
            INSERT OR REPLACE INTO notes (
                id, title, description, section_id, subsection_id, type,
                file_name, stored_name, mime_type, size, tags_json, pinned, body, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(n["id"]),
                str(n["title"]),
                str(n.get("description", "")),
                str(n["sectionId"]),
                str(n["subsectionId"]) if n.get("subsectionId") else None,
                str(n.get("type", "note")),
                str(n.get("fileName", "")),
                stored_name,
                str(n.get("mimeType", "text/markdown")),
                int(n.get("size") or 0),
                json.dumps(parse_tags(n.get("tags", []))),
                1 if n.get("pinned") else 0,
                str(n.get("body", "")),
                int(n.get("createdAt") or now_ms),
            ),
        )

    db.commit()
    return jsonify({"ok": True})


@app.post("/api/vault/clear")
@require_admin
def api_clear_vault():
    db = get_db()
    stored_files = db.execute("SELECT stored_name FROM notes WHERE stored_name != ''").fetchall()
    db.execute("DELETE FROM notes")
    db.execute("DELETE FROM subsections")
    db.execute("DELETE FROM sections")
    db.commit()
    for r in stored_files:
        remove_stored_file(r["stored_name"])
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Static Frontend Serving
# ---------------------------------------------------------------------------
@app.get("/")
def serve_index():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/styles/<path:filename>")
def serve_styles(filename: str):
    return send_from_directory(BASE_DIR / "styles", filename)


@app.get("/js/<path:filename>")
def serve_js(filename: str):
    return send_from_directory(BASE_DIR / "js", filename)


@app.get("/favicon.ico")
def serve_favicon():
    return Response(status=204)


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------
init_db()

if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "5000"))
    print("=" * 60)
    print("  MULTIVERSE NOTES — Python Vault Server")
    print(f"  URL:            http://{host}:{port}")
    print(f"  Default Admin:  username = {DEFAULT_ADMIN_USER}")
    print("  (Change password anytime inside the Admin menu,")
    print("   or set ADMIN_USERNAME / ADMIN_PASSWORD env vars.)")
    print("=" * 60)
    app.run(host=host, port=port, debug=False)
