import { describe, expect, it, vi } from "vitest";
import type { Job } from "./api/types.js";
import { pollJobUntilDone } from "./indexing.js";

function job(overrides: Partial<Job>): Job {
  return { id: "j1", repoId: "r1", status: "queued", progress: 0, message: "", error: null, ...overrides };
}

describe("pollJobUntilDone", () => {
  it("polls until the job reaches 'done', reporting every intermediate update", async () => {
    const statuses: Job["status"][] = ["queued", "cloning", "indexing", "scoring", "done"];
    let call = 0;
    const client = { getJob: vi.fn().mockImplementation(() => Promise.resolve(job({ status: statuses[call++]! }))) };
    const updates: Job["status"][] = [];

    const result = await pollJobUntilDone(client, "j1", (job) => updates.push(job.status), { delay: async () => {} });

    expect(result.status).toBe("done");
    expect(updates).toEqual(statuses);
    expect(client.getJob).toHaveBeenCalledTimes(5);
  });

  it("stops polling on a terminal 'error' status", async () => {
    const client = { getJob: vi.fn().mockResolvedValue(job({ status: "error", error: "clone failed" })) };

    const result = await pollJobUntilDone(client, "j1", () => {}, { delay: async () => {} });

    expect(result.status).toBe("error");
    expect(result.error).toBe("clone failed");
    expect(client.getJob).toHaveBeenCalledTimes(1);
  });

  it("throws if the job never reaches a terminal status within the timeout", async () => {
    const client = { getJob: vi.fn().mockResolvedValue(job({ status: "indexing" })) };

    await expect(pollJobUntilDone(client, "j1", () => {}, { timeoutMs: 5, delay: async () => {} })).rejects.toThrow(/did not finish/);
  });

  it("invokes the injected delay between polls, not a real timer", async () => {
    const client = { getJob: vi.fn().mockResolvedValueOnce(job({ status: "cloning" })).mockResolvedValueOnce(job({ status: "done" })) };
    const delay = vi.fn().mockResolvedValue(undefined);

    await pollJobUntilDone(client, "j1", () => {}, { delay });

    expect(delay).toHaveBeenCalledTimes(1);
  });
});
