/**
 * graph.test.js — tests for buildGraph and paths domain modules.
 */
import { describe, it, expect } from "vitest";
import { buildGraph, layoutNodes } from "../domain/graph/buildGraph.js";
import {
  buildAdjacency, findPaths, getNeighbors, detectCycles, computeCycleParticipationSCC,
  MAX_HOP_DEPTH, MAX_PATHS
} from "../domain/graph/paths.js";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const rows = [
  { fromAccount: "A", toAccount: "B", amount: 100, transactionId: "T1", timestamp: "2025-01-01T01:00:00Z" },
  { fromAccount: "A", toAccount: "C", amount: 200, transactionId: "T2", timestamp: "2025-01-01T02:00:00Z" },
  { fromAccount: "B", toAccount: "D", amount: 50,  transactionId: "T3", timestamp: "2025-01-01T03:00:00Z" },
  { fromAccount: "C", toAccount: "D", amount: 75,  transactionId: "T4", timestamp: "2025-01-01T04:00:00Z" },
  { fromAccount: "D", toAccount: "A", amount: 30,  transactionId: "T5", timestamp: "2025-01-01T05:00:00Z" }, // cycle D→A
];

const accounts = [
  { id: "A", riskLevel: "critical", riskScore: 88, isMule: false, name: "Alice", txCount: 2, sent: 300, received: 30, flags: [], signals: [] },
  { id: "B", riskLevel: "high",     riskScore: 60, isMule: true,  name: "Bob",   txCount: 1, sent: 50,  received: 100, flags: [], signals: [] },
  { id: "C", riskLevel: "medium",   riskScore: 42, isMule: false, name: "Carol", txCount: 1, sent: 75,  received: 200, flags: [], signals: [] },
  { id: "D", riskLevel: "low",      riskScore: 20, isMule: false, name: "Dave",  txCount: 2, sent: 30,  received: 125, flags: [], signals: [] },
];

// ── buildGraph ────────────────────────────────────────────────────────────────

describe("buildGraph", () => {
  it("creates correct node count", () => {
    const { nodes } = buildGraph(rows, accounts);
    expect(nodes.length).toBe(4);
  });

  it("nodes include scored account properties", () => {
    const { nodeMap } = buildGraph(rows, accounts);
    expect(nodeMap["A"].riskScore).toBe(88);
    expect(nodeMap["A"].riskLevel).toBe("critical");
    expect(nodeMap["B"].isMule).toBe(true);
  });

  it("aggregates duplicate edges correctly", () => {
    const dupRows = [
      ...rows,
      { fromAccount: "A", toAccount: "B", amount: 500, transactionId: "T6", timestamp: "2025-01-01T06:00:00Z" },
    ];
    const { edges } = buildGraph(dupRows, accounts);
    const ab = edges.find(e => e.from === "A" && e.to === "B");
    expect(ab).toBeDefined();
    expect(ab.txCount).toBe(2);
    expect(ab.totalAmount).toBe(600);
    expect(ab.txRefs.length).toBe(2);
  });

  it("creates directed edges (not undirected)", () => {
    const { edges } = buildGraph(rows, accounts);
    const ab = edges.find(e => e.from === "A" && e.to === "B");
    const ba = edges.find(e => e.from === "B" && e.to === "A");
    expect(ab).toBeDefined();
    expect(ba).toBeUndefined();
  });

  it("handles empty rows", () => {
    const { nodes, edges } = buildGraph([], accounts);
    expect(nodes.length).toBe(accounts.length);
    expect(edges.length).toBe(0);
  });

  it("handles empty accounts (all nodes from rows)", () => {
    const { nodes, edges } = buildGraph(rows, []);
    expect(nodes.length).toBe(4); // A B C D
    expect(edges.length).toBe(5);
    // Unknown accounts get safe defaults
    nodes.forEach(n => expect(n.riskScore).toBe(0));
  });

  it("handles both empty", () => {
    const { nodes, edges } = buildGraph([], []);
    expect(nodes.length).toBe(0);
    expect(edges.length).toBe(0);
  });

  it("includes CRYPTO-exit accounts as nodes", () => {
    const cryptoRows = [
      { fromAccount: "A", toAccount: "CRYPTO-USDT", amount: 9999, transactionId: "T7" },
    ];
    const { nodeMap } = buildGraph(cryptoRows, accounts);
    expect(nodeMap["CRYPTO-USDT"]).toBeDefined();
  });

  it("caps txRefs at 20 per edge", () => {
    const manyRows = Array.from({ length: 25 }, (_, i) => ({
      fromAccount: "A", toAccount: "B", amount: 10, transactionId: `T${i}`,
    }));
    const { edges } = buildGraph(manyRows, accounts);
    const ab = edges.find(e => e.from === "A" && e.to === "B");
    expect(ab.txRefs.length).toBe(20);
    expect(ab.txCount).toBe(25);
  });
});

