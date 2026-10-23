/**
 * buildGraph.js — pure graph builder from normalized transaction rows.
 *
 * Produces directed nodes + edges with aggregated metadata.
 * No UI imports. No side effects.
 */

/**
 * Build a directed graph from normalized rows.
 *
 * @param {Array}  normalizedRows  - accepted rows from normalizeRows()
 * @param {Array}  scoredAccounts  - output of analyzeTransactions().accounts
 * @returns {{ nodes: Node[], edges: Edge[], nodeMap: Object }}
 *
 * Node  { id, riskLevel, riskScore, isMule, name, txCount, sent, received }
 * Edge  { from, to, totalAmount, txCount, txRefs }
 *   txRefs = array of { transactionId, amount, timestamp }  (capped at 20)
 */
export function buildGraph(normalizedRows, scoredAccounts) {
  const rows = normalizedRows || [];
  const accounts = scoredAccounts || [];

  // Index scored accounts for O(1) lookup
  const accIndex = {};
  accounts.forEach(a => { accIndex[a.id] = a; });

  // Collect all account IDs seen in rows (covers accounts not in scoredAccounts)
  const seenIds = new Set();
  rows.forEach(r => {
    if (r.fromAccount) seenIds.add(r.fromAccount);
    if (r.toAccount)   seenIds.add(r.toAccount);
  });

  // Build node map from scored accounts; fill in unknowns from row data
  const nodeMap = {};
  accounts.forEach(a => {
    nodeMap[a.id] = {
      id:        a.id,
      riskLevel: a.riskLevel,
      riskScore: a.riskScore,
      isMule:    a.isMule,
      name:      a.name,
      txCount:   a.txCount,
      sent:      a.sent,
      received:  a.received,
      flags:     a.flags || [],
      signals:   a.signals || [],
    };
  });

  // Nodes referenced in rows but missing from scoredAccounts (receive-only or crypto exit)
  seenIds.forEach(id => {
    if (!nodeMap[id]) {
      nodeMap[id] = {
        id, riskLevel: "safe", riskScore: 0, isMule: false,
        name: id, txCount: 0, sent: 0, received: 0, flags: [], signals: [],
      };
    }
  });

  // Aggregate directed edges  key = "from|to"
  const edgeMap = {};
  rows.forEach(r => {
    if (!r.fromAccount || !r.toAccount) return;
    const key = `${r.fromAccount}|${r.toAccount}`;
    if (!edgeMap[key]) {
      edgeMap[key] = { from: r.fromAccount, to: r.toAccount, totalAmount: 0, txCount: 0, txRefs: [] };
    }
    const e = edgeMap[key];
    e.totalAmount += (typeof r.amount === "number" ? r.amount : 0);
    e.txCount     += 1;
    if (e.txRefs.length < 20) {
      e.txRefs.push({
        transactionId: r.transactionId || null,
        amount:        r.amount,
        timestamp:     r.timestamp || null,
      });
    }
  });

  const nodes = Object.values(nodeMap);
  const edges = Object.values(edgeMap);

  return { nodes, edges, nodeMap };
}

/**
 * Compute (x%, y%) layout positions using force-like circular placement.
 * Returns array of { id, x, y } parallel to nodes array.
 *
 * High-risk nodes placed closer to center. Isolated nodes on outer ring.
 */
export function layoutNodes(nodes, edges) {
  if (nodes.length === 0) return [];

  // Degree map
  const degree = {};
  nodes.forEach(n => { degree[n.id] = 0; });
  edges.forEach(e => {
    if (degree[e.from] !== undefined) degree[e.from]++;
    if (degree[e.to]   !== undefined) degree[e.to]++;
  });

  // Sort by risk (descending) then degree (descending) for stable layout
  const sorted = [...nodes].sort((a, b) => {
    const rd = b.riskScore - a.riskScore;
    if (rd !== 0) return rd;
    return (degree[b.id] || 0) - (degree[a.id] || 0);
  });

  const n = sorted.length;
  const positions = {};

  sorted.forEach((node, i) => {
    const angle = (2 * Math.PI * i) / n;
    // Radius: high-risk closer (smaller r = closer to 50% center), isolated further
    const isIsolated = (degree[node.id] || 0) === 0;
    const baseR = node.riskScore >= 65 ? 28 : node.riskScore >= 35 ? 34 : isIsolated ? 44 : 40;
    // Slight jitter based on index to avoid perfect overlap
    const r = baseR + (i % 3) * 2;
    positions[node.id] = {
      x: Math.round(50 + r * Math.cos(angle)),
      y: Math.round(50 + r * Math.sin(angle)),
    };
  });

  return nodes.map(n => ({ id: n.id, ...positions[n.id] }));
}

