# wbxsandbox – TypeScript SDK for WBX Sandbox

[![npm](https://img.shields.io/npm/v/wbxsandbox)](https://www.npmjs.com/package/wbxsandbox)

The official TypeScript / JavaScript SDK for [WBX Sandbox](https://sandbox.wbx.cz) – give your
AI agent a computer of its own. Every sandbox is an isolated Linux microVM (Firecracker) with its
own kernel, disk, processes and network rules, running on servers in Europe. Your agent runs
code, installs packages, serves web apps and works with files there – never on your machine.

**Zero runtime dependencies** – only `fetch`, `ReadableStream` and Web Crypto. Runs on Node.js
20+, Deno, Bun and edge runtimes.

```ts
import { WBX } from "wbxsandbox";

const wbx = new WBX();                                   // API key from WBXSANDBOX_API_KEY
const sandbox = await wbx.sandboxes.create({ template: "base" });
const r = await sandbox.commands.run("python3 -c 'print(6 * 7)'");
console.log(r.exitCode, r.stdout);                       // 0 "42\n"
await sandbox.kill();
```

## What it covers

| Area | | Docs |
|---|---|---|
| **Sandboxes** | Create, attach later, list, extend, pause / resume, destroy; templates, environment, labels, compute class | [Create and manage](https://sandbox.wbx.cz/docs/sandboxes) |
| **Commands and code** | Run and wait, live output callbacks, async-iterator streams, `runCode()` for Python, Node.js and bash | [Commands](https://sandbox.wbx.cz/docs/sandboxes/commands) |
| **Files and processes** | Read, write, stream, list, move, watch for changes; background processes with stdin, signals and terminals | [Files](https://sandbox.wbx.cz/docs/sandboxes/files) |
| **Sleep and wake** | Named sandboxes that fall asleep with their files – no compute billed – and wake on the next request | [Sleep and wake](https://sandbox.wbx.cz/docs/sandboxes/sleep) |
| **Snapshots and clones** | Save a sandbox disk, start new sandboxes from it, or make up to 10 copies of a sandbox in one call; copies keep the source's lifetime and network settings | [Snapshots & clones](https://sandbox.wbx.cz/docs/sandboxes/snapshots) |
| **Network and public URLs** | No network, allowlists, a public IPv6 address per sandbox; an HTTPS address with a token for any port | [Network](https://sandbox.wbx.cz/docs/sandboxes/network) · [URLs](https://sandbox.wbx.cz/docs/sandboxes/urls) |
| **Published apps** | Put an app from a sandbox at a permanent public address without a token, or on your own domain with automatic HTTPS; the sandbox sleeps without visitors and wakes on the next visit (paid plans) | [Published apps](https://sandbox.wbx.cz/docs/sandboxes/apps) |
| **Background jobs** | Fire and forget, server-side waiting, log digests for LLMs, SHA-256-checked result files, signed execution receipts, WebAssembly jobs | [Jobs](https://sandbox.wbx.cz/docs/jobs) |
| **Batches** | Many jobs in one call with a concurrency and total price limit, dependencies and files passed between jobs | [Batches](https://sandbox.wbx.cz/docs/jobs/batches) |
| **Schedules & webhooks** | A job – or a command in a named sandbox – that runs by itself on a cron schedule with a time zone, when its webhook URL is called, or both; price limits per run and per day (paid plans) | [Schedules & webhooks](https://sandbox.wbx.cz/docs/jobs/schedules) |
| **Metrics** | CPU, memory, network and disk measured by the host every 10 s – history and a live stream | [Metrics](https://sandbox.wbx.cz/docs/sandboxes/metrics) |
| **Desktop & Computer Use** | Screenshots, mouse and keyboard on a Linux desktop; on paid plans or after topping up at least US$15 | [Desktop](https://sandbox.wbx.cz/docs/sandboxes/desktop) |
| **Account** | Templates, enabled features, budgets, compute classes, webhook secret and verification | [Budgets](https://sandbox.wbx.cz/docs/jobs/budget) · [Webhooks](https://sandbox.wbx.cz/docs/jobs/webhooks) |

Built for production code: typed errors with `status`, `code` and `retryAfter`, timeouts and
`AbortSignal` on every call, automatic retries only for requests that cannot take effect twice,
and an API key that never shows up in logs.

> **Status:** 0.x – see [Versioning and compatibility](#versioning-and-compatibility).
> Pricing: https://sandbox.wbx.cz/pricing

## Contents

- [Install](#install)
- [Quick start](#quick-start)
- [Authentication and configuration](#authentication-and-configuration)
- [Sandboxes](#sandboxes)
- [Secrets](#secrets)
- [Snapshots and clones](#snapshots-and-clones)
- [Published apps](#published-apps) (feature `apps`)
- [Commands and code](#commands-and-code)
- [Files](#files)
- [Background processes](#background-processes)
- [Background jobs](#background-jobs)
- [Batches](#batches)
- [Schedules and webhooks](#schedules-and-webhooks) (feature `triggers`)
- [Metrics](#metrics) (feature `metrics_history`)
- [Desktop control](#desktop-control) (feature `desktop`)
- [Account: templates, budget, compute classes, webhooks](#account)
- [Errors](#errors)
- [Timeouts and cancellation](#timeouts-and-cancellation)
- [Retries](#retries)
- [Pagination](#pagination)
- [Runtimes](#runtimes)
- [Versioning and compatibility](#versioning-and-compatibility)
- [Links](#links)

## Install

```sh
npm install wbxsandbox
```

Requires Node.js 20 or newer (or Deno, Bun, a browser-like edge runtime). The package is ESM
only and ships its own type declarations.

## Quick start

```ts
import { WBX } from "wbxsandbox";

const wbx = new WBX({ apiKey: process.env.WBXSANDBOX_API_KEY! });

const sandbox = await wbx.sandboxes.create({ template: "base", name: "my-project" });
const r = await sandbox.commands.run("python3 --version");
console.log(r.stdout);

await sandbox.sleep(); // files kept, no compute billed; the next request wakes it up
```

More in [`examples/`](examples): a sandbox, a job with waiting and logs, a batch with
dependencies, a metrics stream, desktop control and a framework-agnostic tool for an AI model.

## Authentication and configuration

Create an API key in the portal (**API keys**). The SDK sends it in the `X-API-Key`
header – never in a URL.

```ts
const wbx = new WBX({
  apiKey: "…",                       // default: WBXSANDBOX_API_KEY
  baseURL: "https://sandbox.wbx.cz", // default: WBXSANDBOX_URL, else https://sandbox.wbx.cz
  timeoutMs: 60_000,                 // per HTTP attempt (methods that wait longer set their own)
  maxRetries: 2,                     // for safe requests only, see Retries
  maxRetryDelayMs: 60_000,           // longest Retry-After the client is willing to wait
  fetch: customFetch,                // optional – e.g. a proxy-aware fetch
  headers: { "X-Trace": "…" },       // added to every request
  maxStreamEventSize: 16_777_216,    // longest streamed event / NDJSON line (characters, 16 MiB)
});
```

The key is kept in a private field: it is not readable from `wbx.transport.config`, and
`console.log(wbx)`, `util.inspect()` and `JSON.stringify()` of the client, sandboxes, jobs,
batches and errors never contain it – safe for logs and error trackers.

The environment variables are the same as for the Python SDK (`WBXSANDBOX_API_KEY`,
`WBXSANDBOX_URL`). A missing key raises `AuthenticationError` before any request is sent.

## Sandboxes

```ts
const sandbox = await wbx.sandboxes.create({
  template: "base",            // see wbx.templates.list()
  timeoutSeconds: 600,         // lifetime; extend with sandbox.setTimeout()
  name: "my-project",          // reuse: an existing sandbox with this name is returned (woken up)
  onTimeout: "pause",          // fall asleep instead of being destroyed – files are kept
  idleTimeoutSeconds: 600,     // …or after this long without requests
  keepDays: 30,                // keep it this long while asleep (plan maximum applies)
  env: { OPENAI_API_KEY: "…" },
  metadata: { user: "42" },
  computeClass: "balanced",    // never downgraded
  network: { mode: "allowlist", allow: ["pypi.org", "files.pythonhosted.org"], ip: "dual" },
});

sandbox.id;        // "sb_…"
sandbox.state;     // "running"
sandbox.existing;  // true when create({ name }) returned an existing sandbox
sandbox.ipv6;      // public IPv6 address with network.ip "dual" / "ipv6"
sandbox.info;      // the API record (snake_case fields)

await sandbox.setTimeout(3600);
const { url_with_token } = await sandbox.getUrl(8080); // public HTTPS address of a port
await sandbox.keep(14);       // days to keep it after it falls asleep
await sandbox.sleep();        // files and running programs kept, no compute billed
await sandbox.resume();       // or any other request wakes it up
await sandbox.pause();        // freeze with memory; resume() continues where it stopped
await sandbox.refresh();      // reload the record
await sandbox.kill();         // destroy with its data (no error if already gone)

const again = await wbx.sandboxes.get(sandbox.id); // attach later, e.g. in the next turn
const all = await wbx.sandboxes.list();
```

Records returned by the API keep the API's own field names (`created_at`, `exit_code`, …), so
the [REST documentation](https://sandbox.wbx.cz/docs/api) applies to them unchanged. Options
you pass to the SDK are camelCase.

## Secrets

Save an API token once in the portal (*Secrets*) and pass it by name – the value goes straight
into the sandbox as `$NAME` and is replaced by `[secret NAME]` in output, files and logs you read
back. Feature `secrets` (beta, see `wbx.features()`).

```ts
console.log((await wbx.secrets.list()).map((s) => s.name)); // names only, never values
const sb = await wbx.sandboxes.create({ secrets: ["GITHUB_TOKEN"] });
await sb.commands.run('git clone "https://x-access-token:$GITHUB_TOKEN@github.com/acme/app.git"');
await wbx.jobs.create({ command: "python report.py", secrets: ["OPENAI_API_KEY"] }); // also batches and triggers
```

Only API keys allowed to use all secrets of a sandbox can run commands or read files in it.
Retrying a job asks for its secrets again. Details: https://sandbox.wbx.cz/docs/sandboxes/secrets

## Snapshots and clones

A **snapshot** is a copy of a sandbox disk: installed packages, your files and everything else
written to the disk (also `.env` files or shell history) – no memory, no running programs and no
environment variables passed with `env`. It belongs to your account only, stays until you
delete it (also after the source sandbox ends) and its size is billed as storage, like a
sleeping sandbox. A **clone** is a snapshot plus 1–10 new sandboxes started from it in one call.

Snapshots and clones are available on every plan (features `snapshots` and `clones`, shown by
`wbx.features()`). If they have been turned off for your account, the calls throw
`FeatureDisabledError` (403 `feature_disabled`).

```ts
const sandbox = await wbx.sandboxes.create({ template: "base", timeoutSeconds: 1800, onTimeout: "pause" });
await sandbox.commands.run("pip install pandas");

// snapshot of a running, paused or sleeping sandbox (a running one keeps running)
const snap = await sandbox.snapshot({ name: "after-setup" });
snap.id;          // "snap_…"
snap.sizeBytes;   // space it takes (billed as storage)

// a new sandbox from the snapshot: settings come from this call, not from the snapshot
const sb2 = await wbx.sandboxes.create({ fromSnapshot: snap.id, timeoutSeconds: 600, env: { TOKEN: "…" } });
// or: await snap.createSandbox({ timeoutSeconds: 600 })

for (const s of await wbx.snapshots.list()) console.log(s.id, s.name, s.sourceSandbox, s.sizeBytes);
await wbx.snapshots.delete("snap_…"); // or snap.delete()
```

Clone – the copies keep the source's lifetime and network settings unless you pass them:

```ts
const { sandboxes, errors } = await sandbox.clone({ count: 3 });       // 30 minutes, sleep after it – as the source
// errors: [{ index, name, status, code, error }] – copies that could not be created
await sandbox.clone({ timeoutSeconds: 3600, name: "long-run" });       // own lifetime, the rest as the source
await sandbox.clone({ count: 2, network: { mode: "none" } });          // network can only be narrowed
const { snapshotId, snapshotKept } = await sandbox.clone({ count: 2, keepSnapshot: true, snapshotName: "base-env" });
```

What a copy takes from the source sandbox when the option is left out:

| Option | Without it |
|---|---|
| `timeoutSeconds` | the source's lifetime (as created, or as last set with `setTimeout()`) |
| `onTimeout`, `idleTimeoutSeconds` | the source's (sleep or destroy after the lifetime; inactivity limit with `"pause"`) |
| `keepDays` | the source's, at most what your plan allows |
| `computeClass` | the source's class (your account's default class if you can no longer use the source's) |
| `network` | the source's network access and IP version. A passed `network` can only narrow it: the stricter mode wins, blocked destinations add up, two allowlists give only destinations allowed by both; `ip: "ipv4"` gives copies of an IPv6 source no IPv6 |
| `env`, `metadata` | not taken over – pass what the copies need |

A zero or empty value counts as left out: `timeoutSeconds: 0`, `keepDays: 0`, `idleTimeoutSeconds: 0`
and `computeClass: ""` keep the source's setting – pass the value you want instead.

`name` names the copies (`<name>-1` … `<name>-N` for several). A sandbox started with
`fromSnapshot` takes nothing from the source sandbox – only the files of the snapshot.

Every copy and every sandbox from a snapshot gets a new ID, its own IP addresses and a new
identity (new machine-id, no SSH host keys of the source); it restarts once during its first
start, so starting it takes a few seconds longer. Copies start on the server that holds the
snapshot and count towards your concurrent-sandbox, vCPU and memory limits.

Limits and errors:

- Number of snapshots: set by your plan (by default Free 3, Solo 10, Pro 50, Team 200) –
  `RateLimitError`, code `snapshot_limit`. A clone deletes its snapshot afterwards unless
  `keepSnapshot` is set.
- An archived sandbox must be woken up first – `ConflictError`, code `sandbox_archived`.
- `clone()` returns the copies that were created and lists the others in `errors`; it throws
  only when no copy could be created (the error of the first copy).
- 503 `snapshot_node_unavailable`: the server with the snapshot is full or not responding;
  503 `clone_network_unknown`: the network settings of the source cannot be read right now –
  retry shortly (`InternalServerError`).
- Default time limits: 630 s for a snapshot, 300 s for a sandbox from a snapshot, 930 s for a
  clone (other creates 150 s).

Details: https://sandbox.wbx.cz/docs/sandboxes/snapshots

## Published apps

Put an app running in a sandbox at a permanent public address – anyone can open it without a
token. The sandbox is kept while the app is published, sleeps without visitors and wakes on the
next visit; when nothing listens on the port, `startCommand` runs. Paid plans
(`FeatureDisabledError` otherwise).

```ts
const app = await sandbox.publish({ name: "dog-club", port: 8000, startCommand: "python3 app.py" });
console.log(app.url); // https://dog-club.box.wbxbox.net/

// your own domain – create the DNS record from the answer, the certificate is automatic
const d = await app.addDomain("booking.example.com");
console.log(d.state, d.dns?.cname); // pending { type: "CNAME", name: "booking.example.com", value: "dog-club.box.wbxbox.net" }

for (const a of await wbx.apps.list()) console.log(a.name, a.url, a.domains.map((x) => `${x.domain}:${x.state}`));
await app.unpublish(); // the sandbox stays
```

Details: https://sandbox.wbx.cz/docs/sandboxes/apps

## Commands and code

```ts
const r = await sandbox.commands.run("pip install -q requests && python3 app.py", {
  cwd: "/home/user",
  env: { DEBUG: "1" },
  timeoutMs: 120_000,  // the command is killed after this (r.timedOut); default 60 s, 0 = no limit
  stdin: "input data",
});
r.exitCode; r.stdout; r.stderr; r.durationMs; r.timedOut; r.truncated; r.ok;
r.check(); // throws CommandFailedError unless exit code 0

// live output
await sandbox.commands.run("make test", { onStdout: (d) => process.stdout.write(d) });

// events as an async iterator: start → stdout/stderr … → exit
for await (const ev of sandbox.commands.stream("pytest -q")) {
  if (ev.type === "stdout") process.stdout.write(ev.data);
  if (ev.type === "exit") console.log("exit code", ev.exit_code);
}

// a piece of code: python (default), node or bash
const out = await sandbox.runCode("print(sum(range(100)))");
```

A non-zero exit code is a normal result, not an exception. Breaking out of a stream (or
aborting its signal) disconnects, which kills the command.

## Files

```ts
await sandbox.files.write("/home/user/data.csv", "a,b\n1,2\n");      // string, Uint8Array, Blob or ReadableStream
const bytes = await sandbox.files.read("/home/user/data.csv");       // Uint8Array
const text = await sandbox.files.readText("/home/user/data.csv");
const stream = await sandbox.files.readStream("/home/user/big.bin"); // ReadableStream<Uint8Array>

await sandbox.files.list("/home/user", { depth: 2 }); // [{ name, path, type, size, mode, mtime_ms }]
await sandbox.files.stat("/home/user/data.csv");
await sandbox.files.exists("/home/user/data.csv");
await sandbox.files.mkdir("/home/user/out");
await sandbox.files.move("/home/user/a.txt", "/home/user/b.txt", { overwrite: true });
await sandbox.files.remove("/home/user/out", { recursive: true });

for await (const ev of sandbox.files.watch("/home/user", { recursive: true })) {
  console.log(ev.type, ev.path); // create, write, remove, rename, chmod
}
```

## Background processes

```ts
const { pid } = await sandbox.processes.start("python3 -m http.server 8080", { tag: "web" });
for await (const ev of sandbox.processes.stream(pid)) { /* replays recent output, then live */ }
await sandbox.processes.sendStdin(pid, "quit\n", { eof: true });
await sandbox.processes.signal(pid, "SIGTERM");
await sandbox.processes.kill(pid);
await sandbox.processes.list();
```

## Background jobs

A job runs a command in a fresh sandbox without an open connection. Its log, result files and
execution receipt are kept after the sandbox is gone.

```ts
const job = await wbx.jobs.create({
  command: "python3 analyze.py",
  template: "base",
  timeoutSeconds: 3600,
  saveArtifacts: true,          // keep everything under output/
  maxCost: "0.10",              // price limit in your billing currency
  retry: { maxAttempts: 2 },    // after platform errors
  inputs: [{ jobId: earlier.id, name: "output/data.csv" }], // files of earlier jobs → input/
});

await job.wait({ timeoutMs: 30 * 60_000 });   // server-side waiting, no polling
const s = await job.summary();                // status, exit code, duration, cost, log tail
for await (const text of job.follow()) process.stdout.write(text); // log while it runs
const chunk = await job.logs({ offset: 0, limit: 65536 });          // { data, next_offset, complete }
const digest = await job.digest({ mode: "errors" });                // compact log for a model
const file = await job.download("output/result.json");               // SHA-256 verified (see below)
const receipt = await job.receipt();
const signed = await job.signedReceipt();                            // Ed25519, after the job ended
await job.cancel();
const again = await job.retry({ env: { API_KEY: "…" } });            // env values are never stored

const later = await wbx.jobs.get(job.id);
await wbx.jobs.wait({ jobIds: [a.id, b.id], until: "any", timeoutSeconds: 30 });
```

`download()` checks the file against the `X-WBX-SHA256` header the server sends with every
artifact and throws `IntegrityError` on a mismatch – and also when the header is missing or
malformed (e.g. stripped by a proxy), since such a file cannot be verified. `{ verify: false }`
skips the check; `downloadStream()` does not verify.

WebAssembly jobs (`runtime: "wasi"`, no network, fast start):
`wbx.jobs.create({ wasm: { module: bytes, args: ["--fast"] } })`.

## Batches

Many jobs with a concurrency limit and a total price limit. Jobs may depend on each other and
receive each other's result files. A failed job does not stop independent ones.

```ts
const batch = await wbx.batches.create({
  defaults: { template: "base", saveArtifacts: true },
  maxConcurrency: 10,
  maxTotalCost: "2.00",
  jobs: [
    { command: "python3 prepare.py" },                                  // index 0
    { command: "python3 train.py --part 1", dependsOn: [0], inputs: [{ fromIndex: 0, name: "output/data.csv" }] },
    { command: "python3 train.py --part 2", dependsOn: [0], inputs: [{ fromIndex: 0, name: "output/data.csv" }] },
  ],
});
await batch.wait();
const report = await batch.report();  // summary + one row per job
report.summary.status;                // completed | partial | failed | cancelled
report.summary.usage;                 // CPU time, peak memory, run time, attempts (null = not measured)
report.jobs[0].cpu_ms;                // per job: cpu_ms, peak_memory_mb (nullable)
await batch.reportCsv();
await batch.cancel();
```

## Schedules and webhooks

Save a job that runs by itself – on a schedule (cron with a time zone), when its secret webhook
URL is called, or both. Each run is a normal background job with its log, result files and cost;
`maxCost` (the limit of one run) is required. With `sandbox` the command runs in a named sandbox
instead, which is woken up with its files and memory – an agent keeps its state between runs.
Paid plans (`FeatureDisabledError` otherwise); your plan limits the number of triggers and how
often a schedule may run.

```ts
import { signWebhook } from "wbxsandbox";

const t = await wbx.triggers.create({
  name: "Morning report",
  schedule: "0 7 * * 1-5", timezone: "Europe/Prague",   // weekdays 7:00
  webhook: true, signed: true,                          // also on POST to t.webhookUrl
  maxCost: "0.20", maxCostPerDay: "2",
  job: { command: "python report.py", saveArtifacts: true, env: { API_TOKEN: process.env.API_TOKEN! } },
});
console.log(t.nextRuns[0], t.webhookUrl, t.signingSecret); // the URL and secret are shown only now

// a caller of the signed webhook
const body = JSON.stringify({ event: "push" });
await fetch(t.webhookUrl!, { method: "POST", body, headers: { "X-WBX-Signature": await signWebhook(t.signingSecret!, body) } });

const run = await t.run();                 // one run now → run.job_id
for (const r of await t.runs()) console.log(r.event, r.status, r.job_id, r.cost?.amount);
await t.pause(); await t.resume(); await t.delete();
```

The run gets `WBX_TRIGGER_ID`, `WBX_TRIGGER_EVENT` (`schedule`, `webhook`, `manual`) and
`WBX_SCHEDULED_AT`; a webhook's body is in `input/webhook.body` and its headers in
`input/webhook.json` – never in the command. Treat webhook data as untrusted input.

Details: https://sandbox.wbx.cz/docs/jobs/schedules

## Metrics

> Needs the `metrics_history` feature on your account (`await wbx.features()`); otherwise
> `history()` and `stream()` throw `FeatureDisabledError`. `get()` always works.

```ts
await sandbox.metrics.get(); // { cpu_count, cpu_used_pct, mem_total_mb, mem_used_mb, disk_total_mb, disk_used_mb }

const h = await sandbox.metrics.history({ since: Date.now() - 10 * 60_000 }); // samples every 10 s, last hour

const ac = new AbortController();
for await (const s of sandbox.metrics.stream({
  signal: ac.signal,
  reconnect: true,
  onState: (st) => console.log("sandbox is", st.state), // first on connect, then on changes
})) {
  console.log(s.t, s.cpu_pct, s.mem_mb, s.net_rx_bps, s.disk_write_bps);
}
```

- `cpu_pct` is 0–100 % of all vCPUs of the sandbox together; rates ending in `_bps` are
  **bytes** per second; `cpu_ms`, `*_bytes` and `*_packets` are cumulative since the sandbox
  started or last woke up.
- `history()` never wakes a sleeping sandbox – it then returns `state: "sleeping"` and no samples.
- The server ends a stream after 15 minutes (`end` reason `timeout`), or when the sandbox stops
  (`not_running`, `ended`). With `reconnect: true` the iterator resumes only after `timeout` or a
  dropped connection, asks for the missed samples (`since`) and skips samples it already
  yielded. Pass `since` to start with older samples (`since: 0` = the whole stored hour); `onEnd`
  receives the reason.
- Reconnects wait with backoff and jitter. A connection that ends or breaks within 30 s of
  opening counts as a failure: after `maxReconnects` (default 5) such failures in a row the
  iterator throws. At most `maxConnectsPerMinute` (default 6) connections are opened in any
  60 seconds; further reconnects wait.
- Limits: `history()` 30 calls a minute per sandbox; opening a stream 10 a minute per sandbox
  and 10 open streams per account – beyond that `RateLimitError` with code `rate_limited` and
  `Retry-After` (history calls are retried automatically within `maxRetryDelayMs`).

## Desktop control

> For sandboxes from the `desktop` template; needs the `desktop` feature on your account.

```ts
const sandbox = await wbx.sandboxes.create({ template: "desktop" });
const st = await sandbox.computer.status(); // { available, width, height, controller, controller_until, viewers, … }
const shot = await sandbox.computer.screenshot({ format: "png", maxWidth: 1280 });
// { data: Uint8Array, width, height (the image), screenWidth, screenHeight (the screen = action coordinates) }

await sandbox.computer.click(640, 400);
await sandbox.computer.type("hello");
await sandbox.computer.key("ctrl+c");
await sandbox.computer.scroll(640, 400, 0, 5); // (x, y, dx, dy) – 5 steps down; Python: scroll(640, 400, dy=5)
const r = await sandbox.computer.actions(
  [
    { type: "move", x: 10, y: 10 },
    { type: "click", x: 10, y: 10, button: "right" },
    { type: "mouse_down", x: 20, y: 20 }, // x and y together, or neither (press where the mouse is)
    { type: "mouse_up", x: 200, y: 20 },
    { type: "wait", ms: 200 },
  ],
  { screenshot: true, screenshotFormat: "jpeg", screenshotQuality: 70, screenshotMaxWidth: 1024 },
); // r.screenshot.data – the screen after the actions; r.screenshotError if it could not be taken

await sandbox.computer.control("agent"); // status; throws HumanInControlError while a person is in control
```

- The server performs the actions in order and stops at the first one that fails (the ones
  before it were done). It answers HTTP 200 with `ok: false`; the SDK then throws
  `ComputerActionError` with `failedIndex` and `results` (one `{ type, ok, error? }` per
  performed action). Pass `throwOnFailure: false` to get `{ ok: false, error, failedIndex,
  results }` instead.
- The screenshot of `actions()` is taken only when every action succeeded; its options need
  `screenshot: true`.
- While a person controls the desktop, actions fail with `HumanInControlError` (HTTP 409);
  `controllerUntil` (and `controller_until` of the status) is Unix time in milliseconds.
  `control("human")` is reserved for a person in the portal (403 `human_only` with an API key).
  The portal also has a live console of the desktop for people; agents always work with
  screenshots and actions.
- Desktop actions are never retried automatically.
- `scroll(x, y, dx, dy)` takes **dx before dy**. The Python SDK's `scroll(x, y, dy=0, dx=0)` has
  them the other way round (kept for compatibility) – there, pass them by name.
- `actions()` and its shortcuts use an HTTP limit of 5 minutes (not the client's `timeoutMs`):
  one request may type up to 8192 characters (about a minute), wait up to 30 s and queue behind
  other action requests of the same sandbox. `timeoutMs` of the call overrides it.

## Account

```ts
await wbx.templates.list();
await wbx.features();                  // { metrics_history: boolean, desktop: boolean, snapshots: boolean, clones: boolean }
await wbx.budget.get({ days: true });  // limits, spend this month / today, per day
await wbx.budget.update({ monthly: "50", alertPct: 80 });
await wbx.compute.preferences();       // compute classes available to you, your default
await wbx.compute.setDefaultClass("balanced");
await wbx.runtimes();
await wbx.receiptKeys();               // public keys that sign receipts (no API key needed)
const secret = await wbx.webhooks.secret();

import { verifyWebhook } from "wbxsandbox";
await verifyWebhook(secret, rawBody, request.headers.get("x-wbx-signature"));
```

Endpoints the SDK does not wrap yet: `await wbx.request("GET", "/v1/…", { query, body })` –
with the same authentication, timeouts, retries and errors.

## Errors

Every error extends `WBXError`. HTTP errors extend `APIError` with `status`, `code` (the
machine-readable `code` of the `{"error": …, "code": …}` body, when sent), `body`, `headers` and
`retryAfter` (seconds, from `Retry-After`). The Python SDK's `SandboxError` carries the same
fields as `status`, `code`, `body` and `retry_after`, and its `ComputerActionError` the same
`failed_index` and `results`.

| Class | When |
| --- | --- |
| `BadRequestError` | 400 – invalid request |
| `AuthenticationError` | 401 – missing or invalid API key |
| `PaymentRequiredError` | 402 – account may not start new work (`account_suspended`) |
| `PermissionDeniedError` | 403 – the key may not do this |
| `FeatureDisabledError` | 403 `feature_disabled` – `.feature` names it |
| `NotFoundError` | 404 – sandbox, job, batch, file or process not found |
| `ConflictError` | 409 – wrong state (e.g. sandbox not running, file exists, `sandbox_archived` for a snapshot) |
| `HumanInControlError` | 409 `human_in_control` – a person controls the desktop |
| `RateLimitError` | 429 – `quota`, `snapshot_limit`, `queue_full`, `too_many_waiters`, `rate_limited` |
| `InternalServerError` | 5xx – including 503 when no capacity is free right now, or new jobs are not accepted for a while (`service_unavailable`) |
| `TimeoutError` | a request or a wait ran out of time |
| `ConnectionError` | the API could not be reached |
| `CommandFailedError` | `result.check()` on a failed command |
| `ComputerActionError` | a desktop action failed – `.failedIndex`, `.results` |
| `StreamLimitError` | a streamed event or NDJSON line exceeded `maxStreamEventSize` |
| `IntegrityError` | a downloaded artifact did not match its SHA-256, or had no checksum |

```ts
import { FeatureDisabledError, RateLimitError } from "wbxsandbox";

try {
  await wbx.sandboxes.create({ template: "base" });
} catch (e) {
  if (e instanceof RateLimitError && e.code === "quota") console.log("stop another sandbox first");
  else throw e;
}
```

## Timeouts and cancellation

Every method takes an options object with `signal` (an `AbortSignal`) and `timeoutMs` (one HTTP
attempt; `0` = no limit). Aborting rejects with the signal's reason (an `AbortError` by default)
and stops retries and waits at once. Defaults: 60 s per request; sandbox creation 150 s; files
5 min; desktop actions 5 min; artifacts 10 min. A command's HTTP limit follows its own `timeoutMs` (+ 30 s).
For streams the limit applies until the response starts; afterwards use the signal.

```ts
const ac = new AbortController();
setTimeout(() => ac.abort(), 5_000);
await sandbox.commands.run("sleep 60", { signal: ac.signal });
```

`job.wait()` / `batch.wait()` take `timeoutMs` for the whole wait and throw `TimeoutError`.

## Retries

The SDK retries only requests that cannot take effect twice:

- `GET`, `HEAD`, `DELETE`, and `PUT` with a body that can be sent again;
- `POST` that carries an idempotency key – `jobs.create`, `batches.create` and `job.retry` (the
  SDK generates a key when you give none; the server returns the same job/batch for the same
  key) – and requests that are idempotent by design: `sandboxes.create` **with `name`**,
  `jobs.wait`, `job.cancel`, `batch.cancel`.

They are retried after connection errors, timeouts, 502, 503 and 504, and after 429 only when
the server sent `Retry-After` (a 429 without it is a hard limit such as your account quota).
The delay is exponential with jitter (0.25–0.5 s, doubling up to 8 s) or exactly `Retry-After`
– if that is longer than `maxRetryDelayMs`, the error is thrown at once. Default: 2 retries;
change with `maxRetries` on the client or per call.

Never retried: commands, unnamed sandbox creation, sleep / pause / resume / timeout, file moves
and removals, process start and input, desktop actions, uploads from a `ReadableStream`.

## Pagination

`wbx.jobs.list()`, `wbx.batches.list()` and `batch.listJobs()` return a `Page`:

```ts
const page = await wbx.jobs.list({ status: ["failed", "expired"], since: new Date("2026-11-01") });
page.items;            // this page
page.nextCursor;       // undefined on the last page
await page.getNextPage();
for await (const job of page) { /* every job of every page, fetched lazily */ }
```

`wbx.sandboxes.list()` and `wbx.templates.list()` return everything at once (the API does not page them).

## Runtimes

The SDK uses only Web standard APIs – `fetch`, `Request`/`Response`, `ReadableStream`,
`TextEncoder`/`TextDecoder`, `AbortController` and Web Crypto – with no `node:` imports and no
`Buffer`. It runs on Node.js ≥ 20, Deno, Bun and edge runtimes (Cloudflare Workers, Vercel
Edge). It is ESM only: all supported Node.js versions can `import` it, and Node.js ≥ 20.19 /
22.12 can also `require()` it.

Do not ship an API key to a browser: requests from a web page should go through your own
backend.

## Versioning and compatibility

The SDK follows [semantic versioning](https://semver.org). While it is 0.x, a **minor**
release (0.1 → 0.2) may contain breaking changes, which are listed in the
[changelog](CHANGELOG.md); patch releases (0.1.0 → 0.1.1) are always compatible. Pin
`~0.1.0` if you want only fixes. The REST API itself is versioned by its `/v1/` prefix and
changes there are additive, so an older SDK keeps working against a newer server; new record
fields appear in the `info` / `data` objects before the SDK types them. Node.js versions are
supported while they are maintained upstream.

## Links

- Documentation: https://sandbox.wbx.cz/docs (TypeScript SDK: https://sandbox.wbx.cz/docs/sdk/typescript)
- REST API reference: https://sandbox.wbx.cz/docs/api
- Python SDK: https://pypi.org/project/wbxsandbox/
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- License: [MIT](LICENSE)
