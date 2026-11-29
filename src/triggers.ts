/**
 * Schedules & webhooks (feature `triggers`, paid plans): a saved job – or a command in a
 * named sandbox – that runs by itself on a schedule (cron with a time zone), when its
 * webhook URL is called, or both. Each run of a job is a normal background job.
 * @module
 */

import { NotFoundError } from "./errors.js";
import type { RequestOptions, Transport } from "./http.js";
import { jobBody, type JobCreateParams } from "./jobs.js";
import type { TriggerInfo, TriggerRunInfo } from "./types.js";
import { compact, encodePath } from "./util.js";

/** Options of `wbx.triggers.create()`. */
export interface TriggerCreateParams {
  name: string;
  /** Cron (`"0 7 * * 1-5"`, `"*\/30 * * * *"`, `"@daily"`) in `timezone`. */
  schedule?: string;
  /** IANA time zone of the schedule, e.g. `Europe/Prague` (default UTC). */
  timezone?: string;
  /** Create a secret webhook URL (`webhookUrl` of the answer, shown only once). */
  webhook?: boolean;
  /** Require an HMAC-SHA256 signature of the webhook body (see {@link signWebhook}). */
  signed?: boolean;
  /** Price limit of one run in your account's currency – required for jobs. */
  maxCost?: string | number;
  /** Limit of all runs of one day (UTC). */
  maxCostPerDay?: string | number;
  /** `skip` (default): no new run while the previous one runs; `allow`: runs may overlap. */
  concurrency?: "skip" | "allow";
  /** Save it paused. */
  enabled?: boolean;
  /** The job of every run (like `wbx.jobs.create()`, without `maxCost` and `idempotencyKey`). */
  job?: Omit<JobCreateParams, "maxCost" | "idempotencyKey">;
  /** Or: a command in this named sandbox – created on the first run, later woken up with its files and memory. */
  sandbox?: { name: string; command: string; template?: string; cwd?: string; timeoutSeconds?: number };
}

/** Changes of `trigger.update()` (REST field names; `schedule: null` removes the schedule). */
export interface TriggerUpdateParams {
  name?: string;
  schedule?: { cron: string; timezone?: string } | null;
  webhook?: { enabled: boolean; signature?: "none" | "hmac-sha256" };
  /** The whole job (REST fields); without `env` the stored values are kept. */
  job?: Record<string, unknown>;
  sandbox?: { name: string; command: string; template?: string; cwd?: string; timeout_s?: number };
  concurrency?: "skip" | "allow";
  max_cost?: string | null;
  max_cost_per_day?: string | null;
  enabled?: boolean;
}

/** A trigger. Obtain one from `wbx.triggers.create()`, `.get()` or `.list()`. */
export class Trigger {
  /** Trigger ID (`trg_…`). */
  readonly id: string;
  /** The API record as last seen. */
  info: TriggerInfo;
  private readonly t: Transport;

  /** Not meant to be called directly – use the {@link WBX} client. */
  constructor(t: Transport, info: TriggerInfo) {
    this.t = t;
    this.id = info.id;
    this.info = info;
  }

  get name(): string {
    return this.info.name;
  }

  /** `active`, `paused` or `inactive` (see `info.inactive_reason`). */
  get status(): string {
    return this.info.status;
  }

  /** Next scheduled run times (RFC 3339, UTC). */
  get nextRuns(): string[] {
    return this.info.next_runs ?? [];
  }

  /** The secret webhook URL – only right after create / rotateSecret. */
  get webhookUrl(): string | undefined {
    return this.info.webhook_url || undefined;
  }

  /** The signing secret – only right after create / rotateSecret. */
  get signingSecret(): string | undefined {
    return this.info.signing_secret || undefined;
  }

  private path(suffix = ""): string {
    return `/v1/triggers/${encodePath(this.id)}${suffix}`;
  }

  /** Changes fields; the record is updated in place. */
  async update(changes: TriggerUpdateParams, options?: RequestOptions): Promise<this> {
    const { data } = await this.t.json<TriggerInfo>({ method: "PATCH", path: this.path(), json: changes, options });
    this.info = { ...data, webhook_url: data.webhook_url ?? this.info.webhook_url, signing_secret: data.signing_secret ?? this.info.signing_secret };
    return this;
  }

  /** Stops starting runs (the trigger stays saved). */
  pause(options?: RequestOptions): Promise<this> {
    return this.update({ enabled: false }, options);
  }

  /** Runs again on its schedule and webhook (also resets the failure counter). */
  resume(options?: RequestOptions): Promise<this> {
    return this.update({ enabled: true }, options);
  }

