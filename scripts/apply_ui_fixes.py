import sys

with open('mulemind/src/App.jsx', 'r', encoding='utf-8') as f:
    text = f.read()

# 1. Add RazorpayInterceptCard before DashboardTab
razorpay_component = """// ─── RAZORPAY CYBER INTERCEPTION CARD ──────────────────────────────────────────
function RazorpayInterceptCard({ analysisResult, setTab }) {
  const { frozenAccounts, toggleFreeze } = useApp();
  const [targetAccount, setTargetAccount] = useState("");
  const [amount, setAmount] = useState(250000);
  const [simState, setSimState] = useState("idle"); // idle | checking | intercepted | approved
  const [log, setLog] = useState("");

  const riskyAccs = analysisResult?.risky || [];

  useEffect(() => {
    if (riskyAccs.length > 0 && !targetAccount) {
      setTargetAccount(riskyAccs[0].id);
    } else if (!targetAccount) {
      setTargetAccount("ACC-4821");
    }
  }, [riskyAccs, targetAccount]);

  const handleSimulatePayment = () => {
    if (!targetAccount) return;
    setSimState("checking");
    setLog(`Initiating Razorpay Route & Transfer API for ₹${amount.toLocaleString()} to ${targetAccount}...`);

    setTimeout(() => {
      const isFrozen = frozenAccounts.has(targetAccount);
      const acc = analysisResult?.accounts?.find(a => a.id === targetAccount);
      const isMule = acc ? acc.isMule : (targetAccount === "ACC-4821" || targetAccount === "ACC-1192");
      const isHighRisk = acc ? (acc.riskScore >= 60) : (targetAccount === "ACC-4821" || targetAccount === "ACC-9901");

      if (isFrozen) {
        setSimState("intercepted");
        setLog(`[BLOCKED BY SHIELD] Account ${targetAccount} is on the Active Entity Freeze List. Settlement transaction aborted before release.`);
      } else if (isMule || isHighRisk) {
        setSimState("intercepted");
        const reason = isMule ? "Suspected Mule Ring Node (Rapid In-and-Out Relay)" : `Critical AML Anomaly (${acc?.riskScore || 85}% risk score)`;
        setLog(`[PRE-SETTLEMENT INTERCEPTED] FinShield Gateway defense triggered: ${reason}. Settlement funds diverted to secure compliance escrow.`);
      } else {
        setSimState("approved");
        setLog(`[SETTLEMENT CLEARED] Pre-transfer AML score within safe limits. Payout of ₹${amount.toLocaleString()} released.`);
      }
    }, 850);
  };

  const isTargetFrozen = frozenAccounts.has(targetAccount);

  return (
    <div className="card" style={{border:"1px solid #0070f3",background:"linear-gradient(145deg, rgba(12,35,64,0.35) 0%, var(--surface) 100%)",position:"relative",overflow:"hidden"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:10,marginBottom:16}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <div style={{width:38,height:38,borderRadius:10,background:"#0c2340",border:"1px solid #0070f3",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18}}>
            ⚡
          </div>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <span style={{fontSize:15,fontWeight:800,color:"#38bdf8",letterSpacing:0.5}}>Razorpay Cyber Interception Simulator</span>
              <span style={{fontSize:10,fontWeight:700,background:"#0070f3",color:"#fff",padding:"2px 7px",borderRadius:4}}>GATEWAY DEFENSE</span>
            </div>
            <div style={{fontSize:12,color:"var(--text2)",marginTop:2}}>Pre-settlement routing defenses & automated fund diversion</div>
          </div>
        </div>
        <div style={{display:"flex",gap:6}}>
          {isTargetFrozen ? (
            <span style={{padding:"4px 10px",borderRadius:6,background:"rgba(239,68,68,0.2)",color:"#ef4444",border:"1px solid #ef4444",fontSize:11,fontWeight:700}}>
              ❄️ ACCOUNT FROZEN
            </span>
          ) : (
            <button
              className="btn btn-ghost"
              style={{fontSize:11,padding:"4px 10px",borderColor:"#ef4444",color:"#ef4444"}}
              onClick={() => targetAccount && toggleFreeze(targetAccount)}
            >
              ❄️ Freeze Target Entity
            </button>
          )}
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))",gap:12,marginBottom:14}}>
        <div>
          <label style={{fontSize:11,color:"var(--text2)",display:"block",marginBottom:5,fontWeight:600}}>TARGET BENEFICIARY ACCOUNT</label>
          {riskyAccs.length > 0 ? (
            <select
              className="inp"
              style={{width:"100%",fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
              value={targetAccount}
              onChange={e => { setTargetAccount(e.target.value); setSimState("idle"); }}
            >
              {riskyAccs.map(a => (
                <option key={a.id} value={a.id}>
                  {a.id} ({a.riskScore}% risk{a.isMule ? " · MULE" : ""})
                </option>
              ))}
            </select>
          ) : (
            <input
              className="inp"
              style={{width:"100%",fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
              value={targetAccount}
              placeholder="e.g. ACC-4821"
              onChange={e => { setTargetAccount(e.target.value); setSimState("idle"); }}
            />
          )}
        </div>

        <div>
          <label style={{fontSize:11,color:"var(--text2)",display:"block",marginBottom:5,fontWeight:600}}>TRANSFER AMOUNT (INR)</label>
          <div style={{display:"flex",gap:6}}>
            {[50000, 250000, 1000000].map(val => (
              <button
                key={val}
                type="button"
                className="btn btn-ghost"
                style={{
                  flex:1,
                  fontSize:11,
                  padding:"6px 4px",
                  borderColor: amount === val ? "#0070f3" : "var(--border)",
                  color: amount === val ? "#38bdf8" : "var(--text2)",
                  background: amount === val ? "rgba(0,112,243,0.15)" : "transparent"
                }}
                onClick={() => { setAmount(val); setSimState("idle"); }}
              >
                ₹{(val / 1000).toLocaleString()}K
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{display:"flex",alignItems:"center",gap:12}}>
        <button
          className="btn"
          disabled={simState === "checking"}
          onClick={handleSimulatePayment}
          style={{
            background:"linear-gradient(90deg, #0070f3 0%, #00a2ff 100%)",
            color:"#ffffff",
            fontWeight:700,
            fontSize:13,
            padding:"10px 20px",
            border:"none",
            borderRadius:8,
            boxShadow:"0 4px 14px rgba(0,112,243,0.4)",
            cursor: simState === "checking" ? "wait" : "pointer",
            display:"inline-flex",
            alignItems:"center",
            gap:8
          }}
        >
          {simState === "checking" ? (
            <>
              <div style={{width:14,height:14,border:"2px solid #fff",borderTopColor:"transparent",borderRadius:"50%",animation:"spin 0.6s linear infinite"}}/>
              Screening Payment via Razorpay Gateway...
            </>
          ) : (
            <>
              ⚡ Simulate Razorpay Gateway Payment
            </>
          )}
        </button>

        {simState !== "idle" && (
          <button className="btn btn-ghost" style={{fontSize:12}} onClick={() => setSimState("idle")}>
            Reset
          </button>
        )}
      </div>

      {simState !== "idle" && (
        <div style={{
          marginTop:14,
          padding:12,
          borderRadius:8,
          background: simState === "intercepted" ? "rgba(239,68,68,0.12)" : simState === "approved" ? "rgba(34,197,94,0.12)" : "rgba(0,112,243,0.12)",
          border: `1px solid ${simState === "intercepted" ? "#ef4444" : simState === "approved" ? "#22c55e" : "#0070f3"}`,
          display:"flex",
          alignItems:"flex-start",
          gap:10
        }}>
          <span style={{fontSize:20}}>
            {simState === "intercepted" ? "🚨" : simState === "approved" ? "✅" : "⏳"}
          </span>
          <div style={{flex:1}}>
            <div style={{
              fontSize:13,
              fontWeight:700,
              color: simState === "intercepted" ? "#ef4444" : simState === "approved" ? "#22c55e" : "#38bdf8",
              marginBottom:3
            }}>
              {simState === "intercepted" ? "FINSHIELD-AI PRE-SETTLEMENT INTERCEPTION TRIGGERED" : simState === "approved" ? "SETTLEMENT APPROVED" : "GATEWAY SCREENING IN PROGRESS"}
            </div>
            <div style={{fontSize:12,color:"var(--text)",fontFamily:"'JetBrains Mono',monospace",lineHeight:1.4}}>
              {log}
            </div>
            {simState === "intercepted" && !isTargetFrozen && (
              <button
                className="btn btn-danger"
                style={{fontSize:11,marginTop:8,padding:"4px 10px"}}
                onClick={() => toggleFreeze(targetAccount)}
              >
                ❄️ Click to Freeze {targetAccount} Instantly
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

"""