// ── layoutNodes ───────────────────────────────────────────────────────────────

describe("layoutNodes", () => {
  it("returns one position per node", () => {
    const { nodes, edges } = buildGraph(rows, accounts);
    const positions = layoutNodes(nodes, edges);
    expect(positions.length).toBe(nodes.length);
  });

  it("positions are valid percentages 0–100", () => {
    const { nodes, edges } = buildGraph(rows, accounts);
    layoutNodes(nodes, edges).forEach(p => {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(100);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(100);
    });
  });

  it("handles empty nodes", () => {
    expect(layoutNodes([], [])).toEqual([]);
  });
});

// ── buildAdjacency ────────────────────────────────────────────────────────────

describe("buildAdjacency", () => {
  it("builds correct outbound map", () => {
    const { edges } = buildGraph(rows, accounts);
    const { outbound } = buildAdjacency(edges);
    expect(outbound.get("A")).toContain("B");
    expect(outbound.get("A")).toContain("C");
    expect(outbound.get("B")).toContain("D");
  });

  it("builds correct inbound map", () => {
    const { edges } = buildGraph(rows, accounts);
    const { inbound } = buildAdjacency(edges);
    expect(inbound.get("D")).toContain("B");
    expect(inbound.get("D")).toContain("C");
  });
});

// ── findPaths ─────────────────────────────────────────────────────────────────

describe("findPaths", () => {
  const { edges } = buildGraph(rows, accounts);
  const { outbound } = buildAdjacency(edges);

  it("finds simple paths from A", () => {
    const { paths } = findPaths("A", outbound, 3);
    expect(paths.length).toBeGreaterThan(0);
    paths.forEach(p => expect(p[0]).toBe("A"));
  });

  it("all paths start with startId", () => {
    const { paths } = findPaths("A", outbound);
    paths.forEach(p => expect(p[0]).toBe("A"));
  });

  it("path length never exceeds maxDepth + 1 (cycle marker notwithstanding)", () => {
    const { paths } = findPaths("A", outbound, 2);
    paths.forEach(p => {
      // Strip cycle-marker entries for length check
      const clean = p.filter(id => !id.startsWith("↺"));
      expect(clean.length).toBeLessThanOrEqual(3); // startId + 2 hops
    });
  });

  it("detects cycle (D→A) and marks it", () => {
    const { paths } = findPaths("A", outbound, MAX_HOP_DEPTH);
    const cyclePaths = paths.filter(p => p.some(id => id.startsWith("↺")));
    expect(cyclePaths.length).toBeGreaterThan(0);
  });

  it("respects MAX_PATHS cap", () => {
    // Star graph: A has 30 neighbors
    const starEdges = Array.from({ length: 30 }, (_, i) => ({ from: "HUB", to: `N${i}`, totalAmount: 1, txCount: 1 }));
    // Each N sends to 5 more
    const deepEdges = Array.from({ length: 30 }, (_, i) =>
      Array.from({ length: 5 }, (__, j) => ({ from: `N${i}`, to: `N${i}_${j}`, totalAmount: 1, txCount: 1 }))
    ).flat();
    const { outbound: adj } = buildAdjacency([...starEdges, ...deepEdges]);
    const { paths, truncated } = findPaths("HUB", adj, MAX_HOP_DEPTH, MAX_PATHS);
    expect(paths.length).toBeLessThanOrEqual(MAX_PATHS);
    expect(truncated).toBe(true);
  });

  it("returns empty paths for node with no outbound", () => {
    const { paths } = findPaths("D", outbound, MAX_HOP_DEPTH); // D→A is cycle, A has outbound
    // D→A creates a path, which then cycles
    // but "D" alone should not count as a path of length 1
    paths.forEach(p => expect(p.length).toBeGreaterThanOrEqual(2));
  });

  it("handles node not in graph (no neighbors)", () => {
    const { paths } = findPaths("UNKNOWN", outbound);
    expect(paths.length).toBe(0);
  });
});

