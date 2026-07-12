import type {
  AIContext,
  CodeSymbol,
  FixResult,
  HealthResponse,
  Job,
  RemediationPlan,
  RepoDetail,
  RepoSummary,
} from "./types.js";

export interface CodeGraphClientOptions {
  readonly baseUrl: string;
  readonly basicAuthUser?: string;
  readonly basicAuthPassword?: string;
  readonly timeoutMs?: number;
}

/** Thrown for any non-2xx response; carries the HTTP status and the server's own error message when available. */
export class CodeGraphApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CodeGraphApiError";
  }
}

interface RequestOptions {
  readonly method?: "GET" | "POST" | "DELETE";
  readonly query?: Record<string, string | number | undefined>;
  readonly body?: unknown;
  readonly timeoutMs?: number;
}

/**
 * Thin, dependency-free HTTP client for the CodeGraph server's REST API.
 * No SDK exists upstream (this extension is the first client besides
 * CodeGraph's own Next.js frontend) — every method here corresponds 1:1
 * to a route documented in the vendored contract in `types.ts`.
 *
 * Kept free of any `vscode` import so it's unit-testable by mocking
 * global `fetch` directly, and reusable outside the extension host if
 * ever needed (a CLI, a test harness, ...).
 */
export class CodeGraphClient {
  private readonly baseUrl: string;
  private readonly authHeader: string | undefined;
  private readonly defaultTimeoutMs: number;

  constructor(options: CodeGraphClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.authHeader =
      options.basicAuthUser && options.basicAuthPassword
        ? `Basic ${Buffer.from(`${options.basicAuthUser}:${options.basicAuthPassword}`).toString("base64")}`
        : undefined;
    this.defaultTimeoutMs = options.timeoutMs ?? 15000;
  }

  async health(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/api/health");
  }

  async listRepos(): Promise<RepoSummary[]> {
    const { repos } = await this.request<{ repos: RepoSummary[] }>("/api/repos");
    return repos;
  }

  async getRepo(repoId: string): Promise<RepoDetail> {
    return this.request<RepoDetail>(`/api/repos/${encodeURIComponent(repoId)}`);
  }

  async deleteRepo(repoId: string): Promise<void> {
    await this.request<{ ok: true }>(`/api/repos/${encodeURIComponent(repoId)}`, { method: "DELETE" });
  }

  async startIndex(source: { repoUrl: string } | { localPath: string }): Promise<{ jobId: string; repoId: string }> {
    return this.request<{ jobId: string; repoId: string }>("/api/index", { method: "POST", body: source });
  }

  async getJob(jobId: string): Promise<Job> {
    return this.request<Job>(`/api/jobs/${encodeURIComponent(jobId)}`);
  }

  async intelSearch(repoId: string, query: string): Promise<CodeSymbol[]> {
    const { results } = await this.intel<{ results: CodeSymbol[] }>(repoId, "search", { q: query });
    return results;
  }

  async intelRelated(
    repoId: string,
    op: "callers" | "callees" | "members" | "impact",
    symbolId: string,
  ): Promise<{ symbol: CodeSymbol | undefined; results: CodeSymbol[] }> {
    return this.intel(repoId, op, { symbol: symbolId });
  }

  async intelCycles(repoId: string): Promise<string[][]> {
    const { cycles } = await this.intel<{ cycles: string[][] }>(repoId, "cycles");
    return cycles;
  }

  async intelDeadCode(repoId: string): Promise<CodeSymbol[]> {
    const { results } = await this.intel<{ results: CodeSymbol[] }>(repoId, "deadcode");
    return results;
  }

  async intelHubs(repoId: string): Promise<CodeSymbol[]> {
    const { results } = await this.intel<{ results: CodeSymbol[] }>(repoId, "hubs");
    return results;
  }

  async intelContext(repoId: string, query: string): Promise<AIContext> {
    return this.intel<AIContext>(repoId, "context", { q: query });
  }

  private async intel<T>(repoId: string, op: string, query: Record<string, string> = {}): Promise<T> {
    return this.request<T>(`/api/repos/${encodeURIComponent(repoId)}/intel`, { query: { op, ...query } });
  }

  /** Runs the deterministic agent swarm synchronously server-side — can take tens of seconds on a large repo. */
  async runAgentSwarm(repoId: string, timeoutMs = 120000): Promise<RemediationPlan> {
    return this.request<RemediationPlan>(`/api/repos/${encodeURIComponent(repoId)}/agents`, { timeoutMs });
  }

  /** Clones to a disposable sandbox, applies verified codemods, re-indexes to confirm no regression. Can take minutes. */
  async generateFix(repoId: string, githubToken?: string, timeoutMs = 180000): Promise<FixResult> {
    return this.request<FixResult>(`/api/repos/${encodeURIComponent(repoId)}/fix`, {
      method: "POST",
      body: githubToken ? { githubToken } : {},
      timeoutMs,
    });
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const url = new URL(path, `${this.baseUrl}/`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = { Accept: "application/json" };
    if (this.authHeader) headers.Authorization = this.authHeader;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? this.defaultTimeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method: options.method ?? "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new CodeGraphApiError(`Request to ${url.pathname} timed out`, 0);
      }
      throw new CodeGraphApiError(
        `Could not reach CodeGraph server at ${this.baseUrl} (${error instanceof Error ? error.message : String(error)})`,
        0,
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const message = await extractErrorMessage(response);
      throw new CodeGraphApiError(message, response.status);
    }

    return (await response.json()) as T;
  }
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // Body wasn't JSON (e.g. an HTML error page from a misconfigured proxy) — fall through.
  }
  return `${response.status} ${response.statusText}`;
}
