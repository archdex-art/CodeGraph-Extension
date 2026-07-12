import { describe, expect, it } from "vitest";
import type { RepoSummary } from "./api/types.js";
import { findMatchingRepo, normalizeGitUrl } from "./repoMatching.js";

describe("normalizeGitUrl", () => {
  it("normalizes an https URL with a .git suffix", () => {
    expect(normalizeGitUrl("https://github.com/expressjs/express.git")).toBe("github.com/expressjs/express");
  });

  it("normalizes an https URL without a .git suffix the same way", () => {
    expect(normalizeGitUrl("https://github.com/expressjs/express")).toBe("github.com/expressjs/express");
  });

  it("normalizes an SSH remote to match the equivalent https form", () => {
    expect(normalizeGitUrl("git@github.com:expressjs/express.git")).toBe("github.com/expressjs/express");
  });

  it("is case-insensitive on host and path", () => {
    expect(normalizeGitUrl("https://GitHub.com/ExpressJS/Express.git")).toBe("github.com/expressjs/express");
  });

  it("strips a trailing slash", () => {
    expect(normalizeGitUrl("https://github.com/expressjs/express/")).toBe("github.com/expressjs/express");
  });
});

describe("findMatchingRepo", () => {
  const repos: RepoSummary[] = [
    { id: "r1", url: "https://github.com/expressjs/express.git", name: "express", status: "done", sourceType: "git", score: 90, createdAt: 0, finishedAt: 1 },
    { id: "r2", url: "https://github.com/facebook/react", name: "react", status: "done", sourceType: "git", score: 95, createdAt: 0, finishedAt: 1 },
  ];

  it("matches an SSH remote against an https-indexed repo", () => {
    const match = findMatchingRepo(repos, "git@github.com:expressjs/express.git");
    expect(match?.id).toBe("r1");
  });

  it("returns undefined when nothing matches", () => {
    expect(findMatchingRepo(repos, "https://github.com/someone/unrelated.git")).toBeUndefined();
  });
});
