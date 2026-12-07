const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const root = __dirname;
const port = Number(process.env.PORT || 3000);
const databasePath = path.join(root, "dev.db");

const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg"
};

function sendJson(response, statusCode, payload) {
    response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(payload));
}

function allowLocalLiveServerOrigin(request, response) {
    const origin = request.headers.origin;
    if (!origin) {
        return true;
    }

    let parsedOrigin;
    try {
        parsedOrigin = new URL(origin);
    } catch {
        return false;
    }

    const isLocalHost = parsedOrigin.hostname === "localhost" ||
        parsedOrigin.hostname === "127.0.0.1" ||
        parsedOrigin.hostname === "[::1]";
    if (!isLocalHost || !/^https?:$/.test(parsedOrigin.protocol)) {
        return false;
    }

    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    return true;
}

function readJson(request) {
    return new Promise((resolve, reject) => {
        let body = "";
        request.on("data", (chunk) => {
            body += chunk;
            if (body.length > 1_000_000) {
                reject(new Error("Request body is too large."));
                request.destroy();
            }
        });
        request.on("end", () => {
            try {
                resolve(JSON.parse(body || "{}"));
            } catch {
                reject(new Error("Invalid JSON."));
            }
        });
    });
}

function runDatabase(command, payload = null) {
    return new Promise((resolve, reject) => {
        const script = `
import json
import sqlite3
import sys
import uuid

database = r"""${databasePath}"""
payload = json.loads(sys.stdin.read())
connection = sqlite3.connect(database)
connection.row_factory = sqlite3.Row

if "${command}" == "create":
    question_id = str(uuid.uuid4())
    connection.execute(
        "INSERT INTO Question (id, courseName, prompt) VALUES (?, ?, ?)",
        (question_id, payload["courseName"], payload["prompt"]),
    )
    for option in payload["options"]:
        connection.execute(
            "INSERT INTO AnswerOption (id, questionId, text, isCorrect, position) VALUES (?, ?, ?, ?, ?)",
            (
                str(uuid.uuid4()),
                question_id,
                option["text"],
                1 if option["isCorrect"] else 0,
                option["position"],
            ),
        )
    connection.commit()
    print(json.dumps({"id": question_id}))
else:
    rows = connection.execute(
        "SELECT id, courseName, prompt, createdAt FROM Question ORDER BY createdAt DESC"
    ).fetchall()
    questions = []
    for row in rows:
        options = connection.execute(
            "SELECT id, text, isCorrect, position FROM AnswerOption WHERE questionId = ? ORDER BY position ASC",
            (row["id"],),
        ).fetchall()
        questions.append({
            "id": row["id"],
            "courseName": row["courseName"],
            "prompt": row["prompt"],
            "createdAt": row["createdAt"],
            "options": [
                {
                    "id": option["id"],
                    "text": option["text"],
                    "isCorrect": bool(option["isCorrect"]),
                    "position": option["position"],
                }
                for option in options
            ],
        })
    print(json.dumps(questions))

connection.close()
`;

        const input = payload ? JSON.stringify(payload) : "{}";
        const child = execFile("python", ["-c", script], { cwd: root }, (error, stdout, stderr) => {
            if (error) {
                reject(new Error(stderr || error.message));
                return;
            }
            try {
                resolve(JSON.parse(stdout));
            } catch {
                reject(new Error("Database command returned invalid data."));
            }
        });
        child.stdin.end(input);
    });
}

async function handleRequest(request, response) {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    if (url.pathname.startsWith("/api/")) {
        if (!allowLocalLiveServerOrigin(request, response)) {
            return sendJson(response, 403, { error: "Requests must come from a local origin." });
        }

        if (request.method === "OPTIONS") {
            response.writeHead(204, {
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
                "Access-Control-Max-Age": "600"
            });
            return response.end();
        }
    }

    if (url.pathname === "/api/questions" && request.method === "POST") {
        try {
            const { courseName, prompt, options } = await readJson(request);

            if (typeof courseName !== "string" || !courseName.trim()) {
                return sendJson(response, 400, { error: "Course name is required." });
            }
            if (typeof prompt !== "string" || !prompt.trim()) {
                return sendJson(response, 400, { error: "Question text is required." });
            }
            if (!Array.isArray(options) || options.length < 2 || options.length > 4) {
                return sendJson(response, 400, { error: "The first two answer options are required." });
            }
            if (options.some((option) =>
                !option ||
                typeof option.text !== "string" ||
                !option.text.trim() ||
                !Number.isInteger(option.position) ||
                option.position < 0 ||
                option.position > 3
            )) {
                return sendJson(response, 400, { error: "Each provided answer must have text." });
            }
            const positions = new Set(options.map((option) => option.position));
            if (positions.size !== options.length || !positions.has(0) || !positions.has(1)) {
                return sendJson(response, 400, { error: "The first two answer options are required." });
            }
            if (!options.some((option) => option.isCorrect === true)) {
                return sendJson(response, 400, { error: "Check at least one filled answer as correct." });
            }

            const question = await runDatabase("create", {
                courseName: courseName.trim(),
                prompt: prompt.trim(),
                options: options.map((option) => ({
                    text: option.text.trim(),
                    isCorrect: option.isCorrect === true,
                    position: option.position
                }))
            });

            return sendJson(response, 201, question);
        } catch (error) {
            console.error("Failed to submit question:", error);
            return sendJson(response, 500, { error: "Could not save the question." });
        }
    }

    if (url.pathname === "/api/questions" && request.method === "GET") {
        try {
            const questions = await runDatabase("read");
            return sendJson(response, 200, questions);
        } catch (error) {
            console.error("Failed to read questions:", error);
            return sendJson(response, 500, { error: "Could not load questions." });
        }
    }

    const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const filePath = path.resolve(root, "." + requestedPath);
    if (!filePath.startsWith(root + path.sep)) {
        response.writeHead(403);
        return response.end("Forbidden");
    }

    fs.stat(filePath, (error, stats) => {
        if (error || !stats.isFile()) {
            response.writeHead(404);
            return response.end("Not found");
        }

        response.writeHead(200, {
            "Content-Type": contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream"
        });
        fs.createReadStream(filePath).pipe(response);
    });
}

const server = http.createServer((request, response) => {
    handleRequest(request, response);
});

server.listen(port, () => {
    console.log(`Sherpa running at http://localhost:${port}`);
});

async function shutdown() {
    server.close();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
