import ts from "typescript";

/**
 * Approximate cyclomatic complexity of a subtree: 1 plus one per branch
 * (if/for/while/do/case/catch/ternary) and one per short-circuiting or
 * nullish logical operator. A file-level or symbol-level aggregate, not
 * exact per-path McCabe complexity (that needs a real CFG per function),
 * but a reliable, monotonic proxy for "how much branching lives here".
 */
export function estimateComplexity(root: ts.Node): number {
  let complexity = 1;

  function visit(node: ts.Node): void {
    switch (node.kind) {
      case ts.SyntaxKind.IfStatement:
      case ts.SyntaxKind.ForStatement:
      case ts.SyntaxKind.ForInStatement:
      case ts.SyntaxKind.ForOfStatement:
      case ts.SyntaxKind.WhileStatement:
      case ts.SyntaxKind.DoStatement:
      case ts.SyntaxKind.CaseClause:
      case ts.SyntaxKind.CatchClause:
      case ts.SyntaxKind.ConditionalExpression:
        complexity += 1;
        break;
      case ts.SyntaxKind.BinaryExpression: {
        const op = (node as ts.BinaryExpression).operatorToken.kind;
        if (
          op === ts.SyntaxKind.AmpersandAmpersandToken ||
          op === ts.SyntaxKind.BarBarToken ||
          op === ts.SyntaxKind.QuestionQuestionToken
        ) {
          complexity += 1;
        }
        break;
      }
      default:
        break;
    }
    ts.forEachChild(node, visit);
  }

  visit(root);
  return complexity;
}
