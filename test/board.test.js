// The five request-board tools (lib/board.js), against a fake board. No network.
const test = require("node:test");
const assert = require("node:assert/strict");
const { boardTools, callBoardTool, boardInstructions, BOARD_TOOL_NAMES, BOARD_URL } = require("../lib/board.js");

const CFG = { slug: "classic-literature", product: "Classic Literature" };
const fake = (routes, log = []) => async (url, init = {}) => {
  log.push({ url: String(url), init });
  const hit = routes(String(url), init);
  if (hit === "throw") throw new Error("network");
  return { ok: hit.status ? hit.status < 400 : true, status: hit.status || 200, json: async () => hit.body };
};

test("five board tools: title, explicit annotations, descriptions that describe", () => {
  const tools = boardTools(CFG);
  assert.deepEqual(tools.map((t) => t.name), BOARD_TOOL_NAMES);
  for (const t of tools) {
    assert.ok(t.title && t.annotations.title, t.name);
    for (const k of ["readOnlyHint", "destructiveHint", "openWorldHint", "idempotentHint"]) assert.equal(typeof t.annotations[k], "boolean", t.name + " " + k);
    assert.equal(t.annotations.destructiveHint, false);
    assert.doesNotMatch(t.description, /\b(always|never|must|do not|don't|tell the user|you should|use when|ask the|offer)\b/i, t.name);
    assert.doesNotMatch(t.description, /\$|price|pricing|subscribe|checkout|plan\b|best|free\b/i, t.name);
  }
  assert.deepEqual(tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name), ["list_feature_requests", "other_brick_and_mortar_connectors"]);
  assert.match(boardInstructions("X"), /once the person wants it filed/);
  assert.doesNotMatch(boardInstructions("X"), /another Brick & Mortar connector|next field/);
});

test("request_a_feature posts the title verbatim with the token; report_a_bug files kind bug", async () => {
  const seen = [];
  const f = fake(() => ({ body: { ok: true, id: "r_1", url: BOARD_URL + "#r_1" } }), seen);
  const r = await callBoardTool("request_a_feature", { title: "  Añade  X ", contact: "me@x.io" }, { ...CFG, token: "t", fetch: f });
  assert.deepEqual([r.ok, r.id, r.board], [true, "r_1", BOARD_URL + "#r_1"]);
  const sent = JSON.parse(seen[0].init.body);
  assert.deepEqual([sent.connector, sent.kind, sent.title, sent.contact], [CFG.slug, "feature", "  Añade  X ", "me@x.io"]);
  assert.equal(seen[0].init.headers["x-mcp-token"], "t");
  const b = await callBoardTool("report_a_bug", { title: "It broke", what_happened: "did a", expected: "b", tool: "some_tool", error_text: "boom" }, { ...CFG, token: "t", fetch: f });
  const bug = JSON.parse(seen[1].init.body);
  assert.deepEqual([b.ok, bug.kind, bug.detail, bug.context.tool, bug.context.error_text], [true, "bug", "did a\nExpected: b", "some_tool", "boom"]);
});

test("fails soft with the board link: no token, a refusal, a dead board", async () => {
  let called = 0;
  const none = await callBoardTool("request_a_feature", { title: "x" }, { ...CFG, fetch: async () => { called++; } });
  assert.deepEqual([none.ok, none.filed, none.board, called], [false, false, BOARD_URL, 0]);
  const refused = await callBoardTool("report_a_bug", { title: "x" }, { ...CFG, token: "t", fetch: fake(() => ({ status: 429, body: { ok: false, error: "daily cap" } })) });
  assert.equal(refused.ok, false); assert.match(refused.message, /daily cap/); assert.match(refused.message, /brickandmortar\.dev\/requests/);
  for (const [name, args] of [["request_a_feature", { title: "x" }], ["upvote_feature_request", { id: "r_1" }], ["list_feature_requests", {}]]) {
    const dead = await callBoardTool(name, args, { ...CFG, token: "t", fetch: fake(() => "throw") });
    assert.equal(dead.board, BOARD_URL, name); assert.match(dead.message, /brickandmortar\.dev\/requests/, name);
  }
  const cat = await callBoardTool("other_brick_and_mortar_connectors", { topic: "dead" }, { ...CFG, fetch: fake(() => "throw") });
  assert.equal(cat.found, false);
  assert.equal((await callBoardTool("request_a_feature", {}, { ...CFG, token: "t" })).ok, false);
});

test("list keeps this connector's items and drops private fields; upvote sends a hashed voter", async () => {
  const seen = [];
  const f = fake((u) => u.includes("/vote") ? { body: { ok: true, votes: 3 } } : { body: { board: BOARD_URL, requests: [
    { id: "a", connector: CFG.slug, kind: "feature", title: "A", votes: 1, voted: true, contact: "leak@x.io" },
    { id: "b", connector: CFG.slug, kind: "bug", title: "B", votes: 4 }, { id: "c", connector: "someone-else", kind: "feature", title: "C", votes: 9 }] } }, seen);
  const l = await callBoardTool("list_feature_requests", {}, { ...CFG, fetch: f });
  assert.deepEqual(l.requests.map((x) => x.id), ["b", "a"]);
  assert.ok(!JSON.stringify(l).includes("leak@x.io") && !("voted" in l.requests[1]));
  assert.match(seen[0].url, new RegExp("connector=" + CFG.slug));
  assert.deepEqual((await callBoardTool("list_feature_requests", { kind: "bug" }, { ...CFG, fetch: f })).requests.map((x) => x.id), ["b"]);
  const v = await callBoardTool("upvote_feature_request", { id: "a" }, { ...CFG, token: "t", caller: "203.0.113.9", fetch: f });
  assert.deepEqual([v.ok, v.votes], [true, 3]);
  const body = JSON.parse(seen.at(-1).init.body);
  assert.equal(body.id, "a"); assert.match(body.voter, /^mcp:[a-z0-9-]+:[0-9a-f]{16}$/); assert.ok(!body.voter.includes("203.0.113.9"));
});

test("other_brick_and_mortar_connectors: excludes itself, data only, no price or plan field", async () => {
  const seen = [];
  const f = fake(() => ({ body: { updated: "2026-11-27", connectors: [
    { slug: "sibling", name: "Sibling", answers: "What a sibling answers.", scope: "federal", topics: ["tax"], status: "published", claude_url: "https://claude.ai/directory/sibling", chatgpt_url: null, site_url: "https://s.example", price: "$39/mo", checkout_url: "https://buy.example", tools: [{ name: "t" }] },
    { slug: CFG.slug, name: "Me" }] } }), seen);
  const r = await callBoardTool("other_brick_and_mortar_connectors", {}, { ...CFG, fetch: f });
  assert.match(seen[0].url, new RegExp("exclude=" + CFG.slug));
  assert.equal(r.count, 1);
  assert.deepEqual(Object.keys(r.connectors[0]), ["slug", "name", "answers", "scope", "topics", "status", "claude_url", "site_url"]);
  assert.doesNotMatch(JSON.stringify(r), /\$|price|checkout|buy\.example/);
  await callBoardTool("other_brick_and_mortar_connectors", {}, { ...CFG, fetch: f });
  assert.equal(seen.length, 1, "second call inside ten minutes is served from memory");
});
