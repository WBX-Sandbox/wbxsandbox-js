// Secrets (0.5): names on sandboxes, jobs and triggers; wbx.secrets.list() – against a mock server.
import assert from "node:assert/strict";
import { test } from "node:test";

import { WBX } from "../dist/index.js";
import { mockServer, sendJSON } from "./helpers.mjs";

function client(s) {
  return new WBX({ apiKey: "k", baseURL: s.url });
}

test("secrets are sent by name on create, job and trigger", async () => {
  const s = await mockServer((req, res) => {
    if (req.url.startsWith("/v1/sandboxes")) return sendJSON(res, 201, { id: "sb_x", template: "base", state: "running", info: {} });
    if (req.url.startsWith("/v1/jobs")) return sendJSON(res, 202, { id: "job_x", status: "queued" });
    return sendJSON(res, 201, { id: "trg_0123456789abcdef01234567", name: "n", target: "job", enabled: true });
  });
  try {
    const wbx = client(s);
    await wbx.sandboxes.create({ secrets: ["GITHUB_TOKEN"] });
    await wbx.jobs.create({ command: "echo", secrets: ["OPENAI_API_KEY"] });
    await wbx.triggers.create({ name: "n", schedule: "@daily", maxCost: 1, job: { command: "x", secrets: ["A_KEY"] } });
    assert.deepEqual(s.calls[0].json.secrets, ["GITHUB_TOKEN"]);
    assert.deepEqual(s.calls[1].json.secrets, ["OPENAI_API_KEY"]);
    assert.deepEqual(s.calls[2].json.job.secrets, ["A_KEY"]);
    await wbx.sandboxes.create({});
    assert.equal("secrets" in s.calls[3].json, false);
  } finally {
    await s.close();
  }
});

test("secrets.list() returns names only", async () => {
  const s = await mockServer((req, res) => sendJSON(res, 200, { secrets: [{ name: "A_KEY", allowed: true, env: "$A_KEY" }], enabled: true }));
  try {
    const list = await client(s).secrets.list();
    assert.equal(s.calls[0].path, "/v1/secrets");
    assert.deepEqual(list.map((x) => x.name), ["A_KEY"]);
  } finally {
    await s.close();
  }
});
