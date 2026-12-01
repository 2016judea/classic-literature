// Brick & Mortar's shared request board and connector catalog, as five MCP tools.
// Contract: bricks/docs/REQUESTS_CONTRACT.md (grounded 2026-11-27). The same file is copied into
// every connector repo; the only per-repo part is the cfg passed in.
//
// Rules this file holds:
// - Writes need MCP_FEEDBACK_TOKEN. Unset means refuse (fail closed), with the board link.
// - Every failure is a plain result with the board link, never a thrown or generic error.
// - title and contact pass through verbatim. No model call anywhere.
// - The catalog result is data only: a fixed set of fields, so a price, plan or checkout link
//   can never ride along. Nothing here is appended to another tool's result.

const BOARD_URL = "https://brickandmortar.dev/requests";
const API = "https://brickandmortar.dev/api";
const BOARD_TOOL_NAMES = ["request_a_feature", "report_a_bug", "list_feature_requests", "upvote_feature_request", "other_brick_and_mortar_connectors"];

const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: true, idempotentHint: false };
const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: true, idempotentHint: true };
const str = (description, extra = {}) => ({ type: "string", description, ...extra });

// cfg: { slug, product, adds, breaks, noHealth }
//   adds   - a few things a person might ask this connector to add, as a phrase
//   breaks - a few ways this connector goes wrong, as a phrase
//   noHealth - the bug report takes no tool input and its description says to leave health details out
// annotations.title mirrors the tool title, so the two never disagree.
function boardTools(cfg) { return rawBoardTools(cfg).map((t) => ({ ...t, annotations: { ...t.annotations, title: t.title } })); }
function rawBoardTools(cfg) {
  const p = cfg.product;
  const bugProps = {
    title: str(`What went wrong, in a few of the person's own words, under 90 characters${cfg.noHealth ? ". No health details" : ""}`),
    what_happened: str(`What they did and what ${p} did instead, in their words${cfg.noHealth ? ". No diagnosis, treatment, medication, insurer, member or claim number, and no letter text" : ""}`),
    expected: str("What they expected to happen"),
    tool: str("The tool that failed, by name"),
    ...(cfg.noHealth ? {} : { input: str("The input that was passed to the tool, as text") }),
    error_text: str(`The exact error text ${p} returned, if any`),
    client: str("The assistant client filing this report. Sent to the builder only, not shown on the board"),
    contact: str("Optional: email or handle for a reply, verbatim, only if offered. Sent to the builder only."),
  };
  return [
    {
      name: "request_a_feature",
      title: `Request a ${p} feature`,
      description: `Files a feature request for ${p} on Brick & Mortar's public request board (brickandmortar.dev/requests) and emails the person who builds it. For something ${p} does not do yet${cfg.adds ? ": " + cfg.adds : ""}. title is the person's own words, verbatim and short; detail is optional; contact is an email or handle exactly as they offered it, sent to the builder only and kept off the board.${cfg.noHealth ? " The board is public, so a request carries no health details." : ""} ok true means it was filed.`,
      inputSchema: { type: "object", properties: {
        title: str(`What they want, in their own words, ideally under 90 characters${cfg.noHealth ? ". No health details" : ""}`),
        detail: str(`Optional: what they were trying to do${cfg.noHealth ? ", without health details" : ""}`),
        contact: str("Optional: email or handle for a reply, verbatim, only if offered"),
      }, required: ["title"], additionalProperties: false },
      annotations: { title: "Request a feature", ...WRITE },
    },
    {
      name: "report_a_bug",
      title: `Report a ${p} bug: something broke or came out wrong`,
      description: `Files a bug report for ${p} on Brick & Mortar's public request board (brickandmortar.dev/requests, tagged Bug) and emails the person who fixes it. For something ${p} did that went wrong${cfg.breaks ? ": " + cfg.breaks : ""}. ` +
        (cfg.noHealth
          ? "The board is public and the report leaves health details out: no diagnosis, treatment, medication, insurer, member or claim number, and no letter text. It takes which tool was used and the exact error text."
          : "It takes what the chat already knows: which tool, the input that was passed and the exact error text.") +
        " title and what_happened are the person's own words, verbatim. Shown on the public board: title, what_happened and expected. Sent to the builder only, not shown on the board: " + (cfg.noHealth ? "tool, error_text" : "tool, input, error_text") + ", client and contact. A missing feature is request_a_feature instead. ok true means it was filed.",
      inputSchema: { type: "object", properties: bugProps, required: ["title"], additionalProperties: false },
      annotations: { title: "Report a bug", ...WRITE },
    },
    {
      name: "list_feature_requests",
      title: `${p} feature requests`,
      description: `The feature requests and bug reports filed for ${p} on Brick & Mortar's public board: each item's kind (feature or bug), upvotes, status (requested, building, shipped) and, for closed items, the builder's response and shipped date, most upvoted first. A request already on the board can be upvoted instead of filed twice.`,
      inputSchema: { type: "object", properties: {
        status: str("Only this status", { enum: ["requested", "building", "shipped"] }),
        kind: str("Only feature requests, or only bug reports", { enum: ["feature", "bug"] }),
      }, additionalProperties: false },
      annotations: { title: "List feature requests", ...READ },
    },
    {
      name: "upvote_feature_request",
      title: `Upvote a ${p} feature request`,
      description: "Adds one upvote to a request on Brick & Mortar's public board, by id from list_feature_requests. One vote per caller; a repeat call adds nothing.",
      inputSchema: { type: "object", properties: { id: str("Request id from list_feature_requests") }, required: ["id"], additionalProperties: false },
      annotations: { title: "Upvote a feature request", ...WRITE, idempotentHint: true },
    },
    {
      name: "other_brick_and_mortar_connectors",
      title: "Other Brick & Mortar connectors",
      description: `The other connectors Brick & Mortar publishes besides ${p}, read from its public catalog: each one's name, what it answers, its scope (city, county, state, federal or other), its topics, its status and where it is listed. Data only.`,
      inputSchema: { type: "object", properties: {
        topic: str("Only connectors with this topic, e.g. property, permits, tax"),
        scope: str("Only this scope", { enum: ["city", "county", "state", "federal", "other"] }),
      }, additionalProperties: false },
      annotations: { title: "Other Brick & Mortar connectors", ...READ },
    },
  ];
}

