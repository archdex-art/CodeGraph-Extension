// Pure layout helpers (no React) — positions rectangular nodes for the network graph.

export interface XY {
  x: number;
  y: number;
}

export interface SimEdge {
  source: string;
  target: string;
}

/**
 * Force-directed layout: repulsion between every pair of nodes, attraction
 * along edges (Fruchterman-Reingold style), run synchronously to a settled
 * state, followed by a rectangle-collision relaxation pass so boxes never
 * overlap. Returns static `{x, y}` positions centered at the origin — the
 * graph is rendered once, not animated frame-by-frame.
 */
export function forceLayout(
  ids: string[],
  edges: SimEdge[],
  opts: { iterations?: number; collideW?: number; collideH?: number } = {},
): Map<string, XY> {
  const n = ids.length;
  if (n === 0) return new Map();
  const index = new Map(ids.map((id, i) => [id, i]));

  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);

  // Deterministic pseudo-random initial placement on a circle (avoids all nodes starting stacked at 0,0).
  for (let i = 0; i < n; i += 1) {
    const angle = (i / n) * Math.PI * 2;
    const radius = 80 + (i % 7) * 24;
    px[i] = Math.cos(angle) * radius;
    py[i] = Math.sin(angle) * radius;
  }

  const edgePairs = edges
    .map((e): [number, number] | undefined => {
      const s = index.get(e.source);
      const t = index.get(e.target);
      return s !== undefined && t !== undefined ? [s, t] : undefined;
    })
    .filter((e): e is [number, number] => e !== undefined);

  const idealSpacing = Math.max(190, 900 / Math.sqrt(n + 1));
  const iterations = opts.iterations ?? Math.min(500, 200 + n * 2);
  const maxVelocity = 60;
  let temperature = 1;

  for (let iter = 0; iter < iterations; iter += 1) {
    // Repulsion (all-pairs) — O(n^2), acceptable for the node counts a symbol graph tab realistically shows (capped upstream).
    for (let i = 0; i < n; i += 1) {
      let fx = 0;
      let fy = 0;
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        const dx = px[i]! - px[j]!;
        const dy = py[i]! - py[j]!;
        const distSq = Math.max(1, dx * dx + dy * dy);
        const force = (idealSpacing * idealSpacing) / distSq;
        const dist = Math.sqrt(distSq);
        fx += (dx / dist) * force;
        fy += (dy / dist) * force;
      }
      vx[i]! += fx * 0.02;
      vy[i]! += fy * 0.02;
    }

    // Attraction along edges.
    for (const [s, t] of edgePairs) {
      const dx = px[t]! - px[s]!;
      const dy = py[t]! - py[s]!;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const force = (dist * dist) / idealSpacing;
      const ux = dx / dist;
      const uy = dy / dist;
      vx[s]! += ux * force * 0.01;
      vy[s]! += uy * force * 0.01;
      vx[t]! -= ux * force * 0.01;
      vy[t]! -= uy * force * 0.01;
    }

    for (let i = 0; i < n; i += 1) {
      const speed = Math.sqrt(vx[i]! * vx[i]! + vy[i]! * vy[i]!);
      const capped = Math.min(speed, maxVelocity * temperature);
      if (speed > 0) {
        px[i]! += (vx[i]! / speed) * capped;
        py[i]! += (vy[i]! / speed) * capped;
      }
      vx[i]! *= 0.85;
      vy[i]! *= 0.85;
    }
    temperature *= 0.99;
  }

  if (opts.collideW && opts.collideH) {
    relaxCollisions(px, py, n, opts.collideW, opts.collideH);
  }

  // Recenter on the origin.
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += px[i]!;
    sumY += py[i]!;
  }
  const centerX = sumX / n;
  const centerY = sumY / n;

  const out = new Map<string, XY>();
  for (let i = 0; i < n; i += 1) out.set(ids[i]!, { x: px[i]! - centerX, y: py[i]! - centerY });
  return out;
}

function relaxCollisions(px: Float64Array, py: Float64Array, n: number, boxW: number, boxH: number): void {
  const passes = 40;
  for (let pass = 0; pass < passes; pass += 1) {
    let moved = false;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const dx = px[j]! - px[i]!;
        const dy = py[j]! - py[i]!;
        const overlapX = boxW - Math.abs(dx);
        const overlapY = boxH - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY) {
            const push = (overlapX / 2 + 1) * Math.sign(dx || 1);
            px[i]! -= push;
            px[j]! += push;
          } else {
            const push = (overlapY / 2 + 1) * Math.sign(dy || 1);
            py[i]! -= push;
            py[j]! += push;
          }
        }
      }
    }
    if (!moved) break;
  }
}