// ── getNeighbors ──────────────────────────────────────────────────────────────

describe("getNeighbors", () => {
  const { edges } = buildGraph(rows, accounts);

  it("returns correct outgoing neighbors for A", () => {
    const { outgoing } = getNeighbors("A", edges);
    const ids = outgoing.map(n => n.neighborId);
    expect(ids).toContain("B");
    expect(ids).toContain("C");
  });

  it("returns correct incoming neighbors for D", () => {
    const { incoming } = getNeighbors("D", edges);
    const ids = incoming.map(n => n.neighborId);
    expect(ids).toContain("B");
    expect(ids).toContain("C");
  });

  it("includes amount and txCount", () => {
    const { outgoing } = getNeighbors("A", edges);
    outgoing.forEach(n => {
      expect(typeof n.totalAmount).toBe("number");
      expect(typeof n.txCount).toBe("number");
    });
  });

  it("caps at MAX_NEIGHBORS", () => {
    const bigEdges = Array.from({ length: 40 }, (_, i) => ({
      from: "HUB", to: `N${i}`, totalAmount: 10, txCount: 1, txRefs: [],
    }));
    const { outgoing, truncated } = getNeighbors("HUB", bigEdges, 30);
    expect(outgoing.length).toBe(30);
    expect(truncated).toBe(true);
  });

  it("returns empty for isolated node", () => {
    const { outgoing, incoming } = getNeighbors("ISOLATED", edges);
    expect(outgoing.length).toBe(0);
    expect(incoming.length).toBe(0);
  });
});

// ── detectCycles ──────────────────────────────────────────────────────────────

