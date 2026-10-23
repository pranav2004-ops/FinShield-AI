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
 * Detect direct cycles involving `nodeId` (length-2+ cycles).
 * Returns array of cycle paths (e.g., [A, B, A]).
 * Capped at 20.
 */
export function detectCycles(nodeId, edges) {
  const cycles = [];
  const outEdges = edges.filter(e => e.from === nodeId);

  for (const e of outEdges) {
    // Check if neighbor sends back to nodeId
    const returnEdge = edges.find(e2 => e2.from === e.to && e2.to === nodeId);
    if (returnEdge) {
      cycles.push([nodeId, e.to, nodeId]);
      if (cycles.length >= 20) break;
    }
  }

  return cycles;
}

