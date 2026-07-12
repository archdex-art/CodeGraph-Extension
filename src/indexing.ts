import type { CodeGraphClient } from "./api/client.js";
import type { Job } from "./api/types.js";

export interface PollOptions {
  readonly intervalMs?: number;
  readonly timeoutMs?: number;
  /** Injectable delay for tests — defaults to a real `setTimeout`-based sleep. */
  readonly delay?: (ms: number) => Promise<void>;
}

const DEFAULT_INTERVAL_MS = 1000;
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000; // indexing a large repo can genuinely take minutes

/**
 * `POST /api/index` returns immediately (202, fire-and-forget server-side
 * job) — this polls `GET /api/jobs/:id` until it reaches a terminal
 * status. `client` is narrowed to just `getJob` so this is testable with a
 * minimal mock rather than a full `CodeGraphClient`.
 */
export async function pollJobUntilDone(
  client: Pick<CodeGraphClient, "getJob">,
  jobId: string,
  onUpdate: (job: Job) => void,
  options: PollOptions = {},
): Promise<Job> {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const delay = options.delay ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    const job = await client.getJob(jobId);
    onUpdate(job);
    if (job.status === "done" || job.status === "error") return job;
    if (Date.now() > deadline) {
      throw new Error(`CodeGraph indexing did not finish within ${Math.round(timeoutMs / 1000)}s (last status: ${job.status})`);
    }
    await delay(intervalMs);
  }
}