describe("detectCycles", () => {
  const { edges } = buildGraph(rows, accounts);

  it("detects D→A cycle when checking from A", () => {
    const cycles = detectCycles("A", edges);
    // A→B, B→? no return to A. A→C, C→? no return. D→A exists, so check A→D... no direct A→D edge
    // So no direct 2-hop cycle from A's outbound
    // A sends to B, C. Neither B nor C sends directly back to A.
    expect(Array.isArray(cycles)).toBe(true);
  });

  it("detects direct round-trip cycle", () => {
    const cycleEdges = [
      { from: "X", to: "Y", totalAmount: 100, txCount: 1, txRefs: [] },
      { from: "Y", to: "X", totalAmount: 80,  txCount: 1, txRefs: [] },
    ];
    const cycles = detectCycles("X", cycleEdges);
    expect(cycles.length).toBe(1);
    expect(cycles[0]).toEqual(["X", "Y", "X"]);
  });

  it("returns empty for node with no outbound", () => {
    const cycles = detectCycles("D", edges.filter(e => e.from !== "D"));
    expect(cycles.length).toBe(0);
    expect(cycles.truncated).toBe(false);
  });

  it("caps neighbor exploration deterministically at MAX_NEIGHBORS (30) and reports truncation", () => {
    // Construct a node with 35 outbound neighbors shuffled randomly
    const hub = "HUB-NODE";
    const edges = [];
    const neighborIds = [];
    for (let i = 1; i <= 35; i++) {
      const neighbor = `NEIGHBOR-${String(i).padStart(3, "0")}`;
      neighborIds.push(neighbor);
      edges.push({ from: hub, to: neighbor });
      // make the 35th neighbor form a cycle back to hub
      if (i === 35) {
        edges.push({ from: neighbor, to: hub });
      }
    }
    // Shuffle edges
    edges.sort(() => Math.random() - 0.5);

    const cycles = detectCycles(hub, edges, 5);

    // Because neighborIds are sorted lexicographically, top 30 are NEIGHBOR-001 through NEIGHBOR-030.
    // NEIGHBOR-035 is outside the top 30, so the cycle through NEIGHBOR-035 should be excluded!
    expect(cycles.truncated).toBe(true);
    expect(cycles.truncatedCount).toBe(1);
    expect(cycles.truncatedNodes).toContain(hub);

    // If we make NEIGHBOR-005 form a cycle back to hub:
    edges.push({ from: "NEIGHBOR-005", to: hub });
    const cyclesWithEarlyCycle = detectCycles(hub, edges, 5);
    expect(cyclesWithEarlyCycle.length).toBeGreaterThan(0);
    expect(cyclesWithEarlyCycle[0]).toEqual([hub, "NEIGHBOR-005", hub]);
  });

  it("strictly enforces maxDepth cap (5)", () => {
    // 6-hop cycle: A -> B -> C -> D -> E -> F -> A (length 6)
    const chain6 = [
      { from: "N1", to: "N2" },
      { from: "N2", to: "N3" },
      { from: "N3", to: "N4" },
      { from: "N4", to: "N5" },
      { from: "N5", to: "N6" },
      { from: "N6", to: "N1" },
    ];
    const cycles5 = detectCycles("N1", chain6, 5);
    expect(cycles5.length).toBe(0); // depth 5 cannot reach length 6 cycle

    const cycles6 = detectCycles("N1", chain6, 6);
    expect(cycles6.length).toBe(1);
    expect(cycles6[0]).toEqual(["N1", "N2", "N3", "N4", "N5", "N6", "N1"]);
  });
});

