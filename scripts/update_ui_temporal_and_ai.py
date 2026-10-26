"""
scripts/update_ui_temporal_and_ai.py
"""

with open('mulemind/src/App.jsx', 'r', encoding='utf-8') as f:
    text = f.read()

# 1. Add date and duration formatting helpers near fmtAmt
old_helpers = "const fmtAmt = n => n >= 10000000 ? `₹${(n/10000000).toFixed(2)}Cr` : n >= 100000 ? `₹${(n/100000).toFixed(1)}L` : `₹${n.toLocaleString(\"en-IN\")}`;"

new_helpers = """const fmtAmt = n => n >= 10000000 ? `₹${(n/10000000).toFixed(2)}Cr` : n >= 100000 ? `₹${(n/100000).toFixed(1)}L` : `₹${n.toLocaleString("en-IN")}`;
const fmtDate = d => {
  if (!d) return "—";
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
  } catch { return String(d); }
};
const fmtDuration = ms => {
  if (ms === null || ms === undefined || ms < 0) return "—";
  const mins = Math.round(ms / (1000 * 60));
  if (mins < 60) return `${mins} min${mins !== 1 ? "s" : ""}`;
  const hours = (ms / (1000 * 60 * 60)).toFixed(1);
  if (Number(hours) < 48) return `${hours} hrs`;
  const days = (ms / (1000 * 60 * 60 * 24)).toFixed(1);
  return `${days} days`;
};"""

if old_helpers in text:
    text = text.replace(old_helpers, new_helpers, 1)

# 2. Update analyzeTransactions to record inflows, outflows, and compute turnaround durations
old_init_acc = """    const initAcc = id => {
      if (!accs[id]) accs[id] = {
        id, sent: 0, received: 0, txCount: 0,
        destinations: new Set(), sources: new Set(),
        amounts: [], hours: [], locations: new Set(),
        cryptoExits: 0, uniqueCounterparties: new Set()
      };
    };

    initAcc(from);
    initAcc(to);

    accs[from].sent        += amt;
    accs[from].txCount     += 1;
    accs[from].amounts.push(amt);
    accs[from].destinations.add(to);
    accs[from].uniqueCounterparties.add(to);
    if (hour >= 0) accs[from].hours.push(hour);
    accs[from].locations.add(loc);
    if (to.startsWith("CRYPTO")) accs[from].cryptoExits++;

    accs[to].received   += amt;
    accs[to].sources.add(from);
    accs[to].uniqueCounterparties.add(from);"""

new_init_acc = """    const initAcc = id => {
      if (!accs[id]) accs[id] = {
        id, sent: 0, received: 0, txCount: 0,
        destinations: new Set(), sources: new Set(),
        amounts: [], hours: [], locations: new Set(),
        cryptoExits: 0, uniqueCounterparties: new Set(),
        inflows: [],
        outflows: []
      };
    };

    initAcc(from);
    initAcc(to);

    const ts = row.timestampValid && row.timestamp ? row.timestamp : null;
    const txObj = {
      from, to, amount: amt, timestamp: ts,
      txId: row.transactionId,
      location: loc,
      rawRow: row.sourceRow,
      narr: row.metadata?.NARRATION || row.metadata?.Narration || ""
    };

    accs[from].sent        += amt;
    accs[from].txCount     += 1;
    accs[from].amounts.push(amt);
    accs[from].destinations.add(to);
    accs[from].uniqueCounterparties.add(to);
    accs[from].outflows.push(txObj);
    if (hour >= 0) accs[from].hours.push(hour);
    accs[from].locations.add(loc);
    if (to.startsWith("CRYPTO")) accs[from].cryptoExits++;

    accs[to].received   += amt;
    accs[to].sources.add(from);
    accs[to].uniqueCounterparties.add(from);
    accs[to].inflows.push(txObj);"""

if old_init_acc in text:
    text = text.replace(old_init_acc, new_init_acc, 1)

