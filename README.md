# Multiverse Notes — Marvel College Notes Vault (Python + Flask)

A Marvel-themed college notes portal powered by a **Python Flask + SQLite** backend with **Admin Login** protection.

## Roles
- **Student / Viewer Mode (no login required):** Browse subjects & subsections, search/filter/sort, switch Marvel character themes, preview PDFs/images/notes, and download files.
- **Admin Mode (login required):** Upload files, write quick Markdown notes, create/edit/delete sections & subsections, edit/move/pin/delete notes, export/import backups, clear vault, and change the admin password.

## How to Run
```bash
pip install -r requirements.txt
python app.py
```
Then open: `http://127.0.0.1:5000`

## Default Admin Login
- **Username:** `admin`
- **Password:** `admin123`

> Change the password right after logging in via the **Admin** menu in the top-right corner, or set `ADMIN_USERNAME` and `ADMIN_PASSWORD` environment variables before starting the server for the first time.

## Data Storage
- SQLite database: `data/vault.db`
- Uploaded files: `data/uploads/`
