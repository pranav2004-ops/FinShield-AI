/**
 * paths.js — bounded multi-hop path exploration in a directed graph.
 *
 * Pure functions, no UI. Caps prevent exponential blowup.
 */

/** Max BFS depth for multi-hop exploration. */
export const MAX_HOP_DEPTH = 5;
/** Max paths returned per query. */
export const MAX_PATHS = 50;
/** Max neighbors shown per node in drill-down. */
export const MAX_NEIGHBORS = 30;

/**
 * Build adjacency maps from edges.
 * Returns { outbound: Map<id, id[]>, inbound: Map<id, id[]> }
 */
export function buildAdjacency(edges) {
  const outbound = new Map();
  const inbound  = new Map();

  edges.forEach(e => {
    if (!outbound.has(e.from)) outbound.set(e.from, []);
    outbound.get(e.from).push(e.to);

    if (!inbound.has(e.to)) inbound.set(e.to, []);
    inbound.get(e.to).push(e.from);
  });

  return { outbound, inbound };
}

/**
 * BFS: find all paths from `startId` up to `maxDepth` hops.
 * Returns array of path arrays (each path = [id, id, ...]).
 * Caps at MAX_PATHS total paths.
 *
 * Handles cycles: a node may not appear twice in same path.
 *
 * @param {string}  startId
 * @param {Map}     outbound   adjacency map from buildAdjacency()
 * @param {number}  maxDepth   capped at MAX_HOP_DEPTH
 * @param {number}  maxPaths   capped at MAX_PATHS
 * @returns {{ paths: string[][], truncated: boolean }}
 */
export function findPaths(startId, outbound, maxDepth = MAX_HOP_DEPTH, maxPaths = MAX_PATHS) {
  const depth = Math.min(maxDepth, MAX_HOP_DEPTH);
  const limit = Math.min(maxPaths, MAX_PATHS);

  const completedPaths = [];
  let truncated = false;

  // BFS queue: each item = current path as array
  const queue = [[startId]];

  while (queue.length > 0 && completedPaths.length < limit) {
    const path = queue.shift();
    const current = path[path.length - 1];

    const neighbors = outbound.get(current) || [];

    if (path.length > depth || neighbors.length === 0) {
      if (path.length > 1) completedPaths.push(path);
      continue;
    }

    let expanded = false;
    for (const next of neighbors) {
      if (completedPaths.length >= limit) { truncated = true; break; }
      if (path.includes(next)) {
        // Cycle: record path ending here with cycle marker
        completedPaths.push([...path, `↺${next}`]);
        continue;
      }
      queue.push([...path, next]);
      expanded = true;
    }
    // If no expansion happened and path is non-trivial, record it
    if (!expanded && path.length > 1) completedPaths.push(path);
  }

  if (queue.length > 0) truncated = true;

  return { paths: completedPaths.slice(0, limit), truncated };
}

/**
 * Get immediate neighbors of a node (inbound + outbound), with edge metadata.
 *
 * @param {string} nodeId
 * @param {Object[]} edges    raw edges from buildGraph()
 * @param {number}   cap      max neighbors returned
 * @returns {{ outgoing: EdgeInfo[], incoming: EdgeInfo[], truncated: boolean }}
 *
 * EdgeInfo { neighborId, totalAmount, txCount, txRefs }
 */
export function getNeighbors(nodeId, edges, cap = MAX_NEIGHBORS) {
  const outgoing = [];
  const incoming = [];

  for (const e of edges) {
    if (e.from === nodeId) outgoing.push({ neighborId: e.to,   totalAmount: e.totalAmount, txCount: e.txCount, txRefs: e.txRefs });
    if (e.to   === nodeId) incoming.push({ neighborId: e.from, totalAmount: e.totalAmount, txCount: e.txCount, txRefs: e.txRefs });
  }

  const truncated = outgoing.length > cap || incoming.length > cap;

  return {
    outgoing: outgoing.slice(0, cap),
    incoming: incoming.slice(0, cap),
    truncated,
  };
}