# In scored map, calculate time metrics
old_scored_calc = """    const isRelayMule = fanOut >= 2 && fanIn >= 1 && acc.sent > 0 && acc.received > 0;
    const isFanOutMule = fanOut >= 3 && acc.sent > 0 && (acc.cryptoExits > 0 || nightRatio > 0.3 || acc.locations.size > 2);
    const isMuleCandidate = isRelayMule || isFanOutMule;

    return {
      id:           acc.id,
      name:         nameLookup[acc.id] || generateName(acc.id),
      txCount:      acc.txCount,
      sent:         acc.sent,
      received:     acc.received,
      netFlow:      acc.received - acc.sent,
      destinations: fanOut,
      sources:      fanIn,
      locations:    [...acc.locations],
      cryptoExits:  acc.cryptoExits,
      nightRatio:   Math.round(nightRatio * 100),
      roundRatio:   Math.round(roundRatio * 100),
      avgAmt,
      riskScore,
      riskLevel,
      flags,
      signals,      // NEW in Phase 2: explainable signal breakdown
      isMule:       isMuleCandidate && (riskLevel === "high" || riskLevel === "critical"),
      volumeShare:  Math.round(volumeShare * 100),
    };"""

new_scored_calc = """    const isRelayMule = fanOut >= 2 && fanIn >= 1 && acc.sent > 0 && acc.received > 0;
    const isFanOutMule = fanOut >= 3 && acc.sent > 0 && (acc.cryptoExits > 0 || nightRatio > 0.3 || acc.locations.size > 2);
    const isMuleCandidate = isRelayMule || isFanOutMule;

    // Temporal in-and-out turnaround calculation
    const sortedIn = acc.inflows.filter(t => t.timestamp).sort((a,b) => new Date(a.timestamp) - new Date(b.timestamp));
    const sortedOut = acc.outflows.filter(t => t.timestamp).sort((a,b) => new Date(a.timestamp) - new Date(b.timestamp));
    const firstIn = sortedIn[0]?.timestamp || null;
    const lastIn = sortedIn[sortedIn.length - 1]?.timestamp || null;
    const firstOut = sortedOut[0]?.timestamp || null;
    const lastOut = sortedOut[sortedOut.length - 1]?.timestamp || null;

    let turnaroundMs = null;
    let turnaroundSpeedLabel = "N/A";
    if (firstIn && firstOut) {
      const diff = Math.abs(new Date(firstOut).getTime() - new Date(firstIn).getTime());
      turnaroundMs = diff;
      const hours = diff / (1000 * 60 * 60);
      if (hours <= 2) turnaroundSpeedLabel = "⚡ Ultra-Fast Pass-Through (< 2h)";
      else if (hours <= 12) turnaroundSpeedLabel = "⚡ Rapid Relay (< 12h)";
      else if (hours <= 24) turnaroundSpeedLabel = "⚠️ Same-Day Dispersion (< 24h)";
      else if (hours <= 72) turnaroundSpeedLabel = "⏱️ Fast Drainage (< 3 days)";
      else turnaroundSpeedLabel = "Standard Hold Period";
    }

    return {
      id:           acc.id,
      name:         nameLookup[acc.id] || generateName(acc.id),
      txCount:      acc.txCount,
      sent:         acc.sent,
      received:     acc.received,
      netFlow:      acc.received - acc.sent,
      destinations: fanOut,
      sources:      fanIn,
      locations:    [...acc.locations],
      cryptoExits:  acc.cryptoExits,
      nightRatio:   Math.round(nightRatio * 100),
      roundRatio:   Math.round(roundRatio * 100),
      avgAmt,
      riskScore,
      riskLevel,
      flags,
      signals,
      isMule:       isMuleCandidate && (riskLevel === "high" || riskLevel === "critical"),
      volumeShare:  Math.round(volumeShare * 100),
      firstIn,
      lastIn,
      firstOut,
      lastOut,
      turnaroundMs,
      turnaroundSpeedLabel,
      inflows:      acc.inflows,
      outflows:     acc.outflows,
    };"""

if old_scored_calc in text:
    text = text.replace(old_scored_calc, new_scored_calc, 1)