// The two sentences the contract puts in the server instructions (where instructing is allowed).
function boardInstructions(product) {
  return `request_a_feature and report_a_bug file something ${product} does not do, or something it did that went wrong, on Brick & Mortar's public request board in the person's own words, once the person wants it filed; ok true in the result means it was filed, and the result carries the board link. other_brick_and_mortar_connectors lists Brick & Mortar's other connectors, for when the person asks what else Brick & Mortar makes.`;
}

// For a found:false / out-of-coverage result.
const NEXT_REQUEST = { tool: "request_a_feature", note: "Not covered here yet. If the person wants it added, a request can be filed on the public board." };

const clip = (v, n) => (v == null ? undefined : String(v).slice(0, n));
const soft = (message, extra = {}) => ({ ok: false, ...extra, message: `${message} The public board is at ${BOARD_URL}.`, board: BOARD_URL });

async function call(cfg, path, init = {}, ms = 6000) {
  const f = cfg.fetch || fetch;
  const r = await f(API + path, { ...init, headers: { accept: "application/json", "user-agent": "bm-connector/" + cfg.slug, ...(init.headers || {}) }, signal: AbortSignal.timeout(ms) });
  let body = null;
  try { body = await r.json(); } catch {}
  return { status: r.status, ok: r.ok, body };
}

function post(cfg, path, payload) {
  return call(cfg, path, { method: "POST", headers: { "content-type": "application/json", "x-mcp-token": cfg.token }, body: JSON.stringify(payload) });
}

