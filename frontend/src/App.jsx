import { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";

// ─── Neural network canvas background ───────────────────────────────────────
function NeuralCanvas() {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let animId;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener("resize", resize);

    const nodes = Array.from({ length: 60 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      r: Math.random() * 2 + 1,
      pulse: Math.random() * Math.PI * 2,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      nodes.forEach(n => {
        n.x += n.vx; n.y += n.vy; n.pulse += 0.02;
        if (n.x < 0 || n.x > canvas.width) n.vx *= -1;
        if (n.y < 0 || n.y > canvas.height) n.vy *= -1;
      });
      nodes.forEach((a, i) => {
        nodes.slice(i + 1).forEach(b => {
          const dx = a.x - b.x, dy = a.y - b.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 140) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(0,200,255,${(1 - dist / 140) * 0.15})`;
            ctx.lineWidth = 0.5;
            ctx.stroke();
          }
        });
      });
      nodes.forEach(n => {
        const glow = (Math.sin(n.pulse) + 1) / 2;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + glow * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0,200,255,${0.3 + glow * 0.5})`;
        ctx.fill();
      });
      animId = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(animId); window.removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={canvasRef} style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }} />;
}

// ─── Animated scan line ──────────────────────────────────────────────────────
function ScanLine({ active }) {
  return active ? (
    <div style={{
      position: "absolute", left: 0, right: 0, height: "3px",
      background: "linear-gradient(90deg, transparent, #00c8ff, #00ffcc, #00c8ff, transparent)",
      animation: "scan 2s ease-in-out infinite",
      boxShadow: "0 0 20px #00c8ff, 0 0 40px #00c8ff88",
      zIndex: 10,
    }} />
  ) : null;
}

// ─── Class colors ────────────────────────────────────────────────────────────
const CLASS_META = {
  Glioma:     { color: "#ff4d6d", glow: "#ff4d6d66", icon: "⚠", label: "High Risk" },
  Meningioma: { color: "#ffd166", glow: "#ffd16666", icon: "◈", label: "Moderate" },
  "No Tumor": { color: "#06d6a0", glow: "#06d6a066", icon: "✓", label: "Clear" },
  Pituitary:  { color: "#a78bfa", glow: "#a78bfa66", icon: "◉", label: "Monitor" },
};

// ─── Stat pill ───────────────────────────────────────────────────────────────
function StatPill({ label, value, color }) {
  return (
    <div style={{
      background: "rgba(255,255,255,0.03)", border: `1px solid ${color}44`,
      borderRadius: "8px", padding: "10px 16px", textAlign: "center",
      backdropFilter: "blur(10px)",
    }}>
      <div style={{ fontSize: "11px", color: "#667", letterSpacing: "2px", textTransform: "uppercase", marginBottom: "4px" }}>{label}</div>
      <div style={{ fontSize: "18px", fontWeight: 700, color, fontFamily: "'DM Mono', monospace" }}>{value}</div>
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────
export default function App() {
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [scanY, setScanY] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    setTimeout(() => setRevealed(true), 100);
  }, []);

  const handleFile = useCallback((file) => {
    if (!file || !file.type.startsWith("image/")) return;
    setImage(file);
    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError(null);
  }, []);

  const handleDrop = (e) => {
    e.preventDefault(); setDragOver(false);
    handleFile(e.dataTransfer.files[0]);
  };

  const handlePredict = async () => {
    if (!image) return;
    setLoading(true); setError(null); setResult(null);
    const formData = new FormData();
    formData.append("file", image);
    try {
      const res = await axios.post("http://localhost:8000/predict", formData);
      setTimeout(() => { setResult(res.data); setLoading(false); }, 1800);
    } catch {
      setError("Backend offline. Start uvicorn first.");
      setLoading(false);
    }
  };

  const meta = result ? (CLASS_META[result.prediction] || CLASS_META["No Tumor"]) : null;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Mono:wght@400;500&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { background: #020810; color: #e0e8ff; min-height: 100vh; font-family: 'Syne', sans-serif; overflow-x: hidden; }
        body::before {
          content: '';
          position: fixed; inset: 0; z-index: 0;
          background: radial-gradient(ellipse 80% 60% at 50% -10%, rgba(0,100,200,0.25) 0%, transparent 60%),
                      radial-gradient(ellipse 40% 30% at 10% 80%, rgba(0,200,150,0.1) 0%, transparent 50%),
                      radial-gradient(ellipse 40% 30% at 90% 70%, rgba(120,60,200,0.1) 0%, transparent 50%);
          pointer-events: none;
        }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #00c8ff44; border-radius: 2px; }

        @keyframes scan { 0%,100% { top: 0; opacity: 1; } 50% { top: calc(100% - 3px); } 80% { opacity: 1; } 85% { opacity: 0; } }
        @keyframes fadeUp { from { opacity: 0; transform: translateY(30px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pulse-ring { 0% { transform: scale(1); opacity: 1; } 100% { transform: scale(1.8); opacity: 0; } }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes blink { 0%,100% { opacity: 1; } 50% { opacity: 0.3; } }
        @keyframes bar-fill { from { width: 0%; } }
        @keyframes float { 0%,100% { transform: translateY(0px); } 50% { transform: translateY(-8px); } }
        @keyframes glitch { 0%,100% { clip-path: none; } 20% { clip-path: polygon(0 15%,100% 15%,100% 30%,0 30%); transform: translate(-2px); } 40% { clip-path: polygon(0 60%,100% 60%,100% 75%,0 75%); transform: translate(2px); } 60% { clip-path: none; transform: none; } }
        @keyframes shimmer { from { background-position: -200% center; } to { background-position: 200% center; } }

        .reveal { animation: fadeUp 0.7s cubic-bezier(.16,1,.3,1) both; }
        .reveal-2 { animation: fadeUp 0.7s .15s cubic-bezier(.16,1,.3,1) both; }
        .reveal-3 { animation: fadeUp 0.7s .3s cubic-bezier(.16,1,.3,1) both; }
        .reveal-4 { animation: fadeUp 0.7s .45s cubic-bezier(.16,1,.3,1) both; }

        .glass {
          background: rgba(5, 15, 35, 0.7);
          border: 1px solid rgba(0, 200, 255, 0.15);
          backdrop-filter: blur(24px) saturate(180%);
          -webkit-backdrop-filter: blur(24px) saturate(180%);
        }
        .glass-bright {
          background: rgba(10, 25, 60, 0.8);
          border: 1px solid rgba(0, 200, 255, 0.3);
          backdrop-filter: blur(24px);
        }
        .upload-zone {
          border: 2px dashed rgba(0, 200, 255, 0.25);
          border-radius: 16px;
          transition: all 0.3s ease;
          cursor: pointer;
          position: relative;
          overflow: hidden;
        }
        .upload-zone:hover, .upload-zone.drag { border-color: #00c8ff; background: rgba(0,200,255,0.05); }
        .upload-zone::before {
          content: '';
          position: absolute; inset: 0;
          background: linear-gradient(135deg, rgba(0,200,255,0.03) 0%, transparent 50%, rgba(0,255,200,0.03) 100%);
          pointer-events: none;
        }
        .cta-btn {
          background: linear-gradient(135deg, #00c8ff 0%, #00ffcc 100%);
          border: none; border-radius: 12px; color: #020810;
          font-family: 'Syne', sans-serif; font-weight: 700; font-size: 15px;
          letter-spacing: 1px; cursor: pointer;
          padding: 16px 32px; width: 100%;
          text-transform: uppercase;
          transition: all 0.3s ease;
          position: relative; overflow: hidden;
        }
        .cta-btn::before {
          content: '';
          position: absolute; inset: 0;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.25), transparent);
          background-size: 200%;
          animation: shimmer 2s infinite;
        }
        .cta-btn:hover { transform: translateY(-2px); box-shadow: 0 12px 40px #00c8ff44, 0 0 0 1px #00c8ff66; }
        .cta-btn:active { transform: translateY(0); }
        .cta-btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }

        .result-bar { animation: bar-fill 1.2s cubic-bezier(.16,1,.3,1) both; }
        .float-anim { animation: float 4s ease-in-out infinite; }
        .blink { animation: blink 1.4s ease-in-out infinite; }

        .corner-tl::before, .corner-tl::after,
        .corner-br::before, .corner-br::after {
          content: ''; position: absolute; width: 16px; height: 16px;
        }
        .corner-tl::before { top: -1px; left: -1px; border-top: 2px solid #00c8ff; border-left: 2px solid #00c8ff; }
        .corner-br::after { bottom: -1px; right: -1px; border-bottom: 2px solid #00c8ff; border-right: 2px solid #00c8ff; }
      `}</style>

      <NeuralCanvas />

      <div style={{ position: "relative", zIndex: 1, minHeight: "100vh", padding: "0 16px 60px" }}>

        {/* ── Header ── */}
        <header className={`reveal ${revealed ? '' : ''}`} style={{
          maxWidth: 960, margin: "0 auto", padding: "28px 0 0",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 40, height: 40, borderRadius: "10px",
              background: "linear-gradient(135deg, #00c8ff, #00ffcc)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 20, boxShadow: "0 0 20px #00c8ff55",
            }}>🧠</div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-0.5px", lineHeight: 1 }}>NeuroScan<span style={{ color: "#00c8ff" }}> AI</span></div>
              <div style={{ fontSize: 10, color: "#445", letterSpacing: "3px", textTransform: "uppercase", marginTop: 2 }}>Medical Imaging</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div className="blink" style={{ width: 8, height: 8, borderRadius: "50%", background: "#06d6a0", boxShadow: "0 0 8px #06d6a0" }} />
            <span style={{ fontSize: 11, color: "#06d6a0", fontFamily: "'DM Mono', monospace", letterSpacing: "1px" }}>SYSTEM ONLINE</span>
          </div>
        </header>

        {/* ── Hero ── */}
        <div className="reveal-2" style={{ maxWidth: 960, margin: "60px auto 48px", textAlign: "center" }}>
          <div style={{
            display: "inline-block", padding: "5px 16px",
            background: "rgba(0,200,255,0.08)", border: "1px solid rgba(0,200,255,0.25)",
            borderRadius: "99px", fontSize: 11, color: "#00c8ff",
            letterSpacing: "3px", textTransform: "uppercase", marginBottom: 20,
            fontFamily: "'DM Mono', monospace",
          }}>v2.4.1 — Deep Learning Model</div>

          <h1 style={{
            fontSize: "clamp(36px, 6vw, 72px)", fontWeight: 800,
            lineHeight: 1.05, letterSpacing: "-2px", marginBottom: 20,
          }}>
            <span style={{ color: "#ffffff", textShadow: "0 0 40px rgba(255,255,255,0.45), 0 0 80px rgba(0,200,255,0.25)", WebkitTextFillColor: "#ffffff" }}>Brain Tumor</span><br />
            <span style={{
              background: "linear-gradient(90deg, #00c8ff, #00ffcc, #00c8ff)",
              backgroundSize: "200%",
              WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
              animation: "shimmer 4s ease-in-out infinite",
            }}>Classification</span>
          </h1>
          <p style={{ fontSize: 16, color: "#6677aa", maxWidth: 480, margin: "0 auto", lineHeight: 1.7 }}>
            Upload an MRI scan. Our CNN model detects glioma, meningioma, and pituitary tumors with clinical-grade precision.
          </p>
        </div>

        {/* ── Main layout ── */}
        <div className="reveal-3" style={{
          maxWidth: 960, margin: "0 auto",
          display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20,
        }}>

          {/* Left panel */}
          <div className="glass corner-tl corner-br" style={{ borderRadius: 20, padding: 28, position: "relative" }}>
            <div style={{ fontSize: 11, color: "#00c8ff", letterSpacing: "3px", textTransform: "uppercase", fontFamily: "'DM Mono', monospace", marginBottom: 20, display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 16, height: 1, background: "#00c8ff", display: "inline-block" }} />
              Input Panel
            </div>

            {/* Upload zone */}
            <div
              className={`upload-zone ${dragOver ? "drag" : ""}`}
              style={{ padding: preview ? 0 : "48px 24px", minHeight: 240, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
              onClick={() => !preview && fileRef.current.click()}
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              {preview ? (
                <div style={{ position: "relative", width: "100%", overflow: "hidden", borderRadius: 14 }}>
                  <img src={preview} alt="MRI" style={{ width: "100%", display: "block", maxHeight: 300, objectFit: "cover" }} />
                  <ScanLine active={loading} />
                  <div style={{
                    position: "absolute", inset: 0,
                    background: "linear-gradient(to bottom, transparent 60%, rgba(2,8,16,0.8) 100%)",
                    display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: 16,
                  }}>
                    <div style={{ fontSize: 11, color: "#00c8ff", fontFamily: "'DM Mono', monospace" }}>
                      {image?.name}
                    </div>
                  </div>
                  {/* Corner brackets on image */}
                  <div style={{ position: "absolute", top: 10, left: 10, width: 20, height: 20, borderTop: "2px solid #00c8ff", borderLeft: "2px solid #00c8ff" }} />
                  <div style={{ position: "absolute", top: 10, right: 10, width: 20, height: 20, borderTop: "2px solid #00c8ff", borderRight: "2px solid #00c8ff" }} />
                  <div style={{ position: "absolute", bottom: 10, left: 10, width: 20, height: 20, borderBottom: "2px solid #00c8ff", borderLeft: "2px solid #00c8ff" }} />
                  <div style={{ position: "absolute", bottom: 10, right: 10, width: 20, height: 20, borderBottom: "2px solid #00c8ff", borderRight: "2px solid #00c8ff" }} />
                </div>
              ) : (
                <>
                  <div className="float-anim" style={{ fontSize: 48, marginBottom: 16, filter: "drop-shadow(0 0 16px #00c8ff88)" }}>🧠</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#cce", marginBottom: 8 }}>Drop MRI image here</div>
                  <div style={{ fontSize: 12, color: "#445" }}>or click to browse</div>
                  <div style={{ fontSize: 11, color: "#334", marginTop: 8, fontFamily: "'DM Mono', monospace" }}>PNG · JPG · JPEG · WEBP</div>
                </>
              )}
            </div>

            <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => handleFile(e.target.files[0])} />

            {preview && (
              <button
                onClick={() => { fileRef.current.click(); }}
                style={{ width: "100%", marginTop: 12, padding: "10px", background: "transparent", border: "1px solid rgba(0,200,255,0.2)", borderRadius: 10, color: "#00c8ff", cursor: "pointer", fontSize: 13, fontFamily: "'Syne', sans-serif", transition: "all 0.2s" }}
              >
                ↺ Change Image
              </button>
            )}

            <div style={{ marginTop: 20 }}>
              <button className="cta-btn" onClick={handlePredict} disabled={!image || loading}>
                {loading ? (
                  <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
                    <span style={{ width: 16, height: 16, border: "2px solid #020810", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }} />
                    Analyzing Neural Patterns...
                  </span>
                ) : "→ Run Analysis"}
              </button>
            </div>

            {error && (
              <div style={{ marginTop: 14, padding: "12px 16px", background: "rgba(255,77,109,0.1)", border: "1px solid rgba(255,77,109,0.3)", borderRadius: 10, fontSize: 12, color: "#ff4d6d", fontFamily: "'DM Mono', monospace" }}>
                ⚠ {error}
              </div>
            )}
          </div>

          {/* Right panel */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

            {/* Result card */}
            <div className="glass corner-tl corner-br" style={{ borderRadius: 20, padding: 28, position: "relative", flex: 1 }}>
              <div style={{ fontSize: 11, color: "#00c8ff", letterSpacing: "3px", textTransform: "uppercase", fontFamily: "'DM Mono', monospace", marginBottom: 20, display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 16, height: 1, background: "#00c8ff", display: "inline-block" }} />
                Diagnosis Output
              </div>

              {!result && !loading && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 200, gap: 12 }}>
                  <div style={{
                    width: 64, height: 64, borderRadius: "50%",
                    border: "1px solid rgba(0,200,255,0.15)",
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28,
                  }}>◎</div>
                  <div style={{ fontSize: 13, color: "#334", textAlign: "center", fontFamily: "'DM Mono', monospace" }}>Awaiting scan input</div>
                </div>
              )}

              {loading && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 200, gap: 20 }}>
                  <div style={{ position: "relative", width: 80, height: 80 }}>
                    <div style={{ position: "absolute", inset: 0, borderRadius: "50%", border: "2px solid #00c8ff22" }} />
                    <div style={{ position: "absolute", inset: 0, borderRadius: "50%", border: "2px solid transparent", borderTopColor: "#00c8ff", animation: "spin 1s linear infinite" }} />
                    <div style={{ position: "absolute", inset: 8, borderRadius: "50%", border: "2px solid transparent", borderTopColor: "#00ffcc88", animation: "spin 0.7s linear infinite reverse" }} />
                    <div style={{ position: "absolute", inset: 16, borderRadius: "50%", border: "2px solid transparent", borderTopColor: "#a78bfa88", animation: "spin 0.5s linear infinite" }} />
                    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>🧠</div>
                  </div>
                  <div style={{ fontSize: 12, color: "#00c8ff", fontFamily: "'DM Mono', monospace", letterSpacing: "2px" }}>SCANNING...</div>
                  {["Loading weights", "Preprocessing image", "Running inference"].map((t, i) => (
                    <div key={i} style={{ fontSize: 11, color: "#334", fontFamily: "'DM Mono', monospace", animation: `blink ${1 + i * 0.3}s ease-in-out infinite` }}>✓ {t}</div>
                  ))}
                </div>
              )}

              {result && meta && (
                <div style={{ animation: "fadeUp 0.6s cubic-bezier(.16,1,.3,1)" }}>
                  {/* Big result */}
                  <div style={{
                    padding: "24px", borderRadius: 14,
                    background: `linear-gradient(135deg, ${meta.color}11, ${meta.color}05)`,
                    border: `1px solid ${meta.color}33`, marginBottom: 20, textAlign: "center",
                    position: "relative", overflow: "hidden",
                  }}>
                    <div style={{ position: "absolute", top: -20, right: -20, width: 100, height: 100, borderRadius: "50%", background: `${meta.color}11`, animation: "pulse-ring 2.5s ease-out infinite" }} />
                    <div style={{ fontSize: 40, marginBottom: 8 }}>{meta.icon}</div>
                    <div style={{ fontSize: 11, color: meta.color, letterSpacing: "3px", textTransform: "uppercase", fontFamily: "'DM Mono', monospace", marginBottom: 6 }}>{meta.label}</div>
                    <div style={{ fontSize: 28, fontWeight: 800, color: meta.color, letterSpacing: "-1px" }}>{result.prediction}</div>
                  </div>

                  {/* Confidence */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: 11, color: "#556", letterSpacing: "2px", textTransform: "uppercase" }}>Confidence</span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: meta.color, fontFamily: "'DM Mono', monospace" }}>{result.confidence}%</span>
                    </div>
                    <div style={{ height: 6, background: "rgba(255,255,255,0.05)", borderRadius: 99, overflow: "hidden" }}>
                      <div className="result-bar" style={{ height: "100%", width: `${result.confidence}%`, background: `linear-gradient(90deg, ${meta.color}88, ${meta.color})`, borderRadius: 99 }} />
                    </div>
                  </div>

                  {/* All class scores */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {Object.entries(CLASS_META).map(([cls, m]) => (
                      <div key={cls} style={{
                        padding: "10px 12px", borderRadius: 10,
                        background: cls === result.prediction ? `${m.color}11` : "rgba(255,255,255,0.02)",
                        border: `1px solid ${cls === result.prediction ? m.color + "44" : "rgba(255,255,255,0.05)"}`,
                      }}>
                        <div style={{ fontSize: 10, color: m.color, marginBottom: 3, fontFamily: "'DM Mono', monospace" }}>{m.icon} {cls}</div>
                        <div style={{ fontSize: 12, color: cls === result.prediction ? "#fff" : "#445", fontWeight: cls === result.prediction ? 700 : 400 }}>
                          {cls === result.prediction ? `${result.confidence}%` : "—"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Stats row */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <StatPill label="Model" value="CNN v3" color="#00c8ff" />
              <StatPill label="Classes" value="4" color="#a78bfa" />
              <StatPill label="Input" value="224²" color="#00ffcc" />
            </div>
          </div>
        </div>

        {/* ── How it works ── */}
        <div className="reveal-4" style={{ maxWidth: 960, margin: "40px auto 0" }}>
          <div className="glass" style={{ borderRadius: 20, padding: "28px 32px" }}>
            <div style={{ fontSize: 11, color: "#00c8ff", letterSpacing: "3px", textTransform: "uppercase", fontFamily: "'DM Mono', monospace", marginBottom: 24, display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 16, height: 1, background: "#00c8ff", display: "inline-block" }} />
              Pipeline
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
              {[
                { step: "01", title: "Upload MRI", desc: "JPEG / PNG scan", icon: "⬆" },
                { step: "02", title: "Preprocess", desc: "Resize → 224×224", icon: "⚙" },
                { step: "03", title: "Inference", desc: "CNN forward pass", icon: "🧠" },
                { step: "04", title: "Diagnosis", desc: "Softmax output", icon: "✓" },
              ].map((s, i) => (
                <div key={i} style={{ padding: "16px", background: "rgba(0,200,255,0.03)", border: "1px solid rgba(0,200,255,0.1)", borderRadius: 12, position: "relative" }}>
                  <div style={{ fontSize: 24, marginBottom: 10 }}>{s.icon}</div>
                  <div style={{ fontSize: 10, color: "#00c8ff", fontFamily: "'DM Mono', monospace", marginBottom: 4 }}>{s.step}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{s.title}</div>
                  <div style={{ fontSize: 11, color: "#445" }}>{s.desc}</div>
                  {i < 3 && <div style={{ position: "absolute", right: -7, top: "50%", transform: "translateY(-50%)", color: "#00c8ff44", fontSize: 16, zIndex: 1 }}>→</div>}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ maxWidth: 960, margin: "32px auto 0", textAlign: "center", fontSize: 11, color: "#334", fontFamily: "'DM Mono', monospace", letterSpacing: "1px" }}>
          NEUROSCAN AI · AHMED AWAN · 2025 · FOR EDUCATIONAL USE
        </div>
      </div>
    </>
  );
}