/**
 * Detect topological cycles involving `nodeId` (lengths 2 to maxDepth).
 * Returns array of cycle paths (e.g., [A, B, A] or [A, B, C, A]).
 * Capped at 20 cycles.
 *
 * @param {string} nodeId
 * @param {Array<{ from: string, to: string }>} edges
 * @param {number} [maxDepth=5]
 * @returns {Array<string[]>}
 */
export function detectCycles(nodeId, edges, maxDepth = 5, options = {}) {
  const minCycleLength = options.minCycleLength ?? 2;
  const cycles = [];
  const truncatedNodes = new Set();

  cycles.truncated = false;
  cycles.truncatedCount = 0;
  cycles.truncatedNodes = [];

  if (!nodeId || !edges) return cycles;

  // Build or reuse outbound adjacency map
  const adj = edges instanceof Map ? edges : new Map();
  if (!(edges instanceof Map)) {
    if (!Array.isArray(edges) || edges.length === 0) return cycles;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (!e || !e.from || !e.to) continue;
      let list = adj.get(e.from);
      if (!list) {
        list = [];
        adj.set(e.from, list);
      }
      list.push(e.to);
    }
  }

  // Helper for deterministic neighbor retrieval with degree truncation tracking
  const neighborCache = new Map();

  function getDeterministicNeighbors(id) {
    const cached = neighborCache.get(id);
    if (cached !== undefined) return cached;
    const raw = adj.get(id) || [];
    if (raw.length === 0) {
      neighborCache.set(id, []);
      return [];
    }
    // Deduplicate and sort lexicographically for deterministic evaluation
    const sorted = Array.from(new Set(raw)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (sorted.length > MAX_NEIGHBORS) {
      truncatedNodes.add(id);
      const sliced = sorted.slice(0, MAX_NEIGHBORS);
      neighborCache.set(id, sliced);
      return sliced;
    }
    neighborCache.set(id, sorted);
    return sorted;
  }

  // 1. Direct 2-hop round trips first (capped at MAX_NEIGHBORS) - only if minCycleLength <= 2
  const directNeighbors = getDeterministicNeighbors(nodeId);
  if (minCycleLength <= 2) {
    for (const n of directNeighbors) {
      const returnNeighbors = getDeterministicNeighbors(n);
      if (returnNeighbors.includes(nodeId)) {
        cycles.push([nodeId, n, nodeId]);
        if (cycles.length >= 20) {
          cycles.truncated = truncatedNodes.size > 0;
          cycles.truncatedCount = truncatedNodes.size;
          cycles.truncatedNodes = Array.from(truncatedNodes);
          return cycles;
        }
      }
    }
  }

  // 2. Multi-hop cycles (length 3 to maxDepth) via bounded DFS
  const visited = new Set([nodeId]);

  function dfs(curr, path) {
    if (cycles.length >= 20 || path.length > maxDepth) return;
    const neighbors = getDeterministicNeighbors(curr);
    for (const next of neighbors) {
      if (next === nodeId) {
        if (path.length >= Math.max(3, minCycleLength)) {
          cycles.push([...path, nodeId]);
          if (cycles.length >= 20) return;
        }
      } else if (!visited.has(next) && path.length < maxDepth) {
        visited.add(next);
        dfs(next, [...path, next]);
        visited.delete(next);
      }
    }
  }

  for (const n of directNeighbors) {
    if (n !== nodeId) {
      visited.add(n);
      dfs(n, [nodeId, n]);
      visited.delete(n);
      if (cycles.length >= 20) break;
    }
  }

  cycles.truncated = truncatedNodes.size > 0;
  cycles.truncatedCount = truncatedNodes.size;
  cycles.truncatedNodes = Array.from(truncatedNodes);

  return cycles;
}

/**
 * Iterative Strongly Connected Components (Tarjan's SCC) Algorithm.
 *
 * Guaranteed to detect whether any account participates in a closed cycle of
 * ANY length (including >5 hops and self-loops) in O(V + E) time without
 * recursion stack overflow.
 *
 * An account participates in a cycle IF AND ONLY IF:
 * 1. Its SCC contains > 1 node (|SCC| >= 2), OR
 * 2. It has an explicit self-loop edge (u -> u).
 *
 * @param {Array<{ from: string, to: string }> | Map<string, string[]>} edges
 * @returns {{
 *   participatingNodes: Set<string>,
 *   sccs: Array<string[]>,
 *   selfLoops: Set<string>,
 *   stats: { totalNodes: number, sccCount: number, cycleNodesCount: number }
 * }}
 */