# 3. Add Temporal & Duration ledger to RiskAnalysisTab detail drawer
old_detail_items = """                {[
                  ["Transactions", detail.txCount],
                  ["Volume Sent",  fmtAmt(detail.sent)],
                  ["Volume Recv",  fmtAmt(detail.received)],
                  ["Fan-Out",      `${detail.destinations} accounts`],
                  ["Night Txs",    `${detail.nightRatio}%`],
                  ["Round Amts",   `${detail.roundRatio}%`],
                  ["Locations",    detail.locations.slice(0,2).join(", ") + (detail.locations.length>2?`+${detail.locations.length-2}`:"")],
                  ["Crypto Exits", detail.cryptoExits],
                ].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"5px 0",borderBottom:"1px solid var(--border)",fontSize:12,gap:8}}>
                    <span style={{color:"var(--text3)",flexShrink:0}}>{k}</span>
                    <span style={{color:"var(--text)",fontWeight:500,fontFamily:typeof v==="number"?"'JetBrains Mono',monospace":undefined,textAlign:"right",wordBreak:"break-word"}}>{v}</span>
                  </div>
                ))}"""

new_detail_items = """                {[
                  ["Transactions", detail.txCount],
                  ["Volume Sent",  fmtAmt(detail.sent)],
                  ["Volume Recv",  fmtAmt(detail.received)],
                  ["First Inflow", fmtDate(detail.firstIn)],
                  ["First Outflow",fmtDate(detail.firstOut)],
                  ["Hold Duration",detail.turnaroundMs ? fmtDuration(detail.turnaroundMs) : "—"],
                  ["Velocity Rating", detail.turnaroundSpeedLabel],
                  ["Fan-Out",      `${detail.destinations} accounts`],
                  ["Night Txs",    `${detail.nightRatio}%`],
                  ["Round Amts",   `${detail.roundRatio}%`],
                  ["Locations",    detail.locations.slice(0,2).join(", ") + (detail.locations.length>2?`+${detail.locations.length-2}`:"")],
                  ["Crypto Exits", detail.cryptoExits],
                ].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"5px 0",borderBottom:"1px solid var(--border)",fontSize:12,gap:8}}>
                    <span style={{color:"var(--text3)",flexShrink:0}}>{k}</span>
                    <span style={{color:k.includes("Duration")?"var(--accent)":k.includes("Velocity")&&v.includes("⚡")?"#ef4444":"var(--text)",fontWeight:600,fontFamily:typeof v==="number"?"'JetBrains Mono',monospace":undefined,textAlign:"right",wordBreak:"break-word"}}>{v}</span>
                  </div>
                ))}

                {/* Temporal Cash Flow & Turnaround Callout */}
                <div style={{marginTop:12,padding:10,borderRadius:8,background:"var(--bg2)",border:"1px solid var(--border)"}}>
                  <div style={{fontSize:11,fontWeight:700,color:"var(--text)",marginBottom:4,display:"flex",alignItems:"center",gap:6}}>
                    ⏱️ In-and-Out Velocity Window
                  </div>
                  <div style={{fontSize:11,color:"var(--text2)",lineHeight:1.4}}>
                    {detail.firstIn && detail.firstOut ? (
                      <>
                        Funds received on <strong className="mono" style={{color:"#22c55e"}}>{fmtDate(detail.firstIn)}</strong> and dispersed on <strong className="mono" style={{color:"#ef4444"}}>{fmtDate(detail.firstOut)}</strong> (Turnaround: <span style={{color:"var(--accent)",fontWeight:700}}>{fmtDuration(detail.turnaroundMs)}</span>).
                      </>
                    ) : (
                      "Single-directional cash flow recorded (only incoming or outgoing detected in current batch)."
                    )}
                  </div>
                </div>"""

if old_detail_items in text:
    text = text.replace(old_detail_items, new_detail_items, 1)