dashboard_target = 'function DashboardTab({ theme, analysisResult, setTab }) {'
if dashboard_target in text and 'function RazorpayInterceptCard' not in text:
    text = text.replace(dashboard_target, razorpay_component + dashboard_target, 1)

# 2. Add Razorpay card inside DashboardTab
charts_target = '        {/* Top risky accounts preview */}'
razorpay_mount = """        {/* Razorpay Cyber Interception Card */}
        <RazorpayInterceptCard analysisResult={analysisResult} setTab={setTab}/>

        {/* Top risky accounts preview */}"""
if charts_target in text and '<RazorpayInterceptCard' not in text:
    text = text.replace(charts_target, razorpay_mount, 1)

# 3. Fix isDemo in NetworkTab
network_target = """function NetworkTab({ analysisResult }) {
  const { frozenAccounts, toggleFreeze } = useApp();
  const [sel,      setSel]      = useState(null);"""

network_replacement = """function NetworkTab({ analysisResult }) {
  const { frozenAccounts, toggleFreeze } = useApp();
  const isDemo = !analysisResult?.graph;
  const [zoomScale, setZoomScale] = useState(100);
  const [sel,      setSel]      = useState(null);"""

if network_target in text:
    text = text.replace(network_target, network_replacement, 1)

# 4. Add Zoom slider in NetworkTab canvas header
zoom_target = """            <div style={{padding:"14px 18px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <div>
                <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Money Flow Network</div>
                <div style={{fontSize:12,color:"var(--text2)"}}>Hover nodes to inspect · Click to select · Arrows = directed fund flow</div>
              </div>
              {sel && <button className="btn btn-ghost" style={{fontSize:11,padding:"3px 9px"}} onClick={()=>setSel(null)}>✕ Deselect</button>}
            </div>"""

