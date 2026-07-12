import { describe, expect, it } from "vitest";
import type { Finding } from "./engine/types.js";
import { diagnosticMessageFor, diagnosticSeverityFor } from "./findingSeverity.js";

function finding(overrides: Partial<Finding>): Finding {
  return {
    id: "f1",
    agent: "refactor",
    severity: 3,
    confidence: 0.8,
    title: "Title",
    detail: "Detail",
    file: "a.ts",
    line: 1,
    symbol: null,
    blastRadius: 1,
    suggestedFix: "Fix it",
    effort: "S",
    ...overrides,
  };
}

describe("diagnosticSeverityFor", () => {
  it("maps P0 to Error (0)", () => {
    expect(diagnosticSeverityFor(finding({ priority: "P0" }))).toBe(0);
  });

  it("maps P1 to Warning (1)", () => {
    expect(diagnosticSeverityFor(finding({ priority: "P1" }))).toBe(1);
  });

  it("maps P2 to Information (2)", () => {
    expect(diagnosticSeverityFor(finding({ priority: "P2" }))).toBe(2);
  });

  it("maps P3 to Hint (3)", () => {
    expect(diagnosticSeverityFor(finding({ priority: "P3" }))).toBe(3);
  });

  it("forces a security finding to Error even without a computed priority", () => {
    expect(diagnosticSeverityFor(finding({ agent: "security", priority: undefined, severity: 2 }))).toBe(0);
  });

  it("degrades gracefully by raw severity when no priority was computed", () => {
    expect(diagnosticSeverityFor(finding({ agent: "refactor", priority: undefined, severity: 5 }))).toBe(0);
    expect(diagnosticSeverityFor(finding({ agent: "refactor", priority: undefined, severity: 1 }))).toBe(3);
  });
});

describe("diagnosticMessageFor", () => {
  it("includes the agent, title, detail, and suggested fix", () => {
    const message = diagnosticMessageFor(finding({ agent: "security", title: "Eval usage", detail: "Uses eval()", suggestedFix: "Use a parser instead" }));
    expect(message).toContain("[security]");
    expect(message).toContain("Eval usage");
    expect(message).toContain("Uses eval()");
    expect(message).toContain("Use a parser instead");
  });

  it("mentions corroborating agents when present", () => {
    const message = diagnosticMessageFor(finding({ corroboratedBy: ["performance", "architecture"] }));
    expect(message).toContain("corroborated by performance, architecture");
  });

  it("omits the corroboration clause when there is none", () => {
    const message = diagnosticMessageFor(finding({ corroboratedBy: [] }));
    expect(message).not.toContain("corroborated");
  });
});