export function computeCycleParticipationSCC(edges, options = {}) {
  const minCycleLength = options.minCycleLength ?? 2;
  const maxSccSize = options.maxSccSize ?? Infinity;
  const includeSelfLoops = options.includeSelfLoops ?? true;

  const adj = new Map();
  const allNodes = new Set();
  const selfLoops = new Set();

  const edgeList = edges instanceof Map ? null : edges;
  if (Array.isArray(edgeList)) {
    for (let i = 0; i < edgeList.length; i++) {
      const e = edgeList[i];
      if (!e || !e.from || !e.to) continue;
      allNodes.add(e.from);
      allNodes.add(e.to);
      if (e.from === e.to) selfLoops.add(e.from);
      let list = adj.get(e.from);
      if (!list) {
        list = [];
        adj.set(e.from, list);
      }
      list.push(e.to);
    }
  } else if (edges instanceof Map) {
    for (const [u, list] of edges) {
      allNodes.add(u);
      adj.set(u, list || []);
      for (const v of list || []) {
        allNodes.add(v);
        if (u === v) selfLoops.add(u);
      }
    }
  }

  const index = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const S = [];
  const sccs = [];
  const participatingNodes = new Set(includeSelfLoops ? selfLoops : []);
  let idx = 0;

  for (const node of allNodes) {
    if (index.has(node)) continue;

    // Iterative Tarjan DFS using explicit frame stack
    const callStack = [{ u: node, edgeIdx: 0, neighbors: adj.get(node) || [] }];
    index.set(node, idx);
    lowlink.set(node, idx);
    idx++;
    S.push(node);
    onStack.add(node);

    while (callStack.length > 0) {
      const top = callStack[callStack.length - 1];
      const u = top.u;

      if (top.edgeIdx < top.neighbors.length) {
        const v = top.neighbors[top.edgeIdx++];
        if (!index.has(v)) {
          index.set(v, idx);
          lowlink.set(v, idx);
          idx++;
          S.push(v);
          onStack.add(v);
          callStack.push({ u: v, edgeIdx: 0, neighbors: adj.get(v) || [] });
        } else if (onStack.has(v)) {
          lowlink.set(u, Math.min(lowlink.get(u), index.get(v)));
        }
      } else {
        // Post-order processing for node u
        callStack.pop();

        if (lowlink.get(u) === index.get(u)) {
          const scc = [];
          let w;
          do {
            w = S.pop();
            onStack.delete(w);
            scc.push(w);
          } while (w !== u);

          sccs.push(scc);
        }

        if (callStack.length > 0) {
          const parent = callStack[callStack.length - 1];
          lowlink.set(parent.u, Math.min(lowlink.get(parent.u), lowlink.get(u)));
        }
      }
    }
  }

  // Evaluate SCCs against SCC guard parameters (minCycleLength, maxSccSize)
  let oversizedSccsCount = 0;
  let suppressedNodesCount = 0;
  let excluded2CyclesCount = 0;
  const sccSizeCounts = {};

  for (let s = 0; s < sccs.length; s++) {
    const scc = sccs[s];
    const sccSize = scc.length;
    sccSizeCounts[sccSize] = (sccSizeCounts[sccSize] || 0) + 1;

    if (sccSize < minCycleLength) {
      if (sccSize === 2) excluded2CyclesCount++;
      continue;
    }

    if (sccSize > maxSccSize) {
      oversizedSccsCount++;
      suppressedNodesCount += sccSize;
      continue;
    }

    // SCC passes minCycleLength and maxSccSize guards
    for (let i = 0; i < sccSize; i++) {
      participatingNodes.add(scc[i]);
    }
  }

  return {
    participatingNodes,
    sccs,
    selfLoops,
    stats: {
      totalNodes: allNodes.size,
      sccCount: sccs.length,
      cycleNodesCount: participatingNodes.size,
      oversizedSccsCount,
      suppressedNodesCount,
      excluded2CyclesCount,
      sccSizeCounts,
    },
  };
}