# 4. In NetworkTab Node Inspector: add Inflow Time, Outflow Time, and Hold Duration
old_network_inspector_stats = """                      {[
                        {icon:"💸",label:"Sent",       val:acc?fmtAmt(acc.sent):"—",     color:"#ef4444"},
                        {icon:"💰",label:"Received",   val:acc?fmtAmt(acc.received):"—", color:"#22c55e"},
                        {icon:"🔁",label:"Transactions",val:acc?.txCount||"—",            color:"#60a5fa"},
                        {icon:"📤",label:"Fan-Out",    val:acc?`${acc.destinations} accts`:"—",color:"#f97316"},
                        {icon:"🌙",label:"Night Txs",  val:acc?`${acc.nightRatio}%`:"—",  color:"#8b5cf6"},
                        {icon:"🪙",label:"Crypto Exits",val:acc?.cryptoExits||0,          color:"#f59e0b"},
                      ].map(s=>("""

new_network_inspector_stats = """                      {[
                        {icon:"💸",label:"Sent",       val:acc?fmtAmt(acc.sent):"—",     color:"#ef4444"},
                        {icon:"💰",label:"Received",   val:acc?fmtAmt(acc.received):"—", color:"#22c55e"},
                        {icon:"⏱️",label:"Hold Duration",val:acc?.turnaroundMs?fmtDuration(acc.turnaroundMs):"—",color:"var(--accent)"},
                        {icon:"📅",label:"First Inflow", val:acc?.firstIn?fmtDate(acc.firstIn):"—",color:"#22c55e"},
                        {icon:"📤",label:"Fan-Out",    val:acc?`${acc.destinations} accts`:"—",color:"#f97316"},
                        {icon:"🌙",label:"Night Txs",  val:acc?`${acc.nightRatio}%`:"—",  color:"#8b5cf6"},
                      ].map(s=>("""

if old_network_inspector_stats in text:
    text = text.replace(old_network_inspector_stats, new_network_inspector_stats, 1)

# 5. In AITab: enrich fallbackContext and add prompt chips + copy button
old_ai_fallback_context = """  const fallbackContext = useMemo(() => ({
    summary: analysisResult?.summary,
    topRisky: analysisResult?.risky?.slice(0, 5)
  }), [analysisResult]);"""

new_ai_fallback_context = """  const fallbackContext = useMemo(() => ({
    summary: analysisResult?.summary,
    topRisky: analysisResult?.risky?.slice(0, 8),
    accounts: analysisResult?.accounts,
    graph: analysisResult?.graph
  }), [analysisResult]);"""

if old_ai_fallback_context in text:
    text = text.replace(old_ai_fallback_context, new_ai_fallback_context, 1)

# Add prompt chips and copy buttons in AITab
old_ai_input_bar = """        {/* Input box */}
        <div style={{padding:"14px 22px",borderTop:"1px solid var(--border)",background:"var(--surface)",display:"flex",gap:10,flexShrink:0}}>
          <input className="inp" style={{flex:1,fontSize:13}}
            placeholder="Ask about risk patterns, suspicious accounts, or STR compliance guidance…"
            value={inp}
            onChange={e => setInp(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); requestSend(inp); } }}
            disabled={busy}
          />
          <button className="btn btn-primary" onClick={() => requestSend(inp)} disabled={busy || !inp.trim()} style={{display:"flex",alignItems:"center",gap:6}}>
            {busy ? "Analyzing…" : <><Ic.Send/> Send</>}
          </button>
        </div>"""