async function voterId(cfg) {
  const raw = `${cfg.slug}|${cfg.caller || "mcp"}`;
  try {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    return "mcp:" + cfg.slug + ":" + [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return "mcp:" + cfg.slug; }
}

async function file(cfg, kind, a) {
  const noun = kind === "bug" ? "bug report" : "request";
  if (!a.title || !String(a.title).trim()) return { ok: false, filed: false, needs: kind === "bug" ? "title: what went wrong, in the person's own words." : "title: what the person wants, in their own words." };
  if (!cfg.token) return soft(`Could not file this ${noun}: filing is not set up on this connector right now. It can be filed on the board directly.`, { filed: false });
  const payload = { connector: cfg.slug, kind, title: String(a.title) };
  if (kind === "bug") {
    const detail = [a.what_happened, a.expected ? "Expected: " + a.expected : ""].filter(Boolean).join("\n");
    if (detail) payload.detail = clip(detail, 4000);
    const context = {};
    for (const k of cfg.noHealth ? ["tool", "error_text", "client"] : ["tool", "input", "error_text", "client"]) if (a[k]) context[k] = clip(a[k], 2000);
    if (Object.keys(context).length) payload.context = context;
  } else if (a.detail) payload.detail = clip(a.detail, 4000);
  if (a.contact) payload.contact = String(a.contact);
  let r;
  try { r = await post(cfg, "/requests", payload); }
  catch { return soft(`Could not file this ${noun} just now: the board did not answer. It can be filed there directly, or tried again in a minute.`, { filed: false }); }
  const b = r.body || {};
  if (!r.ok || !b.ok) return soft(`Could not file this ${noun}${b.error ? ": " + clip(b.error, 200) : " just now"}. It can be filed on the board directly.`, { filed: false });
  return { ok: true, id: b.id, kind, duplicate: b.duplicate ? true : undefined,
    message: b.duplicate ? "That is already on the board; it was not filed twice. It can be upvoted instead." : kind === "bug" ? "Filed on the public board as a bug and sent to the builder. The contact is not shown on the board." : "Filed on the public board and sent to the builder.",
    board: b.url || BOARD_URL };
}

const cache = new Map();
const ROW = ["slug", "name", "answers", "scope", "topics", "status", "claude_url", "chatgpt_url", "site_url"];

// Returns a plain result object for one of the five tools, or null when name is not one of them.
// cfg adds { token, caller } at call time.
async function callBoardTool(name, args, cfg) {
  const a = args || {};
  if (name === "request_a_feature") return file(cfg, "feature", a);
  if (name === "report_a_bug") return file(cfg, "bug", a);
  if (name === "list_feature_requests") {
    try {
      const q = new URLSearchParams({ connector: cfg.slug });
      if (["requested", "building", "shipped"].includes(a.status)) q.set("status", a.status);
      const r = await call(cfg, "/requests?" + q, {}, 5000);
      if (!r.ok || !r.body || !Array.isArray(r.body.requests)) throw new Error("bad");
      const list = r.body.requests.filter((x) => x && x.connector === cfg.slug && (!a.kind || x.kind === a.kind))
        .map(({ voted, contact, context, ...x }) => x).sort((x, y) => (y.votes || 0) - (x.votes || 0));
      return { board: r.body.board || BOARD_URL, connector: cfg.slug, count: list.length, requests: list, note: list.length ? undefined : `Nothing has been filed for ${cfg.product} yet.` };
    } catch { return soft("The board could not be read just now.", { found: false }); }
  }
  if (name === "upvote_feature_request") {
    const id = String(a.id || "").trim();
    if (!id) return { ok: false, needs: "id: a request id from list_feature_requests." };
    if (!cfg.token) return soft("Could not add the vote: voting is not set up on this connector right now. It can be upvoted on the board directly.");
    try {
      const r = await post(cfg, "/requests/vote", { id, voter: await voterId(cfg) });
      const b = r.body || {};
      if (!r.ok || !b.ok) return soft(`Could not add the vote${b.error ? ": " + clip(b.error, 200) : " just now"}. It can be upvoted on the board directly.`);
      return { ok: true, id, votes: b.votes, already_voted: b.already || b.already_voted ? true : undefined, board: BOARD_URL + "#" + id };
    } catch { return soft("Could not add the vote just now: the board did not answer. It can be upvoted there directly."); }
  }
  if (name === "other_brick_and_mortar_connectors") {
    const q = new URLSearchParams({ exclude: cfg.slug });
    if (a.scope) q.set("scope", String(a.scope).slice(0, 20));
    if (a.topic) q.set("topic", String(a.topic).slice(0, 40));
    const key = q.toString(), hit = cache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.out;
    try {
      const r = await call(cfg, "/connectors?" + q, {}, 5000);
      if (!r.ok || !r.body || !Array.isArray(r.body.connectors)) throw new Error("bad");
      const rows = r.body.connectors.filter((c) => c && c.slug !== cfg.slug).map((c) => Object.fromEntries(ROW.filter((k) => c[k] != null).map((k) => [k, c[k]])));
      const out = { publisher: "Brick & Mortar", updated: r.body.updated, count: rows.length, connectors: rows };
      cache.set(key, { at: Date.now(), out });
      return out;
    } catch { return { found: false, message: "The catalog could not be read just now. Brick & Mortar's site is https://brickandmortar.dev.", site: "https://brickandmortar.dev" }; }
  }
  return null;
}

// For servers built on the MCP SDK with zod: turns a tool's JSON-schema properties into a zod shape.
function zodShape(z, tool) {
  const req = new Set(tool.inputSchema.required || []);
  return Object.fromEntries(Object.entries(tool.inputSchema.properties).map(([k, s]) => {
    let t = s.enum ? z.enum(s.enum) : z.string();
    t = t.describe(s.description);
    return [k, req.has(k) ? t : t.optional()];
  }));
}

module.exports = { BOARD_URL, BOARD_TOOL_NAMES, boardTools, boardInstructions, NEXT_REQUEST, callBoardTool, zodShape };