zoom_replacement = """            <div style={{padding:"14px 18px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
              <div>
                <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Money Flow Network</div>
                <div style={{fontSize:12,color:"var(--text2)"}}>Hover nodes to inspect · Click to select · Arrows = directed fund flow</div>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:12}}>
                <div style={{display:"flex",alignItems:"center",gap:6}}>
                  <span style={{fontSize:11,color:"var(--text2)"}}>Zoom:</span>
                  <input type="range" min={60} max={160} step={5} value={zoomScale} onChange={e=>setZoomScale(Number(e.target.value))} style={{width:80,cursor:"pointer"}}/>
                  <span className="mono" style={{fontSize:10,color:"var(--text3)",width:32}}>{zoomScale}%</span>
                </div>
                {sel && <button className="btn btn-ghost" style={{fontSize:11,padding:"3px 9px"}} onClick={()=>setSel(null)}>✕ Deselect</button>}
              </div>
            </div>"""

if zoom_target in text:
    text = text.replace(zoom_target, zoom_replacement, 1)

# 5. Add zoomScale transform inside canvas
canvas_target = """            <div ref={graphRef} onMouseLeave={()=>setTip(null)}
              style={{position:"relative",height:460,background:"var(--bg2)",borderRadius:"0 0 14px 14px",overflow:"hidden"}}>"""

canvas_replacement = """            <div ref={graphRef} onMouseLeave={()=>setTip(null)}
              style={{position:"relative",height:460,background:"var(--bg2)",borderRadius:"0 0 14px 14px",overflow:"hidden"}}>
              <div style={{position:"absolute",inset:0,transform:`scale(${zoomScale/100})`,transformOrigin:"center center",transition:"transform 0.15s ease"}}>"""

if canvas_target in text:
    text = text.replace(canvas_target, canvas_replacement, 1)

# Close inner div before legend
legend_target = """              {/* Legend */}
              <div style={{position:"absolute",bottom:12,right:12,background:"var(--surface)","""

legend_replacement = """              </div>
              {/* Legend */}
              <div style={{position:"absolute",bottom:12,right:12,background:"var(--surface)","""

if legend_target in text:
    text = text.replace(legend_target, legend_replacement, 1)

# 6. Add Hop Depth Slider in Multi-hop path finder panel
hop_target = """                  <select className="inp" style={{width:70,fontSize:12}} value={hopDepth} onChange={e=>setHopDepth(Number(e.target.value))}>
                    {[1,2,3,4,5].map(d=><option key={d} value={d}>{d} hop{d>1?"s":""}</option>)}
                  </select>
                </div>
                <button className="btn btn-primary" style={{fontSize:12,width:"100%"}} onClick={runPathFinder} disabled={!pathFrom}>Explore Paths</button>"""

hop_replacement = """                  <select className="inp" style={{width:70,fontSize:12}} value={hopDepth} onChange={e=>setHopDepth(Number(e.target.value))}>
                    {[1,2,3,4,5].map(d=><option key={d} value={d}>{d} hop{d>1?"s":""}</option>)}
                  </select>
                </div>
                <div style={{margin:"2px 0 6px 0"}}>
                  <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"var(--text2)",marginBottom:3}}>
                    <span>Hop Depth Slidebar:</span>
                    <span className="mono" style={{fontWeight:700,color:"var(--accent)"}}>{hopDepth} {hopDepth===1?"hop":"hops"}</span>
                  </div>
                  <input type="range" min={1} max={5} step={1} value={hopDepth} onChange={e=>setHopDepth(Number(e.target.value))} style={{cursor:"pointer",width:"100%"}}/>
                </div>
                <button className="btn btn-primary" style={{fontSize:12,width:"100%"}} onClick={runPathFinder} disabled={!pathFrom}>Explore Paths</button>"""

if hop_target in text:
    text = text.replace(hop_target, hop_replacement, 1)

with open('mulemind/src/App.jsx', 'w', encoding='utf-8') as f:
    f.write(text)

print("Applied UI fixes successfully!")