new_ai_input_bar = """        {/* One-Click Quick Investigation Chips */}
        <div style={{padding:"8px 22px",background:"var(--bg2)",borderTop:"1px solid var(--border)",display:"flex",alignItems:"center",gap:8,overflowX:"auto",whiteSpace:"nowrap"}}>
          <span style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:"0.05em"}}>Forensic Chips:</span>
          {[
            { label: "📋 Draft SAR / STR Narrative", prompt: "Draft a formal Suspicious Activity Report (SAR / STR) narrative for the top flagged mule account." },
            { label: "⏱️ In-and-Out Velocity Audit", prompt: "Perform a temporal audit showing when funds came in, when they were sent, and the hold turnaround duration for suspicious accounts." },
            { label: "🎯 Top Mule Forensic Breakdown", prompt: "Explain the forensic evidence and behavioral signals that triggered mule candidate status on the highest risk account." },
            { label: "↺ Trace Circular Funds Routing", prompt: "Trace circular routing cycles and relay paths in the network graph." }
          ].map((chip, idx) => (
            <button
              key={idx}
              type="button"
              className="btn btn-ghost"
              style={{fontSize:11,padding:"3px 9px",borderRadius:12,borderColor:"var(--border)",background:"var(--surface)"}}
              onClick={() => { setInp(chip.prompt); requestSend(chip.prompt); }}
              disabled={busy}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Input box */}
        <div style={{padding:"14px 22px",borderTop:"1px solid var(--border)",background:"var(--surface)",display:"flex",gap:10,flexShrink:0}}>
          <input className="inp" style={{flex:1,fontSize:13}}
            placeholder="Ask about risk patterns, suspicious accounts, or STR compliance guidance…"
            value={inp}
            onChange={e => setInp(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); requestSend(inp); } }}
            disabled={busy}
          />
          <button className="btn btn-primary" onClick={() => requestSend(inp)} disabled={busy || !inp.trim()} style={{display:"flex",alignItems:"center",gap:6}}>
            {busy ? "Analyzing…" : <><Ic.Send/> Send</>}
          </button>
        </div>"""

if old_ai_input_bar in text:
    text = text.replace(old_ai_input_bar, new_ai_input_bar, 1)

# 6. In SettingsTab: add Gemini API Key Input Card
old_settings_header = """        {/* ── Appearance ── */}"""

new_settings_card = """        {/* ── Google Gemini API Key Configuration ── */}
        <div className="card" style={{border:"1px solid #38bdf8",background:"linear-gradient(145deg, rgba(56,189,248,0.06) 0%, var(--surface) 100%)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
            <div>
              <div style={{fontSize:15,fontWeight:700,color:"var(--text)",display:"flex",alignItems:"center",gap:8}}>
                🤖 Google Gemini AI Key
                <Badge type="blue">LLM CO-PILOT</Badge>
              </div>
              <div style={{fontSize:12,color:"var(--text2)",marginTop:3}}>
                Paste your Google Gemini API key to enable live generative AI responses in the AI Assistant tab.
              </div>
            </div>
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginTop:8}}>
            <input
              type="password"
              className="inp"
              placeholder="AIzaSy... (Saved securely in your browser's LocalStorage)"
              defaultValue={typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem("VITE_GEMINI_KEY") || "" : ""}
              id="gemini-key-input"
              style={{flex:1,fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
            />
            <button
              className="btn btn-primary"
              style={{fontSize:12,padding:"8px 16px"}}
              onClick={() => {
                const val = document.getElementById("gemini-key-input")?.value?.trim() || "";
                if (typeof window !== "undefined" && window.localStorage) {
                  if (val) {
                    window.localStorage.setItem("VITE_GEMINI_KEY", val);
                    alert("✅ Gemini API Key saved to LocalStorage! The AI Assistant will now use live Gemini 2.5 Flash.");
                  } else {
                    window.localStorage.removeItem("VITE_GEMINI_KEY");
                    alert("Cleared Gemini API Key. Reverted to Local Deterministic Forensic Engine.");
                  }
                  window.location.reload();
                }
              }}
            >
              Save Key
            </button>
          </div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:6}}>
            🔒 Privacy guarantee: Keys remain client-side only. If no key is set, FinShield-AI operates using its Deterministic Local Forensic Engine with zero external calls.
          </div>
        </div>

        {/* ── Appearance ── */}"""

if old_settings_header in text:
    text = text.replace(old_settings_header, new_settings_card, 1)

with open('mulemind/src/App.jsx', 'w', encoding='utf-8') as f:
    f.write(text)

print("Applied temporal tracking and AI upgrades successfully!")