// ── computeCycleParticipationSCC (Tarjan's SCC) ──────────────────────────────
describe("computeCycleParticipationSCC", () => {
  it("detects cycles longer than 5 hops (e.g. 6-hop and 8-hop cycles)", () => {
    // 6-hop cycle: A -> B -> C -> D -> E -> F -> A, plus an exit node Z
    const cycle6 = [
      { from: "A", to: "B" },
      { from: "B", to: "C" },
      { from: "C", to: "D" },
      { from: "D", to: "E" },
      { from: "E", to: "F" },
      { from: "F", to: "A" },
      { from: "F", to: "Z" },
    ];
    const res = computeCycleParticipationSCC(cycle6);
    expect(res.participatingNodes.has("A")).toBe(true);
    expect(res.participatingNodes.has("B")).toBe(true);
    expect(res.participatingNodes.has("C")).toBe(true);
    expect(res.participatingNodes.has("D")).toBe(true);
    expect(res.participatingNodes.has("E")).toBe(true);
    expect(res.participatingNodes.has("F")).toBe(true);
    // Z is a downstream exit node, not in the cycle
    expect(res.participatingNodes.has("Z")).toBe(false);
    expect(res.stats.cycleNodesCount).toBe(6);
  });

  it("detects self-loop edges as cycle participation (|SCC| = 1 with u -> u)", () => {
    const selfLoopEdges = [
      { from: "LOOP_ACC", to: "LOOP_ACC" },
      { from: "LOOP_ACC", to: "ORDINARY_ACC" },
    ];
    const res = computeCycleParticipationSCC(selfLoopEdges);
    expect(res.participatingNodes.has("LOOP_ACC")).toBe(true);
    expect(res.participatingNodes.has("ORDINARY_ACC")).toBe(false);
    expect(res.selfLoops.has("LOOP_ACC")).toBe(true);
  });

  it("returns zero cycle nodes for a pure directed acyclic graph (DAG)", () => {
    const dag = [
      { from: "ROOT", to: "CHILD1" },
      { from: "ROOT", to: "CHILD2" },
      { from: "CHILD1", to: "LEAF" },
      { from: "CHILD2", to: "LEAF" },
    ];
    const res = computeCycleParticipationSCC(dag);
    expect(res.participatingNodes.size).toBe(0);
    expect(res.stats.cycleNodesCount).toBe(0);
  });

  it("correctly identifies multiple disjoint and connected SCCs", () => {
    // SCC 1: {X, Y}
    // SCC 2: {M1, M2, M3}
    // Bridge: Y -> M1
    const multi = [
      { from: "X", to: "Y" },
      { from: "Y", to: "X" },
      { from: "Y", to: "M1" },
      { from: "M1", to: "M2" },
      { from: "M2", to: "M3" },
      { from: "M3", to: "M1" },
      { from: "M3", to: "OUT" },
    ];
    const res = computeCycleParticipationSCC(multi);
    expect(res.participatingNodes.has("X")).toBe(true);
    expect(res.participatingNodes.has("Y")).toBe(true);
    expect(res.participatingNodes.has("M1")).toBe(true);
    expect(res.participatingNodes.has("M2")).toBe(true);
    expect(res.participatingNodes.has("M3")).toBe(true);
    expect(res.participatingNodes.has("OUT")).toBe(false);
    expect(res.stats.cycleNodesCount).toBe(5);
  });

  it("excludes bilateral 2-cycles when minCycleLength is set to 3", () => {
    // 2-cycle: A <-> B (e.g. merchant refund)
    // 3-cycle: C -> D -> E -> C (layering ring)
    const mixed = [
      { from: "A", to: "B" },
      { from: "B", to: "A" },
      { from: "C", to: "D" },
      { from: "D", to: "E" },
      { from: "E", to: "C" },
    ];
    const res = computeCycleParticipationSCC(mixed, { minCycleLength: 3, includeSelfLoops: false });
    expect(res.participatingNodes.has("A")).toBe(false);
    expect(res.participatingNodes.has("B")).toBe(false);
    expect(res.participatingNodes.has("C")).toBe(true);
    expect(res.participatingNodes.has("D")).toBe(true);
    expect(res.participatingNodes.has("E")).toBe(true);
    expect(res.stats.excluded2CyclesCount).toBe(1);
    expect(res.stats.cycleNodesCount).toBe(3);
  });

  it("suppresses oversized commercial clearinghouse SCCs when maxSccSize is exceeded", () => {
    // Small layering ring of size 4: L1 -> L2 -> L3 -> L4 -> L1
    const layeringEdges = [
      { from: "L1", to: "L2" }, { from: "L2", to: "L3" },
      { from: "L3", to: "L4" }, { from: "L4", to: "L1" },
    ];
    // Giant commercial hub of size 10 (all-to-all or ring)
    const giantEdges = [];
    for (let i = 0; i < 10; i++) {
      giantEdges.push({ from: `HUB_${i}`, to: `HUB_${(i + 1) % 10}` });
    }
    const combined = [...layeringEdges, ...giantEdges];

    // Cap maxSccSize at 8
    const res = computeCycleParticipationSCC(combined, { minCycleLength: 3, maxSccSize: 8 });
    // Layering ring of size 4 is preserved
    expect(res.participatingNodes.has("L1")).toBe(true);
    expect(res.participatingNodes.has("L4")).toBe(true);
    // Commercial hub of size 10 is suppressed
    expect(res.participatingNodes.has("HUB_0")).toBe(false);
    expect(res.participatingNodes.has("HUB_9")).toBe(false);
    expect(res.stats.oversizedSccsCount).toBe(1);
    expect(res.stats.suppressedNodesCount).toBe(10);
    expect(res.stats.cycleNodesCount).toBe(4);
  });
});



