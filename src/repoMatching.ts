import type { RepoSummary } from "./api/types.js";

/**
 * Normalizes a git remote URL to a comparable canonical form so the same
 * repo indexed via `https://github.com/owner/repo.git`,
 * `https://github.com/owner/repo`, or `git@github.com:owner/repo.git`
 * (SSH) all match. CodeGraph itself only ever stores the `https://` form
 * it was given at index time (SSRF-guarded to public http(s) URLs), so a
 * locally-checked-out SSH remote needs this translation to find its match.
 */
export function normalizeGitUrl(url: string): string {
  const trimmed = url.trim();

  const sshMatch = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+?)(?:\.git)?\/?$/i.exec(trimmed);
  if (sshMatch) {
    const [, host, path] = sshMatch;
    return `${host!.toLowerCase()}/${path!.toLowerCase()}`;
  }

  const httpMatch = /^https?:\/\/(?:[^@/]+@)?([^/]+)\/(.+?)(?:\.git)?\/?$/i.exec(trimmed);
  if (httpMatch) {
    const [, host, path] = httpMatch;
    return `${host!.toLowerCase()}/${path!.toLowerCase()}`;
  }

  return trimmed.toLowerCase().replace(/\.git\/?$/, "").replace(/\/+$/, "");
}

/** Finds the indexed repo whose stored URL matches a local git remote, or an already-linked repo by id. */
export function findMatchingRepo(repos: readonly RepoSummary[], remoteUrl: string): RepoSummary | undefined {
  const target = normalizeGitUrl(remoteUrl);
  return repos.find((repo) => normalizeGitUrl(repo.url) === target);
}
