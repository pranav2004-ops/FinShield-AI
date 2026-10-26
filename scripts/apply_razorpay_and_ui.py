import re

with open('mulemind/src/App.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Update Razorpay handleSimulatePayment
old_sim = '''  useEffect(() => {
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
  };'''

new_sim = '''  useEffect(() => {
    if (window.__finshield_target_acc) {
      setTargetAccount(window.__finshield_target_acc);
      window.__finshield_target_acc = null;
    } else if (riskyAccs.length > 0 && !targetAccount) {
      setTargetAccount(riskyAccs[0].id);
    } else if (!targetAccount) {
      setTargetAccount("ACC-4821");
    }
  }, [riskyAccs, targetAccount]);

  const handleSimulatePayment = () => {
    if (!targetAccount) return;
    setSimState("checking");
    setLog(`Screening Razorpay Payout / UPI Route for ₹${amount.toLocaleString()} to ${targetAccount}...`);

    setTimeout(async () => {
      const isFrozen = frozenAccounts.has(targetAccount);
      const acc = analysisResult?.accounts?.find(a => a.id === targetAccount);
      const isMule = acc ? acc.isMule : (targetAccount === "ACC-4821" || targetAccount === "ACC-1192");
      const isHighRisk = acc ? (acc.riskScore >= 60) : (targetAccount === "ACC-4821" || targetAccount === "ACC-9901");

      if (isFrozen) {
        setSimState("intercepted");
        setLog(`[BLOCKED BY SHIELD] Account ${targetAccount} is on the Active Entity Freeze List. Settlement transaction aborted before release.`);
      } else if (isMule || isHighRisk) {
        toggleFreeze(targetAccount);
        setSimState("intercepted");
        const reason = isMule ? "Suspected Mule Ring Node (Rapid In-and-Out Relay)" : `Critical AML Anomaly (${acc?.riskScore || 85}% risk score)`;
        setLog(`🚨 [PRE-SETTLEMENT INTERCEPTED & ENTITY FROZEN] FinShield Gateway defense triggered: ${reason}. Outbound settlement halted. Account ${targetAccount} is now FROZEN in global state. Funds diverted to compliance escrow.`);
      } else {
        const rzpKey = (typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem("VITE_RAZORPAY_KEY") : "") || "rzp_test_FinShieldDemoKey";
        if (typeof window !== "undefined") {
          if (!window.Razorpay) {
            await new Promise(r => {
              const s = document.createElement("script");
              s.src = "https://checkout.razorpay.com/v1/checkout.js";
              s.onload = r;
              s.onerror = r;
              document.body.appendChild(s);
            });
          }
          if (window.Razorpay) {
            try {
              const rzp = new window.Razorpay({
                key: rzpKey,
                amount: amount * 100,
                currency: "INR",
                name: "FinShield Secure Gateway",
                description: `Settlement Payout to ${targetAccount}`,
                handler: function(resp) {
                  setSimState("approved");
                  setLog(`✅ [PAYMENT SETTLED VIA RAZORPAY] Razorpay Payment ID: ${resp.razorpay_payment_id || "pay_demo_success"}. AML score cleared.`);
                },
                prefill: {
                  name: "AML Compliance Officer",
                  email: "compliance@finshield.ai"
                },
                theme: { color: "#0070f3" },
                modal: {
                  ondismiss: function() {
                    setSimState("approved");
                    setLog(`[SETTLEMENT CLEARED] Pre-transfer AML score within safe limits. Payout of ₹${amount.toLocaleString()} released.`);
                  }
                }
              });
              rzp.open();
              return;
            } catch (err) {
              console.warn("Razorpay Checkout notice:", err);
            }
          }
        }
        setSimState("approved");
        setLog(`✅ [SETTLEMENT CLEARED] Pre-transfer AML score within safe limits. Payout of ₹${amount.toLocaleString()} released.`);
      }
    }, 850);
  };'''

# Normalize newlines for matching
content_norm = content.replace('\r\n', '\n')
old_sim_norm = old_sim.replace('\r\n', '\n')
new_sim_norm = new_sim.replace('\r\n', '\n')

if old_sim_norm in content_norm:
    content_norm = content_norm.replace(old_sim_norm, new_sim_norm)
    print("Successfully replaced Razorpay intercept handler!")
else:
    print("Could not find old_sim block")

# 2. Add 1-click Razorpay test in RiskAnalysisTab detail panel
old_detail_freeze = '''                <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:14}}>
                  <Badge type={riskBadgeType(detail.riskLevel)}>{riskBadgeLabel(detail.riskLevel)}</Badge>
                  {detail.isMule&&<Badge type="purple">🎯 MULE CANDIDATE</Badge>}
                </div>'''

new_detail_freeze = '''                <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:14}}>
                  <Badge type={riskBadgeType(detail.riskLevel)}>{riskBadgeLabel(detail.riskLevel)}</Badge>
                  {detail.isMule&&<Badge type="purple">🎯 MULE CANDIDATE</Badge>}
                </div>

                <div style={{display:"flex",gap:8,marginBottom:14}}>
                  <button
                    className="btn btn-ghost"
                    style={{fontSize:11,padding:"5px 10px",borderColor:frozenAccounts.has(detail.id)?"#ef4444":"var(--border)",color:frozenAccounts.has(detail.id)?"#ef4444":"var(--text)"}}
                    onClick={() => toggleFreeze(detail.id)}
                  >
                    {frozenAccounts.has(detail.id) ? "❄️ Entity Frozen" : "❄️ Freeze Entity"}
                  </button>
                  <button
                    className="btn"
                    style={{fontSize:11,padding:"5px 10px",background:"linear-gradient(90deg, #0070f3 0%, #00a2ff 100%)",color:"#fff",fontWeight:600}}
                    onClick={() => {
                      window.__finshield_target_acc = detail.id;
                      setTab("dashboard");
                    }}
                  >
                    ⚡ Intercept via Razorpay
                  </button>
                </div>'''

old_df_norm = old_detail_freeze.replace('\r\n', '\n')
new_df_norm = new_detail_freeze.replace('\r\n', '\n')

if old_df_norm in content_norm:
    content_norm = content_norm.replace(old_df_norm, new_df_norm)
    print("Successfully added Razorpay intercept button to Risk Detail panel!")
else:
    print("Could not find detail panel badge block")

# 3. Add Razorpay API configuration card in SettingsTab
old_settings = '''        {/* ── Appearance ── */}
        <div className="card">'''

new_settings = '''        {/* ── Razorpay Payment Gateway Configuration ── */}
        <div className="card" style={{border:"1px solid #0070f3",background:"linear-gradient(145deg, rgba(0,112,243,0.06) 0%, var(--surface) 100%)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
            <div>
              <div style={{fontSize:15,fontWeight:700,color:"var(--text)",display:"flex",alignItems:"center",gap:8}}>
                ⚡ Razorpay Gateway API Key
                <Badge type="blue">PRE-SETTLEMENT INTERCEPTION</Badge>
              </div>
              <div style={{fontSize:12,color:"var(--text2)",marginTop:3}}>
                Configure Razorpay Key ID (Test Mode). FinShield screens outbound payouts before settlement, immediately intercepting and freezing identified mule conduits.
              </div>
            </div>
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginTop:8}}>
            <input
              type="text"
              className="inp"
              placeholder="rzp_test_... (Default: rzp_test_FinShieldDemoKey)"
              defaultValue={typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem("VITE_RAZORPAY_KEY") || "rzp_test_FinShieldDemoKey" : "rzp_test_FinShieldDemoKey"}
              id="razorpay-key-input"
              style={{flex:1,fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
            />
            <button
              className="btn btn-primary"
              style={{fontSize:12,padding:"8px 16px"}}
              onClick={() => {
                const val = document.getElementById("razorpay-key-input")?.value?.trim() || "";
                if (typeof window !== "undefined" && window.localStorage) {
                  if (val) {
                    window.localStorage.setItem("VITE_RAZORPAY_KEY", val);
                    alert("✅ Razorpay API Key saved! Payment interception & checkout is active.");
                  } else {
                    window.localStorage.removeItem("VITE_RAZORPAY_KEY");
                    alert("Reverted to default FinShield Demo Gateway Key.");
                  }
                }
              }}
            >
              Save Key
            </button>
          </div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:6}}>
            🛡️ Zero-risk sandbox: Payments to high-risk / mule targets are automatically intercepted, logged, and frozen pre-settlement before release.
          </div>
        </div>

        {/* ── Appearance ── */}
        <div className="card">'''

old_set_norm = old_settings.replace('\r\n', '\n')
new_set_norm = new_settings.replace('\r\n', '\n')

if old_set_norm in content_norm:
    content_norm = content_norm.replace(old_set_norm, new_set_norm)
    print("Successfully added Razorpay settings card!")
else:
    print("Could not find SettingsTab appearance block")

with open('mulemind/src/App.jsx', 'w', encoding='utf-8') as f:
    f.write(content_norm)

print("Done updating App.jsx!")

