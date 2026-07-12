import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeGraphApiError, CodeGraphClient } from "./client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("CodeGraphClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds the correct URL and query string for a GET request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CodeGraphClient({ baseUrl: "http://localhost:4000" });
    await client.intelSearch("repo1", "render");

    const [calledUrl] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(calledUrl.toString()).toBe("http://localhost:4000/api/repos/repo1/intel?op=search&q=render");
  });

  it("sends a Basic Auth header when credentials are configured", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: "ok", uptime: 1, ts: 1, localAccessAllowed: false }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CodeGraphClient({ baseUrl: "http://localhost:4000", basicAuthUser: "codegraph", basicAuthPassword: "secret" });
    await client.health();

    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${Buffer.from("codegraph:secret").toString("base64")}`);
  });

  it("sends a JSON body on POST and returns the parsed response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ jobId: "j1", repoId: "r1" }, 202));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CodeGraphClient({ baseUrl: "http://localhost:4000" });
    const result = await client.startIndex({ repoUrl: "https://github.com/expressjs/express" });

    expect(result).toEqual({ jobId: "j1", repoId: "r1" });
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ repoUrl: "https://github.com/expressjs/express" });
  });

  it("throws CodeGraphApiError with the server's own error message on a non-2xx response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: "Repo not indexed yet" }, 409));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CodeGraphClient({ baseUrl: "http://localhost:4000" });
    await expect(client.runAgentSwarm("repo1")).rejects.toThrow("Repo not indexed yet");
    await expect(client.runAgentSwarm("repo1")).rejects.toBeInstanceOf(CodeGraphApiError);
  });

  it("falls back to status text when the error body isn't JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("<html>Bad Gateway</html>", { status: 502, statusText: "Bad Gateway" }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CodeGraphClient({ baseUrl: "http://localhost:4000" });
    await expect(client.health()).rejects.toThrow("502 Bad Gateway");
  });

  it("wraps a network failure in a CodeGraphApiError naming the server", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CodeGraphClient({ baseUrl: "http://localhost:4000" });
    await expect(client.health()).rejects.toThrow("Could not reach CodeGraph server at http://localhost:4000");
  });

  it("strips a trailing slash from the base URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ repos: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CodeGraphClient({ baseUrl: "http://localhost:4000/" });
    await client.listRepos();

    const [calledUrl] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(calledUrl.toString()).toBe("http://localhost:4000/api/repos");
  });
});
