// Schedules & webhooks (triggers) against a mock server.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";

import { Trigger, WBX, signWebhook } from "../dist/index.js";
import { mockServer, sendJSON } from "./helpers.mjs";

const ID = "trg_0123456789abcdef01234567";
const T = {
  id: ID, name: "Morning report", target: "job", status: "active", enabled: true, concurrency: "skip",
  schedule: { cron: "0 7 * * 1-5", timezone: "Europe/Prague" }, next_runs: ["2026-11-30T06:00:00Z"],
  webhook: { enabled: true, signature: "hmac-sha256", url_prefix: `https://x/v1/hooks/${ID}/` },
  consecutive_failures: 0, created_at: "2026-11-29T10:00:00Z", updated_at: "2026-11-29T10:00:00Z",
  webhook_url: `https://x/v1/hooks/${ID}/tok`, signing_secret: "whsec_s",
};

function client(s) {
  return new WBX({ apiKey: "k", baseURL: s.url });
}

test("triggers.create() sends the job, schedule, webhook and limits", async () => {
  const s = await mockServer((req, res) => sendJSON(res, 201, T));
  try {
    const t = await client(s).triggers.create({
      name: "Morning report", schedule: "0 7 * * 1-5", timezone: "Europe/Prague", webhook: true, signed: true,
      maxCost: 0.2, maxCostPerDay: "2", job: { command: "python report.py", env: { K: "v" }, saveArtifacts: true, timeoutSeconds: 600 },
    });
    assert.ok(t instanceof Trigger);
    assert.equal(s.calls[0].method, "POST");
    assert.equal(s.calls[0].path, "/v1/triggers");
    assert.deepEqual(s.calls[0].json, {
      name: "Morning report", concurrency: "skip", schedule: { cron: "0 7 * * 1-5", timezone: "Europe/Prague" },
      webhook: { enabled: true, signature: "hmac-sha256" }, max_cost: "0.2", max_cost_per_day: "2",
      job: { command: "python report.py", timeout_s: 600, env: { K: "v" }, save_artifacts: true },
    });
    assert.equal(t.webhookUrl, T.webhook_url);
    assert.equal(t.signingSecret, "whsec_s");
    assert.deepEqual(t.nextRuns, ["2026-11-30T06:00:00Z"]);
  } finally {
    await s.close();
  }
});

test("triggers.create() with a named sandbox and argument checks", async () => {
  const s = await mockServer((req, res) => sendJSON(res, 201, { ...T, target: "sandbox" }));
  try {
    await client(s).triggers.create({ name: "Agent", webhook: true, sandbox: { name: "my-agent", command: "python agent.py", timeoutSeconds: 120 } });
    assert.deepEqual(s.calls[0].json, { name: "Agent", concurrency: "skip", webhook: { enabled: true, signature: "none" },
      sandbox: { name: "my-agent", command: "python agent.py", timeout_s: 120 } });
    await assert.rejects(client(s).triggers.create({ name: "x", webhook: true }), TypeError);
    await assert.rejects(client(s).triggers.create({ name: "x", webhook: true, job: { command: "x", maxCost: 1 } }), TypeError);
  } finally {
    await s.close();
  }
});

test("trigger update, pause, run, runs, rotateSecret, delete", async () => {
  const s = await mockServer((req, res, c) => {
    if (c.path.endsWith("/run")) return sendJSON(res, 202, { id: "run_1", event: "manual", status: "running", job_id: "job_x", at: "x" });
    if (c.path.endsWith("/runs")) return sendJSON(res, 200, { runs: [{ id: "run_1" }] });
    if (c.path.endsWith("/rotate-secret")) return sendJSON(res, 200, { ...T, webhook_url: "https://x/new" });
    if (c.method === "DELETE") return sendJSON(res, 404, { error: "trigger not found", code: "trigger_not_found" });
    if (c.method === "GET" && c.path === "/v1/triggers") return sendJSON(res, 200, { triggers: [T], limits: { max_triggers: 10, min_interval_minutes: 5 } });
    if (c.method === "PATCH") return sendJSON(res, 200, { ...T, status: c.json.enabled === false ? "paused" : "active", webhook_url: undefined, signing_secret: undefined });
    sendJSON(res, 200, T);
  });
  try {
    const wbx = client(s);
    const [t] = await wbx.triggers.list();
    assert.equal((await wbx.triggers.limits()).max_triggers, 10);
    await t.pause();
    const patch = s.calls.find((x) => x.method === "PATCH");
    assert.equal(patch.path, `/v1/triggers/${ID}`);
    assert.deepEqual(patch.json, { enabled: false });
    assert.equal(t.status, "paused");
    await t.update({ schedule: null, name: "New" });
    assert.deepEqual(s.calls.at(-1).json, { schedule: null, name: "New" });
    assert.equal((await t.run()).job_id, "job_x");
    assert.deepEqual(await t.runs(), [{ id: "run_1" }]);
    assert.equal((await t.rotateSecret()).webhookUrl, "https://x/new");
    await t.delete(); // 404 = already gone, no error
  } finally {
    await s.close();
  }
});

test("signWebhook() matches HMAC-SHA256", async () => {
  const body = '{"ref":"main"}';
  const want = "sha256=" + createHmac("sha256", "whsec_s").update(body).digest("hex");
  assert.equal(await signWebhook("whsec_s", body), want);
  assert.equal(await signWebhook("whsec_s", new TextEncoder().encode(body)), want);
});
