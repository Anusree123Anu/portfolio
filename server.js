const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 8000;
const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, "resume-details.json");

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".pdf": "application/pdf"
};

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });
  response.end(body);
}

async function readStoredResumeDetails() {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;

  if (token && owner && repo) {
    try {
      const branch = process.env.GITHUB_BRANCH || "main";
      const response = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/resume-details.json?ref=${encodeURIComponent(branch)}`,
        { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "Portfolio-Backend" } }
      );
      if (response.ok) {
        const payload = await response.json();
        const content = Buffer.from(payload.content || "", "base64").toString("utf8");
        return JSON.parse(content);
      }
    } catch {}
  }

  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return { technicalSkills: "", projects: [], certifications: [], workExperience: [], education: [] };
  }
}

async function writeStoredResumeDetails(details) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(details, null, 2), "utf8");

  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  if (!token || !owner || !repo) return;

  const branch = process.env.GITHUB_BRANCH || "main";
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/resume-details.json`;
  let sha;

  try {
    const currentResponse = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "Portfolio-Backend" }
    });
    if (currentResponse.ok) sha = (await currentResponse.json()).sha;

    await fetch(apiUrl, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "Portfolio-Backend" },
      body: JSON.stringify({
        message: "Update resume details",
        content: Buffer.from(JSON.stringify(details, null, 2), "utf8").toString("base64"),
        branch,
        ...(sha ? { sha } : {})
      })
    });
  } catch {}
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    });
    response.end();
    return;
  }

  if (url.pathname === "/api/resume-details" && request.method === "GET") {
    readStoredResumeDetails().then(details => sendJson(response, 200, details));
    return;
  }

  if (url.pathname === "/api/resume-details" && request.method === "POST") {
    let body = "";

    request.on("data", chunk => {
      body += chunk;
      if (body.length > 1000000) {
        request.destroy();
      }
    });

    request.on("end", async () => {
      try {
        const payload = JSON.parse(body || "{}");
        const existing = await readStoredResumeDetails();

        const incomingSkills = String(payload.technicalSkills || "").trim();
        const combinedSkills = [...new Set(
          [existing.technicalSkills, incomingSkills]
            .filter(Boolean)
            .flatMap((value) => String(value).split(/[,;\n]+/))
            .map((value) => value.trim())
            .filter(Boolean)
        )].join(", ");

        const mergeUniqueEntries = (existingEntries, incomingEntries) => {
          const combined = [...(Array.isArray(existingEntries) ? existingEntries : []), ...(Array.isArray(incomingEntries) ? incomingEntries : [])];
          return combined
            .filter((entry) => entry && typeof entry === "object" && Object.values(entry).some((value) => String(value || "").trim()))
            .filter((entry, index, entries) =>
              entries.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(entry)) === index
            );
        };

        const details = {
          technicalSkills: combinedSkills,
          projects: mergeUniqueEntries(existing.projects, payload.projects),
          certifications: mergeUniqueEntries(existing.certifications, payload.certifications),
          workExperience: mergeUniqueEntries(existing.workExperience, payload.workExperience),
          education: mergeUniqueEntries(existing.education, payload.education)
        };

        await writeStoredResumeDetails(details);
        sendJson(response, 200, { success: true, details });
      } catch {
        sendJson(response, 400, { error: "Invalid JSON" });
      }
    });
    return;
  }

  if (url.pathname === "/api/contact" && request.method === "POST") {
    let body = "";

    request.on("data", chunk => {
      body += chunk;
      if (body.length > 100000) request.destroy();
    });

    request.on("end", async () => {
      try {
        const payload = JSON.parse(body || "{}");
        const name = String(payload.name || "Website Visitor").trim();
        const subject = String(payload.subject || "Portfolio contact message").trim();
        const message = String(payload.message || "").trim();

        if (!message) {
          sendJson(response, 400, { error: "Message is required" });
          return;
        }

        const recipient = process.env.CONTACT_TO || "anusreekarottel@gmail.com";

        if (process.env.RESEND_API_KEY) {
          const emailResponse = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              from: process.env.CONTACT_FROM || "Portfolio Contact <onboarding@resend.dev>",
              to: [recipient],
              subject: `${subject} — ${name}`,
              text: `Name: ${name}\nSubject: ${subject}\n\nMessage:\n${message}`
            })
          });

          if (!emailResponse.ok) {
            const errorText = await emailResponse.text();
            sendJson(response, 502, { error: "Email provider rejected the message", details: errorText });
            return;
          }

          sendJson(response, 200, { success: true });
          return;
        }

        const formspreeResponse = await fetch(process.env.FORMSPREE_ENDPOINT || "https://formspree.io/f/mbglrgkz", {
          method: "POST",
          headers: {
            "Accept": "application/json",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ name, subject, message, recipient })
        });

        if (!formspreeResponse.ok) {
          sendJson(response, 502, { error: "Email delivery service rejected the message" });
          return;
        }

        sendJson(response, 200, { success: true });
      } catch (error) {
        sendJson(response, 400, { error: "Invalid contact submission" });
      }
    });
    return;
  }

  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Method not allowed" });
    return;
  }

  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.resolve(ROOT, `.${requestedPath}`);

  if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${path.sep}`)) {
    sendJson(response, 403, { error: "Forbidden" });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Content-Length": content.length
    });
    response.end(content);
  });
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    http.get(`http://127.0.0.1:${PORT}/api/resume-details`, (response) => {
      if (response.statusCode === 200) {
        console.log(`Portfolio server is already running at http://localhost:${PORT}`);
        process.exit(0);
        return;
      }

      console.error(`Port ${PORT} is already in use by another application. Set PORT to another value.`);
      process.exit(1);
    }).on("error", () => {
      console.error(`Port ${PORT} is already in use by another application. Set PORT to another value.`);
      process.exit(1);
    });
    return;
  }

  console.error("Server startup failed:", error);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`Portfolio server running at http://localhost:${PORT}`);
});
