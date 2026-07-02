const http = require("http");
const fs = require("fs");
const path = require("path");

loadEnvFile(path.join(__dirname, ".env"));

const rootDir = __dirname;
const defaultPort = Number(process.env.PORT || 5173);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

function getConfigDir() {
  return process.env.OUTREACH_CONFIG_DIR || rootDir;
}

function getConfigPath() {
  return path.join(getConfigDir(), "settings.json");
}

function defaultSettings() {
  return {
    mailboxValidatorApiKey: process.env.MAILBOXVALIDATOR_API_KEY || "",
    aiProvider: process.env.AI_PROVIDER || "openai",
    aiApiKey: process.env.OPENAI_API_KEY || "",
    aiBaseUrl: process.env.AI_BASE_URL || "https://api.openai.com/v1",
    aiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  };
}

function loadSettings() {
  const defaults = defaultSettings();
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) return defaults;

  try {
    return { ...defaults, ...JSON.parse(fs.readFileSync(configPath, "utf8")) };
  } catch {
    return defaults;
  }
}

function saveSettings(settings) {
  const configDir = getConfigDir();
  fs.mkdirSync(configDir, { recursive: true });
  const existing = loadSettings();
  const clean = {
    mailboxValidatorApiKey: settings.mailboxValidatorApiKey == null ? existing.mailboxValidatorApiKey : String(settings.mailboxValidatorApiKey || "").trim(),
    aiProvider: settings.aiProvider == null ? existing.aiProvider : String(settings.aiProvider || "openai").trim(),
    aiApiKey: settings.aiApiKey == null ? existing.aiApiKey : String(settings.aiApiKey || "").trim(),
    aiBaseUrl: settings.aiBaseUrl == null ? existing.aiBaseUrl : String(settings.aiBaseUrl || "").trim().replace(/\/+$/, ""),
    aiModel: settings.aiModel == null ? existing.aiModel : String(settings.aiModel || "").trim(),
  };
  fs.writeFileSync(getConfigPath(), JSON.stringify(clean, null, 2));
  return clean;
}

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);

      if (req.method === "GET" && url.pathname === "/api/settings") {
        const settings = loadSettings();
        return sendJson(res, 200, maskSettings(settings));
      }

      if (req.method === "POST" && url.pathname === "/api/settings") {
        const body = await readJson(req);
        const saved = saveSettings(body);
        return sendJson(res, 200, maskSettings(saved));
      }

      if (req.method === "GET" && url.pathname === "/api/config") {
        const settings = loadSettings();
        return sendJson(res, 200, {
          mailboxValidatorConfigured: Boolean(settings.mailboxValidatorApiKey),
          aiConfigured: Boolean(settings.aiApiKey),
          aiProvider: settings.aiProvider,
          aiModel: settings.aiModel,
          configPath: getConfigPath(),
        });
      }

      if (req.method === "POST" && url.pathname === "/api/verify-emails") {
        return handleVerifyEmails(req, res);
      }

      if (req.method === "POST" && url.pathname === "/api/generate-email") {
        return handleGenerateEmail(req, res);
      }

      if (req.method !== "GET") {
        return sendJson(res, 405, { error: "Method not allowed" });
      }

      return serveStatic(url.pathname, res);
    } catch (error) {
      return sendJson(res, 500, { error: error.message || "Server error" });
    }
  });
}

function startServer(options = {}) {
  if (options.configDir) process.env.OUTREACH_CONFIG_DIR = options.configDir;
  const port = Number(options.port ?? defaultPort);
  const server = createServer();
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => {
      const address = server.address();
      const actualPort = typeof address === "object" ? address.port : port;
      console.log(`Outreach Desk running at http://localhost:${actualPort}`);
      resolve({ server, port: actualPort, url: `http://localhost:${actualPort}` });
    });
  });
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

async function handleVerifyEmails(req, res) {
  const settings = loadSettings();
  if (!settings.mailboxValidatorApiKey) {
    return sendJson(res, 400, {
      error: "请先在设置里填写 MailboxValidator API Key",
    });
  }

  const body = await readJson(req);
  const emails = uniqueEmails(body.emails || []);

  if (!emails.length) {
    return sendJson(res, 400, { error: "No emails provided" });
  }

  const results = [];
  for (const email of emails.slice(0, 50)) {
    results.push(await verifyWithMailboxValidator(email, settings.mailboxValidatorApiKey));
  }

  return sendJson(res, 200, { results });
}