  /** Starts one run now (409 while the previous one runs with concurrency `skip`). */
  async run(options?: RequestOptions): Promise<TriggerRunInfo> {
    const { data } = await this.t.json<TriggerRunInfo>({ method: "POST", path: this.path("/run"), options });
    return data;
  }

  /** The last 50 runs, newest first. */
  async runs(options?: RequestOptions): Promise<TriggerRunInfo[]> {
    const { data } = await this.t.json<{ runs?: TriggerRunInfo[] }>({ method: "GET", path: this.path("/runs"), options });
    return data?.runs ?? [];
  }

  /** New webhook URL (and signing secret); the old ones stop working immediately. */
  async rotateSecret(options?: RequestOptions): Promise<this> {
    const { data } = await this.t.json<TriggerInfo>({ method: "POST", path: this.path("/rotate-secret"), options });
    this.info = data;
    return this;
  }

  /** Deletes the trigger. No error when it is already gone; jobs of earlier runs stay. */
  async delete(options?: RequestOptions): Promise<void> {
    try {
      await this.t.json({ method: "DELETE", path: this.path(), options });
    } catch (e) {
      if (!(e instanceof NotFoundError)) throw e;
    }
  }

  /** @internal */
  toJSON(): TriggerInfo {
    return this.info;
  }
}

/** `wbx.triggers` */
export class Triggers {
  /** Not meant to be called directly – use the {@link WBX} client. */
  constructor(private readonly t: Transport) {}

  /**
   * Saves a trigger. `FeatureDisabledError` (403) without a paid plan; 403 `schedule_too_frequent`
   * when the schedule runs more often than your plan allows; 409 `trigger_limit` at the plan's limit.
   */
  async create(p: TriggerCreateParams, options?: RequestOptions): Promise<Trigger> {
    if (!p.job === !p.sandbox) throw new TypeError("give either job or sandbox");
    const body: Record<string, unknown> = { name: p.name, concurrency: p.concurrency ?? "skip" };
    if (p.enabled === false) body.enabled = false;
    if (p.schedule) body.schedule = { cron: p.schedule, timezone: p.timezone ?? "UTC" };
    if (p.webhook) body.webhook = { enabled: true, signature: p.signed ? "hmac-sha256" : "none" };
    if (p.maxCost !== undefined) body.max_cost = String(p.maxCost);
    if (p.maxCostPerDay !== undefined) body.max_cost_per_day = String(p.maxCostPerDay);
    if (p.sandbox) {
      body.sandbox = compact({ name: p.sandbox.name, command: p.sandbox.command, template: p.sandbox.template, cwd: p.sandbox.cwd, timeout_s: p.sandbox.timeoutSeconds });
    } else if (p.job) {
      const j = p.job as JobCreateParams;
      if (j.maxCost !== undefined || j.idempotencyKey !== undefined) {
        throw new TypeError("set maxCost on the trigger; idempotencyKey is not used (every run is a new job)");
      }
      body.job = jobBody(j);
    }
    const { data } = await this.t.json<TriggerInfo>({ method: "POST", path: "/v1/triggers", json: body, options });
    return new Trigger(this.t, data);
  }

  /** Your triggers (oldest first). */
  async list(options?: RequestOptions): Promise<Trigger[]> {
    const { data } = await this.t.json<{ triggers?: TriggerInfo[] }>({ method: "GET", path: "/v1/triggers", options });
    return (data?.triggers ?? []).map((d) => new Trigger(this.t, d));
  }

  /** Your plan's limits: number of triggers and the shortest schedule interval. */
  async limits(options?: RequestOptions): Promise<{ max_triggers: number; min_interval_minutes: number }> {
    const { data } = await this.t.json<{ limits?: { max_triggers: number; min_interval_minutes: number } }>({ method: "GET", path: "/v1/triggers", options });
    return data?.limits ?? { max_triggers: 0, min_interval_minutes: 0 };
  }

  /** One trigger with its next five run times (`NotFoundError` when there is none). */
  async get(id: string, options?: RequestOptions): Promise<Trigger> {
    const { data } = await this.t.json<TriggerInfo>({ method: "GET", path: `/v1/triggers/${encodePath(id)}`, options });
    return new Trigger(this.t, data);
  }
}

/**
 * The `X-WBX-Signature` header value for a webhook body: `sha256=<hex HMAC-SHA256>`
 * (Web Crypto – Node.js 18+, Deno, Bun, browsers).
 */
export async function signWebhook(signingSecret: string, body: string | Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey("raw", enc.encode(signingSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const data = typeof body === "string" ? enc.encode(body) : body;
  const sig = new Uint8Array(await globalThis.crypto.subtle.sign("HMAC", key, data as BufferSource));
  return "sha256=" + Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}
