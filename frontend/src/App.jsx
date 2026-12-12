import { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";
import "./App.css";
import { loadBrowserModel, predictInBrowser } from "./browserModel";

function normalizeApiUrl(url) {
  return (url || "").trim().replace(/[/]+$/, "");
}

const IS_LOCALHOST =
  typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
// Only use a FastAPI server when one is explicitly configured. On the deployed site the trained
// model runs fully in the browser, so no backend (and no localhost:8000) is required.
const ENV_API_URL = normalizeApiUrl(import.meta.env.VITE_API_URL);
const DEFAULT_API_URL = ENV_API_URL || (IS_LOCALHOST ? "http://localhost:8000" : "");
const API_STORAGE_KEY = "neuroscan_api_url";

const SAMPLE_SCANS = [
  { label: "Glioma", file: "glioma.jpg" },
  { label: "Meningioma", file: "meningioma.jpg" },
  { label: "No Tumor", file: "no_tumor.jpg" },
  { label: "Pituitary", file: "pituitary.jpg" },
];

// ─── Neural network canvas background ───────────────────────────────────────
function NeuralCanvas() {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let animId;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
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
      nodes.forEach((n) => {
        n.x += n.vx;
        n.y += n.vy;
        n.pulse += 0.02;
        if (n.x < 0 || n.x > canvas.width) n.vx *= -1;
        if (n.y < 0 || n.y > canvas.height) n.vy *= -1;
      });
      nodes.forEach((a, i) => {
        nodes.slice(i + 1).forEach((b) => {
          const dx = a.x - b.x;
          const dy = a.y - b.y;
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
      nodes.forEach((n) => {
        const glow = (Math.sin(n.pulse) + 1) / 2;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + glow * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0,200,255,${0.3 + glow * 0.5})`;
        ctx.fill();
      });
      animId = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={canvasRef} style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }} />;
}

// ─── Animated scan line ──────────────────────────────────────────────────────
function ScanLine({ active }) {
  return active ? (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        height: "3px",
        background: "linear-gradient(90deg, transparent, #00c8ff, #00ffcc, #00c8ff, transparent)",
        animation: "scan 2s ease-in-out infinite",
        boxShadow: "0 0 20px #00c8ff, 0 0 40px #00c8ff88",
        zIndex: 10,
      }}
    />
  ) : null;
}

// ─── Class colors ────────────────────────────────────────────────────────────
const CLASS_META = {
  Glioma: { color: "#ff4d6d", glow: "#ff4d6d66", icon: "⚠", label: "High Risk" },
  Meningioma: { color: "#ffd166", glow: "#ffd16666", icon: "◈", label: "Moderate" },
  "No Tumor": { color: "#06d6a0", glow: "#06d6a066", icon: "✓", label: "Clear" },
  Pituitary: { color: "#a78bfa", glow: "#a78bfa66", icon: "◉", label: "Monitor" },
};

// ─── Stat pill ───────────────────────────────────────────────────────────────
function StatPill({ label, value, color }) {
  return (
    <div
      style={{
        background: "rgba(255,255,255,0.03)",
        border: `1px solid ${color}44`,
        borderRadius: "8px",
        padding: "10px 14px",
        textAlign: "center",
        backdropFilter: "blur(10px)",
      }}
    >
      <div style={{ fontSize: "10px", color: "#667", letterSpacing: "2px", textTransform: "uppercase", marginBottom: "4px" }}>
        {label}
      </div>
      <div style={{ fontSize: "14px", fontWeight: 700, color, fontFamily: "'DM Mono', monospace" }}>{value}</div>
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

  const [apiUrl, setApiUrl] = useState(() => {
    try {
      const saved = localStorage.getItem(API_STORAGE_KEY);
      return normalizeApiUrl(saved) || DEFAULT_API_URL;
    } catch {
      return DEFAULT_API_URL;
    }
  });
  const [apiInput, setApiInput] = useState(apiUrl);
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [apiStatus, setApiStatus] = useState(apiUrl ? "checking" : "disabled"); // disabled | checking | online | offline
  const [modelStatus, setModelStatus] = useState("loading"); // loading | ready | error
  const [engineNote, setEngineNote] = useState(null);

  const fileRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    loadBrowserModel()
      .then(() => !cancelled && setModelStatus("ready"))
      .catch(() => !cancelled && setModelStatus("error"));
    return () => {
      cancelled = true;
    };
  }, []);

  const pingBackend = useCallback(async (targetUrl) => {
    const cleanUrl = normalizeApiUrl(targetUrl);
    if (!cleanUrl) {
      setApiStatus("disabled");
      return;
    }
    setApiStatus("checking");
    try {
      await axios.get(`${cleanUrl}/health`, { timeout: 5000 });
      setApiStatus("online");
    } catch {
      try {
        await axios.get(`${cleanUrl}/`, { timeout: 5000 });
        setApiStatus("online");
      } catch {
        setApiStatus("offline");
      }
    }
  }, []);

  useEffect(() => {
    pingBackend(apiUrl);
  }, [apiUrl, pingBackend]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const handleFile = useCallback((file) => {
    if (!file || !file.type.startsWith("image/")) return;
    setImage(file);
    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError(null);
    setEngineNote(null);
  }, []);

  const loadSample = async (sample) => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}samples/${sample.file}`);
      if (!res.ok) throw new Error("Sample not found");
      const blob = await res.blob();
      handleFile(new File([blob], `sample_${sample.file}`, { type: blob.type || "image/jpeg" }));
    } catch {
      setError("Could not load the sample scan. Please upload your own MRI image instead.");
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    handleFile(e.dataTransfer.files[0]);
  };

  const handleSaveApiUrl = (e) => {
    e.preventDefault();
    const cleaned = normalizeApiUrl(apiInput);
    if (!cleaned) return;
    try {
      localStorage.setItem(API_STORAGE_KEY, cleaned);
    } catch {
      // Ignore storage restrictions
    }
    setApiUrl(cleaned);
    setApiInput(cleaned);
    setShowApiConfig(false);
  };

  const handleResetApiUrl = () => {
    try {
      localStorage.removeItem(API_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
    setApiUrl(DEFAULT_API_URL);
    setApiInput(DEFAULT_API_URL);
  };

  const runBrowserPrediction = async () => {
    const data = await predictInBrowser(image);
    setModelStatus("ready");
    return { ...data, engine: "browser" };
  };

  const handlePredict = async () => {
    if (!image) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setEngineNote(null);
    try {
      if (apiUrl && apiStatus === "online") {
        try {
          const formData = new FormData();
          formData.append("file", image);
          const res = await axios.post(`${apiUrl}/predict`, formData, { timeout: 30000 });
          setResult({ ...res.data, engine: "api" });
          return;
        } catch (err) {
          const serverDetail = err?.response?.data?.detail;
          if (serverDetail) {
            setError(serverDetail);
            return;
          }
          setApiStatus("offline");
          setEngineNote("FastAPI server did not respond, so the scan was analyzed with the in-browser model.");
        }
      }
      setResult(await runBrowserPrediction());
    } catch (err) {
      setModelStatus((s) => (s === "ready" ? s : "error"));
      setError(err?.message || "Analysis failed. Please try another image.");
    } finally {
      setLoading(false);
    }
  };

  const meta = result ? CLASS_META[result.prediction] || CLASS_META["No Tumor"] : null;

  const statusMeta =
    apiStatus === "online"
      ? { color: "#06d6a0", text: "API ONLINE · FASTAPI" }
      : modelStatus === "ready"
        ? { color: "#06d6a0", text: "MODEL READY · IN-BROWSER" }
        : modelStatus === "loading"
          ? { color: "#ffd166", text: "LOADING MODEL" }
          : { color: "#ff4d6d", text: "MODEL UNAVAILABLE" };

  return (
    <>
      <NeuralCanvas />

      <div className="app-shell">
        {/* ── Header ── */}
        <header className="reveal app-header">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: "10px",
                background: "linear-gradient(135deg, #00c8ff, #00ffcc)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 20,
                boxShadow: "0 0 20px #00c8ff55",
              }}
            >
              🧠
            </div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-0.5px", lineHeight: 1 }}>
                NeuroScan<span style={{ color: "#00c8ff" }}> AI</span>
              </div>
              <div style={{ fontSize: 10, color: "#667", letterSpacing: "3px", textTransform: "uppercase", marginTop: 2 }}>
                Medical Imaging
              </div>
            </div>
          </div>

          <div className="header-controls">
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <div
                className={apiStatus === "online" || modelStatus === "ready" ? "blink" : ""}
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: statusMeta.color,
                  boxShadow: `0 0 8px ${statusMeta.color}`,
                }}
              />
              <span style={{ fontSize: 11, color: statusMeta.color, fontFamily: "'DM Mono', monospace", letterSpacing: "1px" }}>
                {statusMeta.text}
              </span>
            </div>

            <button
              type="button"
              className="api-btn"
              onClick={() => setShowApiConfig((prev) => !prev)}
            >
              {showApiConfig ? "Hide FastAPI" : "⚙ FastAPI"}
            </button>
          </div>
        </header>

        {/* ── API URL Config / Offline Help Panel ── */}
        {showApiConfig && (
          <div className="glass api-panel reveal">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 10,
              }}
            >
              <span style={{ fontSize: 11, color: "#00c8ff", letterSpacing: "2px", textTransform: "uppercase", fontFamily: "'DM Mono', monospace" }}>
                Optional FastAPI Backend
              </span>
              <span style={{ fontSize: 11, color: "#7788aa", fontFamily: "'DM Mono', monospace" }}>
                {apiUrl ? `Active: ${apiUrl}` : "Not configured · using in-browser model"}
              </span>
            </div>

            <form className="api-form" onSubmit={handleSaveApiUrl}>
              <input
                type="url"
                className="api-input"
                value={apiInput}
                onChange={(e) => setApiInput(e.target.value)}
                placeholder="https://your-backend.onrender.com"
                aria-label="Backend API URL"
              />
              <button type="submit" className="api-btn">
                Save URL
              </button>
              <button type="button" className="api-btn api-btn-secondary" onClick={() => pingBackend(apiUrl)} disabled={!apiUrl}>
                Ping
              </button>
              <button type="button" className="api-btn api-btn-secondary" onClick={handleResetApiUrl}>
                Reset
              </button>
            </form>

            <div style={{ marginTop: 10, fontSize: 11, color: "#7788aa", fontFamily: "'DM Mono', monospace", lineHeight: 1.6 }}>
              {apiStatus === "online"
                ? "Connected. Scans are sent to your FastAPI server."
                : apiStatus === "checking"
                  ? "Checking server..."
                  : apiStatus === "offline"
                    ? "Server not reachable, so scans run with the in-browser model instead. Start it with uvicorn main:app --port 8000 inside backend/."
                    : "No server needed: the trained MobileNetV2 runs in your browser with TensorFlow.js. Add a FastAPI URL here only if you want server-side inference."}
            </div>
          </div>
        )}

        {/* ── Hero ── */}
        <div className="reveal-2 hero-section">
          <div
            style={{
              display: "inline-block",
              padding: "5px 16px",
              background: "rgba(0,200,255,0.08)",
              border: "1px solid rgba(0,200,255,0.25)",
              borderRadius: "99px",
              fontSize: 11,
              color: "#00c8ff",
              letterSpacing: "3px",
              textTransform: "uppercase",
              marginBottom: 20,
              fontFamily: "'DM Mono', monospace",
            }}
          >
            MobileNetV2 (224×224) · MRI Classifier
          </div>

          <h1
            style={{
              fontSize: "clamp(36px, 6vw, 72px)",
              fontWeight: 800,
              lineHeight: 1.05,
              letterSpacing: "-2px",
              marginBottom: 20,
            }}
          >
            <span
              style={{
                color: "#ffffff",
                textShadow: "0 0 40px rgba(255,255,255,0.45), 0 0 80px rgba(0,200,255,0.25)",
                WebkitTextFillColor: "#ffffff",
              }}
            >
              Brain Tumor
            </span>
            <br />
            <span
              style={{
                background: "linear-gradient(90deg, #00c8ff, #00ffcc, #00c8ff)",
                backgroundSize: "200%",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                animation: "shimmer 4s ease-in-out infinite",
              }}
            >
              Classification
            </span>
          </h1>
          <p style={{ fontSize: 16, color: "#7788bb", maxWidth: 520, margin: "0 auto", lineHeight: 1.7 }}>
            Upload an MRI scan or try a sample. The trained MobileNetV2 model classifies glioma, meningioma, pituitary tumors, and healthy scans (82.1% accuracy, 0.82 macro F1) right in your browser, so your image never leaves your device.
          </p>
        </div>

        {/* ── Main layout ── */}
        <div className="reveal-3 main-grid">
          {/* Left panel */}
          <div className="glass corner-tl corner-br" style={{ borderRadius: 20, padding: 28, position: "relative" }}>
            <div
              style={{
                fontSize: 11,
                color: "#00c8ff",
                letterSpacing: "3px",
                textTransform: "uppercase",
                fontFamily: "'DM Mono', monospace",
                marginBottom: 20,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ width: 16, height: 1, background: "#00c8ff", display: "inline-block" }} />
              Input Panel
            </div>

            {/* Upload zone */}
            <div
              className={`upload-zone ${dragOver ? "drag" : ""}`}
              style={{
                padding: preview ? 0 : "48px 24px",
                minHeight: 240,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
              }}
              onClick={() => !preview && fileRef.current.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              {preview ? (
                <div style={{ position: "relative", width: "100%", overflow: "hidden", borderRadius: 14 }}>
                  <img src={preview} alt="MRI" style={{ width: "100%", display: "block", maxHeight: 300, objectFit: "cover" }} />
                  <ScanLine active={loading} />
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "linear-gradient(to bottom, transparent 60%, rgba(2,8,16,0.8) 100%)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "flex-end",
                      padding: 16,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "#00c8ff", fontFamily: "'DM Mono', monospace" }}>{image?.name}</div>
                  </div>
                  <div style={{ position: "absolute", top: 10, left: 10, width: 20, height: 20, borderTop: "2px solid #00c8ff", borderLeft: "2px solid #00c8ff" }} />
                  <div style={{ position: "absolute", top: 10, right: 10, width: 20, height: 20, borderTop: "2px solid #00c8ff", borderRight: "2px solid #00c8ff" }} />
                  <div style={{ position: "absolute", bottom: 10, left: 10, width: 20, height: 20, borderBottom: "2px solid #00c8ff", borderLeft: "2px solid #00c8ff" }} />
                  <div style={{ position: "absolute", bottom: 10, right: 10, width: 20, height: 20, borderBottom: "2px solid #00c8ff", borderRight: "2px solid #00c8ff" }} />
                </div>
              ) : (
                <>
                  <div className="float-anim" style={{ fontSize: 48, marginBottom: 16, filter: "drop-shadow(0 0 16px #00c8ff88)" }}>
                    🧠
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#cce", marginBottom: 8 }}>Drop MRI image here</div>
                  <div style={{ fontSize: 12, color: "#667" }}>or click to browse</div>
                  <div style={{ fontSize: 11, color: "#556", marginTop: 8, fontFamily: "'DM Mono', monospace" }}>
                    PNG · JPG · JPEG · WEBP
                  </div>
                </>
              )}
            </div>

            <div className="sample-row">
              <span className="sample-label">Try a test scan:</span>
              {SAMPLE_SCANS.map((s) => (
                <button
                  key={s.file}
                  type="button"
                  className="sample-btn"
                  style={{ "--sample-color": CLASS_META[s.label].color }}
                  onClick={() => loadSample(s)}
                  disabled={loading}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <input
              ref={fileRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/*"
              hidden
              onChange={(e) => handleFile(e.target.files[0])}
            />

            {preview && (
              <button
                type="button"
                onClick={() => fileRef.current.click()}
                style={{
                  width: "100%",
                  marginTop: 12,
                  padding: "10px",
                  background: "transparent",
                  border: "1px solid rgba(0,200,255,0.2)",
                  borderRadius: 10,
                  color: "#00c8ff",
                  cursor: "pointer",
                  fontSize: 13,
                  fontFamily: "'Syne', sans-serif",
                  transition: "all 0.2s",
                }}
              >
                ↺ Change Image
              </button>
            )}

            <div style={{ marginTop: 20 }}>
              <button type="button" className="cta-btn" onClick={handlePredict} disabled={!image || loading}>
                {loading ? (
                  <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
                    <span
                      style={{
                        width: 16,
                        height: 16,
                        border: "2px solid #020810",
                        borderTopColor: "transparent",
                        borderRadius: "50%",
                        display: "inline-block",
                        animation: "spin 0.8s linear infinite",
                      }}
                    />
                    Analyzing Neural Patterns...
                  </span>
                ) : (
                  "→ Run Analysis"
                )}
              </button>
            </div>

            {error && (
              <div
                style={{
                  marginTop: 14,
                  padding: "12px 16px",
                  background: "rgba(255,77,109,0.1)",
                  border: "1px solid rgba(255,77,109,0.3)",
                  borderRadius: 10,
                  fontSize: 12,
                  color: "#ff4d6d",
                  fontFamily: "'DM Mono', monospace",
                  lineHeight: 1.5,
                }}
              >
                ⚠ {error}
              </div>
            )}
          </div>

          {/* Right panel */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Result card */}
            <div className="glass corner-tl corner-br" style={{ borderRadius: 20, padding: 28, position: "relative", flex: 1 }}>
              <div
                style={{
                  fontSize: 11,
                  color: "#00c8ff",
                  letterSpacing: "3px",
                  textTransform: "uppercase",
                  fontFamily: "'DM Mono', monospace",
                  marginBottom: 20,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span style={{ width: 16, height: 1, background: "#00c8ff", display: "inline-block" }} />
                Diagnosis Output
              </div>

              {!result && !loading && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 200, gap: 12 }}>
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: "50%",
                      border: "1px solid rgba(0,200,255,0.15)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 28,
                    }}
                  >
                    ◎
                  </div>
                  <div style={{ fontSize: 13, color: "#667", textAlign: "center", fontFamily: "'DM Mono', monospace" }}>
                    Awaiting scan input
                  </div>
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
                  {[modelStatus === "ready" ? "Weights loaded" : "Loading weights", "Preprocessing RGB (224×224)", "Running inference"].map((t, i) => (
                    <div key={i} style={{ fontSize: 11, color: "#667", fontFamily: "'DM Mono', monospace", animation: `blink ${1 + i * 0.3}s ease-in-out infinite` }}>
                      ✓ {t}
                    </div>
                  ))}
                </div>
              )}

              {result && meta && (
                <div style={{ animation: "fadeUp 0.6s cubic-bezier(.16,1,.3,1)" }}>
                  {/* Big result */}
                  <div
                    style={{
                      padding: "24px",
                      borderRadius: 14,
                      background: `linear-gradient(135deg, ${meta.color}11, ${meta.color}05)`,
                      border: `1px solid ${meta.color}33`,
                      marginBottom: 20,
                      textAlign: "center",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        top: -20,
                        right: -20,
                        width: 100,
                        height: 100,
                        borderRadius: "50%",
                        background: `${meta.color}11`,
                        animation: "pulse-ring 2.5s ease-out infinite",
                      }}
                    />
                    <div style={{ fontSize: 40, marginBottom: 8 }}>{meta.icon}</div>
                    <div style={{ fontSize: 11, color: meta.color, letterSpacing: "3px", textTransform: "uppercase", fontFamily: "'DM Mono', monospace", marginBottom: 6 }}>
                      {meta.label}
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 800, color: meta.color, letterSpacing: "-1px" }}>{result.prediction}</div>
                  </div>

                  {/* Confidence */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: 11, color: "#778", letterSpacing: "2px", textTransform: "uppercase" }}>Confidence</span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: meta.color, fontFamily: "'DM Mono', monospace" }}>{result.confidence}%</span>
                    </div>
                    <div style={{ height: 6, background: "rgba(255,255,255,0.05)", borderRadius: 99, overflow: "hidden" }}>
                      <div
                        className="result-bar"
                        style={{
                          height: "100%",
                          width: `${Math.min(100, Math.max(0, Number(result.confidence) || 0))}%`,
                          background: `linear-gradient(90deg, ${meta.color}88, ${meta.color})`,
                          borderRadius: 99,
                        }}
                      />
                    </div>
                  </div>

                  <div className="engine-tag">
                    {result.engine === "api" ? "Inference: FastAPI server" : "Inference: in-browser TensorFlow.js (same trained weights)"}
                  </div>
                  {engineNote && <div className="engine-note">{engineNote}</div>}

                  {/* All class probability bars */}
                  <div className="scores-grid">
                    {Object.entries(CLASS_META).map(([cls, m]) => {
                      const hasProbabilities = result.probabilities && typeof result.probabilities[cls] === "number";
                      const score = hasProbabilities
                        ? result.probabilities[cls]
                        : cls === result.prediction
                          ? Number(result.confidence) || 0
                          : null;
                      const isWinner = cls === result.prediction;
                      return (
                        <div
                          key={cls}
                          style={{
                            padding: "10px 12px",
                            borderRadius: 10,
                            background: isWinner ? `${m.color}14` : "rgba(255,255,255,0.02)",
                            border: `1px solid ${isWinner ? m.color + "55" : "rgba(255,255,255,0.06)"}`,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                            <span style={{ fontSize: 10, color: m.color, fontFamily: "'DM Mono', monospace" }}>
                              {m.icon} {cls}
                            </span>
                            <span style={{ fontSize: 12, color: isWinner ? "#fff" : "#99aacc", fontWeight: isWinner ? 700 : 500, fontFamily: "'DM Mono', monospace" }}>
                              {score !== null ? `${score.toFixed(1)}%` : "—"}
                            </span>
                          </div>
                          <div style={{ height: 4, background: "rgba(255,255,255,0.06)", borderRadius: 99, overflow: "hidden" }}>
                            <div
                              className="result-bar"
                              style={{
                                height: "100%",
                                width: `${score !== null ? Math.min(100, Math.max(0, score)) : 0}%`,
                                background: m.color,
                                borderRadius: 99,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Stats row */}
            <div className="stats-grid">
              <StatPill label="Model" value="MobileNetV2 (224×224)" color="#00c8ff" />
              <StatPill label="Accuracy" value="82.1%" color="#06d6a0" />
              <StatPill label="Macro F1" value="0.82" color="#a78bfa" />
              <StatPill label="Classes" value="4" color="#00ffcc" />
            </div>
          </div>
        </div>

        {/* ── How it works ── */}
        <div className="reveal-4 pipeline-section">
          <div className="glass" style={{ borderRadius: 20, padding: "28px 32px" }}>
            <div
              style={{
                fontSize: 11,
                color: "#00c8ff",
                letterSpacing: "3px",
                textTransform: "uppercase",
                fontFamily: "'DM Mono', monospace",
                marginBottom: 24,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ width: 16, height: 1, background: "#00c8ff", display: "inline-block" }} />
              Pipeline
            </div>
            <div className="pipeline-grid">
              {[
                { step: "01", title: "Upload MRI", desc: "JPG / PNG / WEBP", icon: "⬆" },
                { step: "02", title: "Preprocess", desc: "RGB → 224×224", icon: "⚙" },
                { step: "03", title: "Inference", desc: "MobileNetV2 pass", icon: "🧠" },
                { step: "04", title: "Diagnosis", desc: "4-class softmax", icon: "✓" },
              ].map((s, i) => (
                <div
                  key={i}
                  style={{
                    padding: "16px",
                    background: "rgba(0,200,255,0.03)",
                    border: "1px solid rgba(0,200,255,0.1)",
                    borderRadius: 12,
                    position: "relative",
                  }}
                >
                  <div style={{ fontSize: 24, marginBottom: 10 }}>{s.icon}</div>
                  <div style={{ fontSize: 10, color: "#00c8ff", fontFamily: "'DM Mono', monospace", marginBottom: 4 }}>{s.step}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{s.title}</div>
                  <div style={{ fontSize: 11, color: "#667" }}>{s.desc}</div>
                  {i < 3 && <div className="pipeline-arrow">→</div>}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            maxWidth: 960,
            margin: "32px auto 0",
            textAlign: "center",
            fontSize: 11,
            color: "#556",
            fontFamily: "'DM Mono', monospace",
            letterSpacing: "1px",
          }}
        >
          NEUROSCAN AI · AHMED AWAN · 2026 · FOR EDUCATIONAL USE ONLY · NOT A MEDICAL DIAGNOSIS
        </div>
      </div>
    </>
  );
}