async function handleGenerateEmail(req, res) {
  const settings = loadSettings();
  if (!settings.aiApiKey) {
    return sendJson(res, 400, {
      error: "请先在设置里填写 AI 邮件生成 API Key",
    });
  }

  const body = await readJson(req);
  const prompt = buildSalesEmailPrompt(body);

  const response = await fetch(`${settings.aiBaseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.aiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: settings.aiModel,
      messages: [
        {
          role: "system",
          content: "You write concise, compliant B2B cold outreach emails. Return JSON only.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      temperature: 0.7,
      response_format: { type: "json_object" },
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    return sendJson(res, response.status, {
      error: data.error?.message || `${settings.aiProvider} request failed`,
    });
  }

  const text = data.choices?.[0]?.message?.content || "";
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { subject: "Introductory supplier option", body: text };
  }

  return sendJson(res, 200, parsed);
}

async function verifyWithMailboxValidator(email, apiKey) {
  const url = new URL("https://api.mailboxvalidator.com/v2/validation/single");
  url.searchParams.set("key", apiKey);
  url.searchParams.set("email", email);
  url.searchParams.set("format", "json");

  try {
    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || data.error) {
      return {
        email,
        status: "risky",
        label: "API 异常",
        reasons: [data.error?.error_message || `MailboxValidator HTTP ${response.status}`],
        raw: data,
      };
    }

    return normalizeMailboxValidatorResult(email, data);
  } catch (error) {
    return {
      email,
      status: "risky",
      label: "API 异常",
      reasons: [error.message || "MailboxValidator request failed"],
    };
  }
}

function normalizeMailboxValidatorResult(email, data) {
  const reasons = [];
  const score = Number(data.mailboxvalidator_score || 0);

  if (data.is_syntax === false) reasons.push("语法无效");
  if (data.is_domain === false) reasons.push("域名 MX 无效");
  if (data.is_smtp === false) reasons.push("SMTP 不响应");
  if (data.is_verified === false) reasons.push("收件箱未确认存在");
  if (data.is_disposable === true) reasons.push("一次性邮箱");
  if (data.is_role === true) reasons.push("角色邮箱");
  if (data.is_free === true) reasons.push("免费邮箱");
  if (data.is_catchall === true) reasons.push("Catch-all 域名");
  if (data.is_high_risk === true) reasons.push("高风险邮箱");
  if (data.is_server_down === true) reasons.push("邮件服务器无响应");
  if (score) reasons.push(`评分 ${score}`);

  let status = "invalid";
  let label = "无效";

  if (data.status === true && data.is_verified !== false && data.is_disposable !== true && score > 0.7) {
    status = data.is_role === true || data.is_free === true || data.is_catchall === true ? "risky" : "valid";
    label = status === "valid" ? "可发送" : "需复核";
  } else if (data.status === true || score > 0.4) {
    status = "risky";
    label = "需复核";
  }

  return {
    email: data.email_address || email,
    status,
    label,
    reasons: reasons.length ? reasons : ["MailboxValidator 验证通过"],
    raw: {
      score,
      credits_available: data.credits_available,
      is_verified: data.is_verified,
      is_domain: data.is_domain,
      is_smtp: data.is_smtp,
      status: data.status,
    },
  };
}

function buildSalesEmailPrompt(body) {
  const lead = body.lead || {};
  const product = body.product || "our products";
  const value = body.value || "stable quality, responsive service, and flexible supply options";
  const tone = body.tone || "简洁专业";

  return `Write a concise, compliant cold outreach email in English.

Rules:
- Do not claim an existing relationship.
- Do not overpromise.
- Keep it under 140 words.
- Include a polite opt-out line.
- Return JSON only: {"subject":"...","body":"..."}.

Lead:
- Company: ${lead.company || ""}
- Contact name: ${lead.name || ""}
- Title: ${lead.title || ""}
- Region: ${lead.region || ""}
- Website: ${lead.website || ""}
- Source/notes: ${lead.notes || ""}

Offer:
- Product/service: ${product}
- Value points: ${value}
- Tone: ${tone}`;
}

function maskSettings(settings) {
  return {
    mailboxValidatorConfigured: Boolean(settings.mailboxValidatorApiKey),
    mailboxValidatorApiKey: settings.mailboxValidatorApiKey ? "********" : "",
    aiProvider: settings.aiProvider,
    aiConfigured: Boolean(settings.aiApiKey),
    aiApiKey: settings.aiApiKey ? "********" : "",
    aiBaseUrl: settings.aiBaseUrl,
    aiModel: settings.aiModel,
    configPath: getConfigPath(),
  };
}

function serveStatic(requestPath, res) {
  const cleanPath = decodeURIComponent(requestPath.split("?")[0]);
  const target = cleanPath === "/" ? "/index.html" : cleanPath;
  const filePath = path.resolve(rootDir, `.${target}`);

  if (!filePath.startsWith(rootDir)) {
    return sendJson(res, 403, { error: "Forbidden" });
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      return sendJson(res, 404, { error: "Not found" });
    }
    res.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream" });
    res.end(content);
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        req.destroy();
        reject(new Error("Request body too large"));
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function uniqueEmails(values) {
  return [...new Set(values.map((value) => String(value || "").trim().toLowerCase()).filter(Boolean))];
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
}

module.exports = { createServer, startServer, loadSettings, saveSettings };
