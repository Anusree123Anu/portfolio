from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json

PORT = 8000
ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "resume-details.json"


class PortfolioServer(BaseHTTPRequestHandler):
    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?", 1)[0] == "/api/resume-details":
            if DATA_FILE.exists():
                try:
                    with DATA_FILE.open("r", encoding="utf-8") as file:
                        self.send_json(200, json.load(file))
                except (json.JSONDecodeError, OSError):
                    self.send_json(200, {})
            else:
                self.send_json(200, {})
            return

        relative_path = self.path.split("?", 1)[0].lstrip("/")
        if not relative_path:
            relative_path = "index.html"

        file_path = (ROOT / relative_path).resolve()
        if ROOT not in file_path.parents and file_path != ROOT:
            self.send_error(403)
            return

        if not file_path.is_file():
            self.send_error(404)
            return

        content_types = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".pdf": "application/pdf",
        }

        try:
            content = file_path.read_bytes()
        except OSError:
            self.send_error(404)
            return

        self.send_response(200)
        self.send_header("Content-Type", content_types.get(file_path.suffix.lower(), "application/octet-stream"))
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/resume-details":
            self.send_json(404, {"error": "Not found"})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(content_length).decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError):
            self.send_json(400, {"error": "Invalid JSON"})
            return

        allowed_fields = {
            "technicalSkills",
            "projects",
            "workExperience",
            "certifications",
            "education",
        }

        existing = {
            "technicalSkills": "",
            "projects": [],
            "workExperience": [],
            "certifications": [],
            "education": [],
        }
        if DATA_FILE.exists():
            try:
                with DATA_FILE.open("r", encoding="utf-8") as file:
                    stored = json.load(file)
                if isinstance(stored, dict):
                    existing["technicalSkills"] = str(stored.get("technicalSkills", "")).strip()
                    for field in ("projects", "workExperience", "certifications", "education"):
                        if isinstance(stored.get(field), list):
                            existing[field] = stored[field]
            except (json.JSONDecodeError, OSError):
                pass

        incoming_skills = str(payload.get("technicalSkills", "")).strip()
        skill_parts = [existing["technicalSkills"], incoming_skills]
        details = {
            "technicalSkills": ", ".join(part for part in skill_parts if part),
            "projects": existing["projects"] + (payload.get("projects") if isinstance(payload.get("projects"), list) else []),
            "workExperience": existing["workExperience"] + (payload.get("workExperience") if isinstance(payload.get("workExperience"), list) else []),
            "certifications": existing["certifications"] + (payload.get("certifications") if isinstance(payload.get("certifications"), list) else []),
            "education": existing["education"] + (payload.get("education") if isinstance(payload.get("education"), list) else []),
        }

        temporary_file = DATA_FILE.with_suffix(".tmp")
        try:
            with temporary_file.open("w", encoding="utf-8") as file:
                json.dump(details, file, ensure_ascii=False, indent=2)
            temporary_file.replace(DATA_FILE)
        except OSError:
            self.send_json(500, {"error": "Could not save details"})
            return

        self.send_json(200, {"success": True, "details": details})

    def log_message(self, format, *args):
        print("%s - %s" % (self.address_string(), format % args))


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), PortfolioServer)
    print(f"Portfolio server running at http://localhost:{PORT}")
    server.serve_forever()
