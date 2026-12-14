import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  PER_FILE_GAS, DEFAULT_PROFILES, SAMPLE_RECORDS, SimChain,
  generateKey, decryptBlob, cidFromDigest, sha256Hex, buildMerkle, getProof, verifyProof,
  makeRecords, prepareLeaves, buildBatches, measureVerify, batchMetrics, pickPolicy,
  genVitals, leafForSample,
} from "./core.js";
import { readSpreadsheet, toTable, guessUidColumn, templateCSV } from "./sheet.js";

/* ============================ theme ============================ */
const CSS = `
.hhc{--ink:#16213e;--muted:#5d6b88;--line:#e2e8f3;--bg:#f2f5fb;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg);min-height:100vh;font-size:14px;line-height:1.5}
.hhc *{box-sizing:border-box}
.t-indigo{--c:#4f46e5;--t:#eceeff;--d:#312e81}.t-teal{--c:#0d9488;--t:#dff6f2;--d:#115e59}
.t-green{--c:#16a34a;--t:#e2f7e9;--d:#14532d}.t-violet{--c:#7c3aed;--t:#f0e8ff;--d:#4c1d95}
.t-amber{--c:#d97706;--t:#fff0d6;--d:#78350f}.t-rose{--c:#e11d48;--t:#ffe4ea;--d:#881337}
.t-sky{--c:#0284c7;--t:#dff1fd;--d:#0c4a6e}.t-slate{--c:#64748b;--t:#edf1f6;--d:#334155}
.hero{background:linear-gradient(115deg,#312e81 0%,#4f46e5 42%,#0d9488 100%);color:#fff;padding:20px 28px 16px}
.hero h1{margin:0;font-size:24px;font-weight:700;letter-spacing:-.3px}
.hero p{margin:2px 0 0;opacity:.85;font-size:12.5px}
.hero .badge{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3);padding:5px 12px;border-radius:999px;font-size:12px;backdrop-filter:blur(4px)}
.hero input{width:90px;background:rgba(255,255,255,.95)}
.tabs{display:flex;gap:6px;flex-wrap:wrap;padding:10px 28px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.tab{display:flex;align-items:center;gap:7px;border:1px solid transparent;background:transparent;padding:7px 13px;border-radius:999px;font:inherit;font-weight:500;color:var(--muted);cursor:pointer;transition:.15s}
.tab:hover{background:var(--t);color:var(--d)}
.tab.on{background:var(--c);color:#fff;box-shadow:0 4px 12px -4px var(--c)}
.tab i{font-style:normal;font-size:11px;width:19px;height:19px;border-radius:50%;display:grid;place-items:center;background:var(--t);color:var(--d);font-weight:700}
.tab.on i{background:rgba(255,255,255,.25);color:#fff}
.page{max-width:1120px;margin:0 auto;padding:20px 28px 60px}
.fade{animation:pop .35s ease both}
@keyframes pop{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes grow{from{width:0}}
@keyframes pulse{50%{box-shadow:0 0 0 7px var(--t)}}
@keyframes spin{to{transform:rotate(360deg)}}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;box-shadow:0 1px 2px rgba(22,33,62,.04)}
.card.top{border-top:4px solid var(--c)}
.card.tint{background:var(--t);border-color:transparent}
.hover{transition:.15s;cursor:pointer}.hover:hover{transform:translateY(-2px);box-shadow:0 8px 20px -10px var(--c);border-color:var(--c)}
.grid{display:grid;gap:10px}
.h{display:flex;align-items:baseline;gap:10px;margin:0 0 10px}.h b{font-size:15px;color:var(--d)}.h span{font-size:12px;color:var(--muted)}
.stat{background:var(--t);border-left:4px solid var(--c);border-radius:10px;padding:9px 12px}
.stat .l{font-size:11px;color:var(--d);opacity:.85}.stat .v{font-size:20px;font-weight:700;color:var(--d);line-height:1.25}.stat .s{font-size:10.5px;color:var(--muted)}
.pill{display:inline-block;background:var(--t);color:var(--d);padding:2px 9px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap}
.btn{border:1px solid var(--line);background:#fff;color:var(--ink);padding:8px 14px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;transition:.15s;white-space:nowrap}
.btn:hover{border-color:var(--c);color:var(--c);transform:translateY(-1px)}
.btn.pri{background:var(--c);border-color:var(--c);color:#fff}.btn.pri:hover{color:#fff;filter:brightness(1.1);box-shadow:0 6px 14px -6px var(--c)}
.btn.sm{padding:3px 9px;font-size:11.5px}
.btn:disabled{opacity:.45;cursor:not-allowed;transform:none;box-shadow:none}
.hhc input,.hhc select{font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink);max-width:100%}
.hhc input:focus,.hhc select:focus{outline:2px solid var(--c,#4f46e5);outline-offset:-1px}
.hhc input[type=range]{padding:0;accent-color:var(--c,#4f46e5);width:100%}
.hhc input[type=checkbox]{accent-color:var(--c,#4f46e5)}
.lbl{font-size:11px;color:var(--muted);font-weight:600;display:block}.lbl>div{margin-bottom:3px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}
.tbl{width:100%;border-collapse:collapse}.tbl th{text-align:left;font-size:11px;font-weight:700;color:var(--muted);padding:7px 9px;border-bottom:2px solid var(--line);white-space:nowrap;background:#f8faff}
.tbl td{font-size:12.5px;padding:6px 9px;border-bottom:1px solid var(--line);white-space:nowrap}.tbl tr:hover td{background:#f6f8ff}
.scroll{overflow-x:auto;border-radius:10px}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px}
.barrow{display:grid;grid-template-columns:minmax(110px,200px) 1fr minmax(80px,130px);gap:10px;align-items:center;margin:7px 0}
.barrow .bl{font-size:12.5px;color:var(--ink)}.barrow .bv{font-size:12.5px;font-weight:700;color:var(--d);text-align:right}
.bar{height:15px;background:var(--t);border-radius:8px;overflow:hidden}.bar>i{display:block;height:100%;background:var(--c);border-radius:8px;animation:grow .7s cubic-bezier(.2,.8,.2,1);transition:width .5s}
.stage{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:#fff;transition:.2s}
.stage.active{border-color:var(--c);background:var(--t);animation:pulse 1.2s infinite}.stage.done{border-color:var(--c);background:var(--t)}
.stage .n{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;background:var(--line);color:var(--muted)}
.stage.active .n,.stage.done .n{background:var(--c);color:#fff}
.drop{border:2px dashed var(--c);background:var(--t);border-radius:16px;padding:26px 18px;text-align:center;cursor:pointer;transition:.2s}
.drop:hover,.drop.over{background:#fff;box-shadow:0 0 0 5px var(--t);transform:scale(1.005)}
.chip{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;border:1px solid var(--c);color:var(--d);background:var(--t);font-size:12px;font-weight:600;cursor:pointer;transition:.15s;user-select:none}
.chip.off{background:#fff;color:var(--muted);border-color:var(--line);text-decoration:line-through}
.chip.key{background:var(--c);color:#fff;cursor:default}
.log{background:#0f172a;color:#cbd5e1;border-radius:12px;padding:10px 12px;height:190px;overflow-y:auto;font-family:ui-monospace,Menlo,monospace;font-size:11.5px}
.log .ok{color:#4ade80}.log .phase{color:#a5b4fc;font-weight:700}.log .ts{color:#64748b;margin-right:8px}
.spin{width:16px;height:16px;border:2px solid var(--t);border-top-color:var(--c);border-radius:50%;animation:spin .7s linear infinite;display:inline-block;vertical-align:-3px}
.alert{border-radius:10px;padding:9px 12px;font-size:13px;border:1px solid var(--c);background:var(--t);color:var(--d)}
.hash{font-family:ui-monospace,Menlo,monospace;font-size:11px;padding:3px 7px;border-radius:6px;background:var(--t);color:var(--d);border:1px solid var(--c)}
.muted{color:var(--muted);font-size:12px}
@media(max-width:720px){.page,.hero,.tabs{padding-left:14px;padding-right:14px}.barrow{grid-template-columns:90px 1fr 70px}}
`;

/* ============================ helpers ============================ */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setTimeout(r, 0));
const fx = (v, d = 1) => Number(v).toFixed(d);
const num = (v, d = 0) => Number(v).toLocaleString(undefined, { maximumFractionDigits: d });
const short = (h, n = 14) => (h ? h.slice(0, n) + "…" : "—");
const usd = (v) => (v === 0 ? "$0" : v >= 100 ? `$${num(v)}` : v >= 1 ? `$${v.toFixed(2)}` : v >= 0.001 ? `$${v.toFixed(4)}` : `$${v.toPrecision(2)}`);
const flip = (blob) => { const c = blob.slice(); c[Math.floor(Math.random() * c.length)] ^= 1 << Math.floor(Math.random() * 8); return c; };
const NET_TONE = { l1: "sky", op: "rose", zk: "violet" };
const netTone = (id) => NET_TONE[id] || "teal";

/* ============================ ui kit ============================ */
const Card = ({ tone = "indigo", top, tint, className = "", style, children, ...p }) => (
  <div className={`card t-${tone} ${top ? "top" : ""} ${tint ? "tint" : ""} ${className}`} style={style} {...p}>{children}</div>
);
const Stat = ({ label, value, sub, tone = "indigo" }) => (
  <div className={`stat t-${tone} fade`}><div className="l">{label}</div><div className="v">{value}</div>{sub && <div className="s">{sub}</div>}</div>
);
const Pill = ({ tone = "slate", children }) => <span className={`pill t-${tone}`}>{children}</span>;
const Btn = ({ tone = "indigo", pri, sm, className = "", ...p }) => <button className={`btn t-${tone} ${pri ? "pri" : ""} ${sm ? "sm" : ""} ${className}`} {...p} />;
const Grid = ({ min = 150, style, children }) => <div className="grid" style={{ gridTemplateColumns: `repeat(auto-fit,minmax(${min}px,1fr))`, ...style }}>{children}</div>;
const H = ({ tone = "indigo", sub, children }) => <div className={`h t-${tone}`}><b>{children}</b>{sub && <span>{sub}</span>}</div>;
const Field = ({ label, tone, children }) => <label className={`lbl ${tone ? "t-" + tone : ""}`}><div>{label}</div>{children}</label>;
const NumIn = ({ label, value, onChange, min, max, step = 1, width = 90, tone }) => (
  <Field label={label} tone={tone}>
    <input type="number" value={value} min={min} max={max} step={step} style={{ width }} onChange={(e) => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) onChange(v); }} />
  </Field>
);
const Select = ({ label, value, onChange, options, width, tone }) => (
  <Field label={label} tone={tone}><select value={value} onChange={(e) => onChange(e.target.value)} style={{ width }}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
);
const Table = ({ head, children }) => (
  <div className="scroll"><table className="tbl"><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
);
const Flow = ({ steps, tone }) => (
  <div className={`row t-${tone}`} style={{ alignItems: "center", gap: 8 }}>
    {steps.map((s, i) => (
      <Fragment key={i}>
        {i > 0 && <span style={{ color: "var(--c)", fontWeight: 700 }}>➜</span>}
        <span className="pill" style={{ background: "#fff", border: "1px solid var(--c)", padding: "5px 12px", fontSize: 12.5 }}>{s}</span>
      </Fragment>
    ))}
  </div>
);

/* ============================ charts (no dependencies) ============================ */
function HBars({ items }) {
  const max = Math.max(...items.map((i) => i.value), 1e-12);
  return (
    <div>
      {items.map((i) => (
        <div className={`barrow t-${i.tone || "indigo"}`} key={i.label} title={`${i.label}: ${i.text}`}>
          <span className="bl">{i.label}</span>
          <div className="bar"><i style={{ width: `${Math.max(1.5, (i.value / max) * 100)}%` }} /></div>
          <span className="bv">{i.text}</span>
        </div>
      ))}
    </div>
  );
}

function LineChart({ data, color, min, max, w = 330, h = 96, fmt = (v) => fx(v, 1) }) {
  const lo = min ?? Math.min(...data, 0), hi = max ?? Math.max(...data, 1), span = hi - lo || 1;
  const X = (i) => 6 + ((i + (60 - data.length)) / 59) * (w - 12);
  const Y = (v) => h - 8 - ((v - lo) / span) * (h - 18);
  const pts = data.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
  const last = data[data.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="live chart">
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="6" x2={w - 6} y1={8 + f * (h - 18)} y2={8 + f * (h - 18)} stroke="#e8edf6" />)}
      {data.length > 1 && <>
        <polygon points={`${X(0)},${h - 8} ${pts} ${X(data.length - 1)},${h - 8}`} fill={color} opacity=".13" />
        <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        <circle cx={X(data.length - 1)} cy={Y(last)} r="4" fill={color} />
      </>}
      <text x="8" y="12" fontSize="10" fill="#8a97b0">{fmt(hi)}</text>
      <text x="8" y={h - 10} fontSize="10" fill="#8a97b0">{fmt(lo)}</text>
    </svg>
  );
}

function Scatter({ pts, w = 560, h = 250 }) {
  const [hov, setHov] = useState(null);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => Math.log10(p.y));
  const x0 = Math.min(...xs) * 0.85, x1 = Math.max(...xs) * 1.08;
  const y0 = Math.floor(Math.min(...ys) - 0.15), y1 = Math.ceil(Math.max(...ys) + 0.15);
  const L = 74, R = 16, T = 14, Bt = 38;
  const X = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (w - L - R);
  const Y = (v) => T + (1 - (Math.log10(v) - y0) / (y1 - y0 || 1)) * (h - T - Bt);
  const yt = []; for (let e = y0; e <= y1; e++) yt.push(e);
  const sel = hov ?? pts.find((p) => p.hot);
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="cost versus delay trade-off">
        {yt.map((e) => (
          <g key={e}><line x1={L} x2={w - R} y1={Y(10 ** e)} y2={Y(10 ** e)} stroke="#e8edf6" /><text x={L - 6} y={Y(10 ** e) + 4} fontSize="10" textAnchor="end" fill="#8a97b0">{usd(10 ** e)}</text></g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => { const v = x0 + f * (x1 - x0); return <text key={f} x={X(v)} y={h - Bt + 16} fontSize="10" textAnchor="middle" fill="#8a97b0">{fx(v, 0)}s</text>; })}
        <text x={w / 2} y={h - 4} fontSize="11" textAnchor="middle" fill="#5d6b88">worst-case commit delay</text>
        <text transform={`translate(11 ${h / 2}) rotate(-90)`} fontSize="11" textAnchor="middle" fill="#5d6b88">cost per record</text>
        <polyline points={[...pts].sort((a, b) => a.B - b.B).map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")} fill="none" stroke="#cbd5e1" strokeDasharray="4 4" />
        {pts.map((p) => (
          <g key={p.B} onMouseEnter={() => setHov(p)} onMouseLeave={() => setHov(null)} style={{ cursor: "pointer" }}>
            <circle cx={X(p.x)} cy={Y(p.y)} r={p.hot ? 11 : 8} fill={p.hot ? "#16a34a" : p.bad ? "#e11d48" : "#4f46e5"} opacity={p.hot ? 1 : 0.8} stroke="#fff" strokeWidth="2" />
            <text x={X(p.x)} y={Y(p.y) - 14} fontSize="11" fontWeight="700" textAnchor="middle" fill="#16213e">B={p.B}</text>
          </g>
        ))}
      </svg>
      {sel && <div className="muted" style={{ textAlign: "center" }}>B = {sel.B}: {usd(sel.y)} per record, worst delay {fx(sel.x, 1)} s {sel.hot && "(policy pick)"} {sel.bad && "(breaks SLA)"}</div>}
    </div>
  );
}

/* Merkle tree (<=16 leaves) + proof chain */
function MerkleTree({ levels, idx, onPick }) {
  const n = levels[0].length;
  const gap = 66, w = n * gap, rowH = 54, h = levels.length * rowH + 10;
  const pos = levels.map(() => []);
  levels.forEach((lv, d) => lv.forEach((_, i) => {
    pos[d][i] = d === 0 ? i * gap + gap / 2 : (pos[d - 1][2 * i] + (pos[d - 1][2 * i + 1] ?? pos[d - 1][2 * i])) / 2;
  }));
  const path = new Set(); let c = idx; for (let d = 0; d < levels.length; d++) { path.add(`${d}:${c}`); c = Math.floor(c / 2); }
  const sib = new Set(); c = idx; for (let d = 0; d < levels.length - 1; d++) { sib.add(`${d}:${c % 2 ? c - 1 : Math.min(c + 1, levels[d].length - 1)}`); c = Math.floor(c / 2); }
  const Y = (d) => h - 20 - d * rowH;
  return (
    <div className="scroll"><svg viewBox={`0 0 ${w} ${h}`} width={Math.max(w, 300)} role="img" aria-label="Merkle tree">
      {levels.map((lv, d) => lv.map((hash, i) => d > 0 && [2 * i, 2 * i + 1].filter((k) => k < levels[d - 1].length).map((k) => (
        <line key={`${d}${i}${k}`} x1={pos[d][i]} y1={Y(d)} x2={pos[d - 1][k]} y2={Y(d - 1)} stroke={path.has(`${d}:${i}`) && path.has(`${d - 1}:${k}`) ? "#4f46e5" : "#d5dcea"} strokeWidth={path.has(`${d}:${i}`) && path.has(`${d - 1}:${k}`) ? 2.5 : 1} />
      ))))}
      {levels.map((lv, d) => lv.map((hash, i) => {
        const k = `${d}:${i}`, on = path.has(k), sb = sib.has(k);
        return (
          <g key={k} onClick={d === 0 ? () => onPick(i) : undefined} style={{ cursor: d === 0 ? "pointer" : "default" }}>
            <rect x={pos[d][i] - 28} y={Y(d) - 12} width="56" height="24" rx="7" fill={d === levels.length - 1 ? "#16a34a" : on ? "#4f46e5" : sb ? "#fde68a" : "#eef2f9"} stroke={on ? "#4f46e5" : sb ? "#d97706" : "#d5dcea"} />
            <text x={pos[d][i]} y={Y(d) + 4} textAnchor="middle" fontSize="10" fontFamily="monospace" fill={on || d === levels.length - 1 ? "#fff" : "#334155"}>{hash.slice(0, 6)}</text>
          </g>
        );
      }))}
    </svg></div>
  );
}
function ProofChain({ leaf, proof, root, ok }) {
  return (
    <div className="row" style={{ alignItems: "center", gap: 6 }}>
      <span className="hash t-indigo" title={leaf}>leaf {leaf.slice(0, 8)}</span>
      {proof.map((p, i) => (
        <Fragment key={i}><span className="muted">{p.p === "R" ? "+ right" : "left +"}</span><span className="hash t-amber" title={p.h}>{p.h.slice(0, 8)}</span></Fragment>
      ))}
      <span className="muted">=</span>
      <span className={`hash t-${ok === false ? "rose" : "green"}`} title={root}>root {root?.slice(0, 8)} {ok === false ? "✗" : ok ? "✓" : ""}</span>
    </div>
  );
}

/* ============================ Data tab (upload) ============================ */
function buildRecords(table, uidCol, off) {
  const uidIdx = uidCol === "__auto__" ? -1 : table.headers.indexOf(uidCol);
  const cols = table.headers.map((h, i) => ({ h, i })).filter(({ h }) => h !== uidCol && !off.has(h));
  const recs = []; const seen = new Set();
  let empty = 0, missing = 0, dupes = 0;
  table.data.forEach((row, n) => {
    if (row.every((v) => v === "" || v === undefined || v === null)) { empty++; return; }
    const uid = uidIdx < 0 ? `R${String(n + 1).padStart(6, "0")}` : String(row[uidIdx] ?? "").trim();
    const rec = {};
    for (const { h, i } of cols) rec[h === "patient_uid" ? "patient_uid_col" : h] = row[i];
    rec.patient_uid = uid;
    if (!uid) { missing++; return; }
    if (seen.has(uid.toLowerCase())) { dupes++; return; }
    seen.add(uid.toLowerCase());
    recs.push({ patient_uid: uid, ...rec });
  });
  return { records: recs, stats: { rows: table.data.length, empty, missing, dupes, valid: recs.length } };
}

function DataTab({ dataset, onUse }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null), [over, setOver] = useState(false);
  const [file, setFile] = useState(null), [sheetIdx, setSheetIdx] = useState(0);
  const [uidCol, setUidCol] = useState("__auto__"), [off, setOff] = useState(new Set());
  const [n, setN] = useState(1000);
  const inp = useRef(null);
  const table = useMemo(() => (file ? toTable(file.sheets[sheetIdx].rows) : null), [file, sheetIdx]);
  useEffect(() => { if (table) { setUidCol(guessUidColumn(table.headers) || "__auto__"); setOff(new Set()); } }, [table]);
  const built = useMemo(() => (table ? buildRecords(table, uidCol, off) : null), [table, uidCol, off]);

  const load = async (f) => {
    if (!f) return;
    setErr(null); setBusy(true);
    try {
      const sheets = await readSpreadsheet(f);
      const first = Math.max(0, sheets.findIndex((s) => s.rows.some((r) => r.length)));
      if (!sheets.length) throw new Error("No sheets found in this file.");
      setFile({ name: f.name, size: f.size, sheets }); setSheetIdx(first);
    } catch (e) { setErr(e.message || String(e)); setFile(null); }
    setBusy(false);
  };
  const toggle = (h) => setOff((p) => { const s = new Set(p); s.has(h) ? s.delete(h) : s.add(h); return s; });
  const downloadTemplate = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([templateCSV()], { type: "text/csv" }));
    a.download = "patient_template.csv"; a.click();
  };
  const cols = dataset.records.length ? Object.keys(dataset.records[0]) : [];

  return (
    <div className="grid fade" style={{ gap: 14 }}>
      <Card tone="teal" top>
        <H tone="teal" sub="Processed entirely in your browser. Nothing is uploaded to a server.">Upload your dataset</H>
        <div className={`drop t-teal ${over ? "over" : ""}`} role="button" tabIndex={0}
          onClick={() => inp.current.click()} onKeyDown={(e) => e.key === "Enter" && inp.current.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); load(e.dataTransfer.files[0]); }}>
          <div style={{ fontSize: 34 }}>{busy ? <span className="spin" /> : "📊"}</div>
          <div style={{ fontWeight: 700, fontSize: 15, color: "var(--d)" }}>{busy ? "Reading file…" : "Drop an Excel file here, or click to browse"}</div>
          <div className="muted">.xlsx, .xlsm or .csv · first row = column headers · one row per patient</div>
          <input ref={inp} type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt" hidden onChange={(e) => { load(e.target.files[0]); e.target.value = ""; }} />
        </div>
        {err && <div className="alert t-rose" style={{ marginTop: 10 }}>⚠ {err}</div>}
        <div className="row" style={{ marginTop: 12 }}>
          <Btn tone="teal" onClick={downloadTemplate}>⬇ Download CSV template</Btn>
          <Btn tone="slate" onClick={() => onUse(SAMPLE_RECORDS, "7 sample patients")}>Use 7 sample patients</Btn>
          <div className="row" style={{ marginLeft: "auto", alignItems: "flex-end" }}>
            <Field label={`Synthetic records: ${num(n)}`} tone="violet"><input type="range" min={100} max={10000} step={100} value={n} onChange={(e) => setN(+e.target.value)} style={{ width: 170 }} /></Field>
            <Btn tone="violet" onClick={() => onUse(makeRecords(n), `${num(n)} synthetic patients`)}>Generate</Btn>
          </div>
        </div>
      </Card>

      {file && table && built && (
        <Card tone="indigo" top className="fade">
          <H tone="indigo" sub={`${file.name} · ${(file.size / 1024).toFixed(0)} KB`}>Review and map columns</H>
          <div className="row" style={{ marginBottom: 12 }}>
            {file.sheets.length > 1 && <Select label="Sheet" tone="indigo" value={sheetIdx} onChange={(v) => setSheetIdx(+v)} options={file.sheets.map((s, i) => [i, `${s.name} (${s.rows.length} rows)`])} width={200} />}
            <Select label="Patient ID column" tone="indigo" value={uidCol} onChange={setUidCol} width={230}
              options={[["__auto__", "Auto-generate IDs (R000001…)"], ...table.headers.map((h) => [h, h])]} />
            <div className="muted" style={{ maxWidth: 360 }}>Pick the column that uniquely identifies each patient. Rows with a blank or repeated ID are dropped before encryption.</div>
          </div>
          <Field label="Columns to encrypt and anchor (click to include or exclude)" tone="teal">
            <div className="row" style={{ gap: 6 }}>
              {table.headers.map((h) => (
                <span key={h} className={`chip t-teal ${h === uidCol ? "key" : off.has(h) ? "off" : ""}`} onClick={() => h !== uidCol && toggle(h)} title={h === uidCol ? "ID column" : "toggle"}>
                  {h === uidCol ? "🔑 " : off.has(h) ? "" : "✓ "}{h}
                </span>
              ))}
            </div>
          </Field>
          <Grid min={130} style={{ margin: "14px 0" }}>
            <Stat tone="indigo" label="Rows in sheet" value={num(built.stats.rows)} />
            <Stat tone="green" label="Valid for pipeline" value={num(built.stats.valid)} />
            <Stat tone="amber" label="Missing ID" value={num(built.stats.missing)} sub="will be dropped" />
            <Stat tone="rose" label="Duplicate ID" value={num(built.stats.dupes)} sub="will be dropped" />
            <Stat tone="slate" label="Blank rows" value={num(built.stats.empty)} sub="ignored" />
          </Grid>
          <div className="muted" style={{ marginBottom: 6 }}>Preview (first 8 rows)</div>
          <Table head={table.headers.map((h) => (h === uidCol ? `🔑 ${h}` : h))}>
            {table.data.slice(0, 8).map((r, i) => (
              <tr key={i}>{r.map((v, j) => <td key={j} style={{ opacity: off.has(table.headers[j]) ? 0.3 : 1, fontWeight: table.headers[j] === uidCol ? 700 : 400 }}>{String(v)}</td>)}</tr>
            ))}
          </Table>
          {built.stats.valid > 20000 && <div className="alert t-amber" style={{ marginTop: 10 }}>Large dataset: encryption and Merkle building run in your browser and may take a minute.</div>}
          <div className="row" style={{ marginTop: 14, justifyContent: "flex-end" }}>
            <Btn tone="green" pri disabled={!built.stats.valid} onClick={() => onUse(built.records, file.name)}>Use {num(built.stats.valid)} records → run pipeline</Btn>
          </div>
        </Card>
      )}

      <Card tone="slate" top>
        <H tone="slate" sub={`${num(dataset.records.length)} records · ${dataset.name}`}>Current dataset</H>
        <div className="row" style={{ gap: 6, marginBottom: 10 }}>{cols.map((c) => <Pill key={c} tone={c === "patient_uid" ? "indigo" : "teal"}>{c}</Pill>)}</div>
        <Table head={cols}>
          {dataset.records.slice(0, 5).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{String(r[c] ?? "")}</td>)}</tr>)}
        </Table>
      </Card>
    </div>
  );
}

/* ============================ Pipeline tab ============================ */
function PipelineTab({ records, profiles, ethUsd, getKey, art, setArt, goVerify }) {
  const [B, setB] = useState(100);
  const [chainId, setChainId] = useState("l1");
  const [run, setRun] = useState({ running: false, phase: 0 });
  const [prog, setProg] = useState(0);
  const [logs, setLogs] = useState([]);
  const [eb, setEb] = useState(0), [ei, setEi] = useState(0), [eok, setEok] = useState(null);
  const logRef = useRef(null);
  const push = (m, t = "info") => setLogs((p) => [...p, { m, t, ts: new Date().toLocaleTimeString() }]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [logs]);

  const go = async () => {
    setLogs([]); setArt(null); setProg(0); setEb(0); setEi(0);
    setRun({ running: true, phase: 1 });
    push("Phase 1: preprocessing", "phase");
    const seen = new Set(); let nulls = 0, dups = 0;
    const clean = records.filter((r) => {
      const uid = String(r.patient_uid ?? "").trim();
      if (!uid || Object.values(r).every((v) => v === "" || v == null || v === uid)) { nulls++; return false; }
      if (seen.has(uid.toLowerCase())) { dups++; return false; }
      seen.add(uid.toLowerCase()); return true;
    });
    push(`${num(records.length)} raw → ${num(clean.length)} clean (removed ${nulls} null/ID-less, ${dups} duplicates)`, "ok");
    await sleep(clean.length <= 20 ? 250 : 60);
    if (!clean.length) { push("No valid records to process.", "info"); setRun({ running: false, phase: 0 }); return; }

    setRun({ running: true, phase: 2 });
    push("Phase 2: AES-256-GCM encrypt + IPFS add (simulated store)", "phase");
    const key = await getKey();
    const prep = await prepareLeaves(key, clean, { keepBlobs: true, onProgress: setProg });
    const store = new Map(), byUid = new Map();
    const meta = clean.map((r, i) => {
      const cid = cidFromDigest(prep.leaves[i]);
      store.set(cid, prep.blobs[i]);
      const m = { uid: String(r.patient_uid), cid, leaf: prep.leaves[i], size: prep.blobs[i].length };
      byUid.set(m.uid.toLowerCase(), m);
      if (clean.length <= 20) push(`[${m.uid}] encrypted (${m.size} B) → ${cid.slice(0, 18)}…`, "ok");
      return m;
    });
    push(`Encrypted + hashed ${num(clean.length)} records in ${fx(prep.ms, 0)} ms`, "ok");
    await sleep(clean.length <= 20 ? 250 : 60);

    setRun({ running: true, phase: 3 });
    push("Phase 3: Merkle batches + on-chain anchoring", "phase");
    const profile = profiles.find((p) => p.id === chainId);
    const chain = new SimChain(profile, ethUsd);
    const { batches, buildMs } = await buildBatches(prep.leaves, B);
    const receipts = [];
    for (const b of batches) {
      const rc = chain.storeMerkleRoot(`batch-${b.id}`, b.root);
      receipts.push({ ...rc, id: b.id, n: b.leaves.length, root: b.root });
      for (let i = 0; i < b.leaves.length; i++) { meta[b.start + i].batchId = b.id; meta[b.start + i].idx = i; }
      if (batches.length <= 12) push(`batch ${b.id}: ${b.leaves.length} records, root ${b.root.slice(0, 16)}…, gas ${num(rc.gasUsed)}, fee ${usd(rc.feeUsd)}`, "ok");
      if (clean.length <= 20) await sleep(150);
    }
    push(`Done: ${num(chain.totalGas)} gas, ${usd(chain.totalFeeUsd)} on ${profile.name}`, "phase");
    const perTx = PER_FILE_GAS * profile.gasPriceGwei * 1e-9 * ethUsd + profile.l1DataFeeUsd;
    setArt({
      meta, byUid, store, batches, chain, key, profile, receipts, B,
      stats: { n: clean.length, nulls, dups, batches: batches.length, gas: chain.totalGas, fee: chain.totalFeeUsd, perFileGas: clean.length * PER_FILE_GAS, perFileFee: clean.length * perTx, bytes: prep.bytes, encMs: prep.ms, buildMs },
    });
    setRun({ running: false, phase: 4 });
  };

  const bat = art?.batches[Math.min(eb, (art?.batches.length || 1) - 1)];
  const proof = bat ? getProof(bat.levels, Math.min(ei, bat.leaves.length - 1)) : null;
  useEffect(() => { let live = true; setEok(null); if (bat && proof) verifyProof(bat.leaves[Math.min(ei, bat.leaves.length - 1)], proof, art.chain.getMerkleRoot(`batch-${bat.id}`)).then((v) => live && setEok(v)); return () => { live = false; }; }, [art, eb, ei]);

  const finished = !run.running && run.phase === 4;
  const st = art?.stats;
  const stages = [["Preprocess", "clean + dedupe"], ["Encrypt + IPFS", "AES-256-GCM"], ["Merkle + anchor", "root → chain"], ["Ready", "verify anywhere"]];
  return (
    <div className="grid fade" style={{ gap: 14 }}>
      <Grid min={190}>
        {stages.map(([t, s], i) => {
          const p = i + 1, done = finished || run.phase > p, active = run.running && run.phase === p;
          return (
            <div key={t} className={`stage t-${["teal", "indigo", "violet", "green"][i]} ${done ? "done" : active ? "active" : ""}`}>
              <div className="row" style={{ alignItems: "center", gap: 8 }}><span className="n">{done ? "✓" : p}</span><b>{t}</b></div>
              <div className="muted" style={{ marginTop: 3 }}>{active && p === 2 ? `${Math.round(prog * 100)}% encrypted` : s}</div>
            </div>
          );
        })}
      </Grid>
      <Card tone="indigo" top>
        <div className="row">
          <NumIn tone="indigo" label="Batch size B" value={B} min={1} max={5000} onChange={(v) => setB(Math.max(1, Math.round(v)))} />
          <Select tone="indigo" label="Anchor to" value={chainId} onChange={setChainId} options={profiles.map((p) => [p.id, p.name])} width={240} />
          <Btn tone="indigo" pri onClick={go} disabled={run.running}>{run.running ? <><span className="spin" /> Running…</> : finished ? "↻ Re-run pipeline" : "▶ Run pipeline"}</Btn>
          <span className="muted">{num(records.length)} records loaded</span>
        </div>
        <div className="log" ref={logRef} style={{ marginTop: 12 }}>
          {logs.length === 0 && <span style={{ color: "#64748b" }}>Pipeline log appears here…</span>}
          {logs.map((l, i) => <div key={i} className={l.t}><span className="ts">{l.ts}</span>{l.m}</div>)}
        </div>
      </Card>

      {st && (
        <>
          <Grid min={150}>
            <Stat tone="indigo" label="Records secured" value={num(st.n)} sub={`${st.nulls + st.dups} dropped in cleaning`} />
            <Stat tone="violet" label="Merkle roots" value={num(st.batches)} sub={`B = ${art.B}`} />
            <Stat tone="green" label="Gas savings" value={`${fx((1 - st.gas / st.perFileGas) * 100, 2)}%`} sub="vs 20,000 gas per record" />
            <Stat tone="teal" label="Anchoring fee" value={usd(st.fee)} sub={art.profile.name} />
            <Stat tone="amber" label="Encrypt + hash" value={`${fx(st.encMs, 0)} ms`} sub="measured" />
            <Stat tone="sky" label="Mean blob" value={`${num(st.bytes / st.n)} B`} sub={`${fx(st.bytes / 1e6, 2)} MB total`} />
          </Grid>
          <Card tone="green" top>
            <H tone="green" sub="same network prices, linear scale">Gas and fee: per-record anchoring vs Merkle batching</H>
            <HBars items={[
              { label: "Per-record anchoring", value: st.perFileGas, tone: "rose", text: `${num(st.perFileGas)} gas · ${usd(st.perFileFee)}` },
              { label: "HybridHealthChain", value: st.gas, tone: "green", text: `${num(st.gas)} gas · ${usd(st.fee)}` },
            ]} />
          </Card>
          <Card tone="violet" top>
            <H tone="violet" sub="click a leaf in the tree to see its proof path">Merkle explorer</H>
            <div className="row" style={{ marginBottom: 10 }}>
              <NumIn tone="violet" label={`Batch (0–${art.batches.length - 1})`} value={eb} min={0} max={art.batches.length - 1} onChange={(v) => { setEb(Math.max(0, Math.min(art.batches.length - 1, Math.round(v)))); setEi(0); }} />
              <NumIn tone="violet" label={`Leaf (0–${bat.leaves.length - 1})`} value={ei} min={0} max={bat.leaves.length - 1} onChange={(v) => setEi(Math.max(0, Math.min(bat.leaves.length - 1, Math.round(v))))} />
              <span className="muted">proof = {proof.length} hashes · {proof.length * 32} bytes for {bat.leaves.length} records</span>
            </div>
            {bat.leaves.length <= 16 && <MerkleTree levels={bat.levels} idx={Math.min(ei, bat.leaves.length - 1)} onPick={setEi} />}
            <div style={{ marginTop: 8 }}><ProofChain leaf={bat.leaves[Math.min(ei, bat.leaves.length - 1)]} proof={proof} root={bat.root} ok={eok} /></div>
          </Card>
          <Card tone="slate" top>
            <H tone="slate">Anchoring receipts</H>
            <Table head={["Batch", "Records", "Merkle root", "Gas", "Fee", "Confirm (s)"]}>
              {art.receipts.slice(0, 40).map((r) => (
                <tr key={r.id} className="hover" onClick={() => { setEb(r.id); setEi(0); }}>
                  <td>{r.id}</td><td>{r.n}</td><td className="mono">{short(r.root, 20)}</td><td>{num(r.gasUsed)}</td><td>{usd(r.feeUsd)}</td><td>{fx(r.confirmS, 1)}</td>
                </tr>
              ))}
            </Table>
            {art.receipts.length > 40 && <div className="muted">…and {art.receipts.length - 40} more batches</div>}
            <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}><Btn tone="green" pri onClick={goVerify}>Verify and decrypt records →</Btn></div>
          </Card>
        </>
      )}
    </div>
  );
}

/* ============================ Verify tab ============================ */
async function fullVerify(art, m, blob, skipChecks) {
  const steps = [
    { label: "Metadata lookup", ok: true, detail: `CID ${m.cid.slice(0, 18)}…  batch ${m.batchId}  leaf ${m.idx}` },
    { label: "IPFS fetch", ok: !!blob, detail: blob ? `${blob.length} bytes retrieved` : "not found" },
  ];
  const out = { steps, record: null };
  if (!blob) return out;
  let hashOk = true, merkleOk = true;
  if (!skipChecks) {
    const h = await sha256Hex(blob);
    hashOk = h === m.leaf;
    steps.push({ label: "SHA-256 hash check", ok: hashOk, detail: hashOk ? `${h.slice(0, 16)}… matches metadata` : `${h.slice(0, 16)}… ≠ stored ${m.leaf.slice(0, 16)}…` });
    const b = art.batches[m.batchId];
    const proof = getProof(b.levels, m.idx);
    const root = art.chain.getMerkleRoot(`batch-${m.batchId}`);
    merkleOk = await verifyProof(h, proof, root);
    out.proof = { leaf: h, proof, root, ok: merkleOk };
    steps.push({ label: "Merkle proof vs on-chain root", ok: merkleOk, detail: merkleOk ? `${proof.length} hashes reconstruct root ${root.slice(0, 16)}…` : "reconstructed root ≠ on-chain root" });
  } else steps.push({ label: "Hash + Merkle checks", ok: true, detail: "skipped to test the AES-GCM layer alone" });
  if (!hashOk || !merkleOk) { steps.push({ label: "AES-GCM decrypt", ok: false, detail: "not attempted, access denied" }); return out; }
  try { out.record = await decryptBlob(art.key, blob); steps.push({ label: "AES-GCM decrypt", ok: true, detail: "authentication tag valid" }); }
  catch { steps.push({ label: "AES-GCM decrypt", ok: false, detail: "InvalidTag: authentication failed" }); }
  return out;
}

function VerifyTab({ art }) {
  const [uid, setUid] = useState(""), [skip, setSkip] = useState(false);
  const [res, setRes] = useState(null), [shown, setShown] = useState(0), [adv, setAdv] = useState(null), [tampered, setTampered] = useState([]);
  const orig = useRef(new Map());
  useEffect(() => { if (art && !uid) setUid(art.meta[0].uid); }, [art]);
  if (!art) return <Card tone="amber" tint className="fade">Run the pipeline first (step 2).</Card>;
  const find = () => art.byUid.get(uid.trim().toLowerCase());

  const verify = async (u) => {
    const m = u ? art.byUid.get(u.toLowerCase()) : find();
    if (!m) return setRes({ error: `No record with ID "${u || uid}"` });
    setShown(0); setRes(null);
    const r = await fullVerify(art, m, art.store.get(m.cid), skip);
    setRes(r);
    for (let i = 1; i <= r.steps.length + 1; i++) { await sleep(260); setShown(i); }
  };
  const tamper = () => {
    const m = find(); if (!m) return;
    const b = art.store.get(m.cid);
    if (!orig.current.has(m.cid)) orig.current.set(m.cid, b);
    art.store.set(m.cid, flip(b)); setTampered((t) => [...new Set([...t, m.uid])]); setRes(null);
  };
  const restore = () => { orig.current.forEach((b, cid) => art.store.set(cid, b)); orig.current.clear(); setTampered([]); setRes(null); };
  const adversarial = async () => {
    setAdv({ running: true });
    const n = Math.min(200, art.meta.length), aesN = Math.min(50, n);
    const picks = [...art.meta].sort(() => Math.random() - 0.5).slice(0, n);
    let detected = 0, aesOk = 0;
    for (let i = 0; i < n; i++) {
      const m = picks[i], clean = orig.current.get(m.cid) || art.store.get(m.cid);
      if (!(await fullVerify(art, m, flip(clean), false)).record) detected++;
      if (i < aesN && !(await fullVerify(art, m, flip(clean), true)).record) aesOk++;
      if (i % 20 === 0) { setAdv({ running: true, p: i / n }); await tick(); }
    }
    setAdv({ n, detected, aesN, aesOk });
  };

  return (
    <div className="grid fade" style={{ gap: 14 }}>
      <Card tone="green" top>
        <H tone="green" sub="4-step workflow: metadata → IPFS → hash + Merkle → AES-GCM">Verify and decrypt a record</H>
        <div className="row">
          <Field label="Patient ID" tone="green"><input list="uids" value={uid} onChange={(e) => setUid(e.target.value)} style={{ width: 190 }} /></Field>
          <datalist id="uids">{art.meta.slice(0, 500).map((m) => <option key={m.uid} value={m.uid} />)}</datalist>
          <Btn tone="green" pri onClick={() => verify()}>✔ Verify and decrypt</Btn>
          <Btn tone="rose" onClick={tamper}>☠ Flip 1 bit in stored ciphertext</Btn>
          <Btn tone="slate" onClick={restore} disabled={!tampered.length}>↺ Restore</Btn>
        </div>
        <div className="row" style={{ marginTop: 10, gap: 6, alignItems: "center" }}>
          <span className="muted">Quick pick:</span>
          {art.meta.slice(0, 8).map((m) => <span key={m.uid} className="chip t-green" onClick={() => { setUid(m.uid); verify(m.uid); }}>{m.uid}</span>)}
        </div>
        <label className="muted" style={{ display: "flex", gap: 6, marginTop: 10, alignItems: "center" }}>
          <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /> Skip hash and Merkle checks (tests the AES-GCM tag layer on its own)
        </label>
        {tampered.length > 0 && <div style={{ marginTop: 8 }}><Pill tone="rose">tampered in store: {tampered.join(", ")}</Pill></div>}
      </Card>

      {res?.error && <div className="alert t-rose">{res.error}</div>}
      {res?.steps && (
        <div className="grid" style={{ gap: 6 }}>
          {res.steps.slice(0, shown).map((s, i) => (
            <div key={i} className={`alert fade t-${s.ok ? "green" : "rose"}`}>
              <b>{s.ok ? "✓" : "✗"} Step {i + 1}: {s.label}</b>
              <div className="mono" style={{ marginTop: 2 }}>{s.detail}</div>
            </div>
          ))}
          {shown > res.steps.length && (
            <Card tone={res.record ? "green" : "rose"} tint className="fade">
              {res.proof && <div style={{ marginBottom: 10 }}><ProofChain {...res.proof} /></div>}
              {res.record ? (
                <>
                  <b style={{ color: "var(--d)" }}>🔓 Decrypted record</b>
                  <Grid min={150} style={{ marginTop: 8 }}>
                    {Object.entries(res.record).map(([k, v]) => <div key={k}><div className="muted">{k}</div><div style={{ fontWeight: 600 }}>{String(v)}</div></div>)}
                  </Grid>
                </>
              ) : <b style={{ color: "var(--d)" }}>🚫 Tamper detected, access denied</b>}
            </Card>
          )}
        </div>
      )}

      <Card tone="rose" top>
        <H tone="rose" sub="flips one random bit in up to 200 ciphertexts">Adversarial test</H>
        <Btn tone="rose" onClick={adversarial} disabled={adv?.running}>{adv?.running ? <><span className="spin" /> Running {Math.round((adv.p || 0) * 100)}%</> : "Run adversarial test"}</Btn>
        {adv && !adv.running && (
          <Grid min={220} style={{ marginTop: 12 }}>
            <Stat tone={adv.detected === adv.n ? "green" : "rose"} label="Full workflow detection" value={`${adv.detected}/${adv.n}`} sub={`${fx((adv.detected / adv.n) * 100, 1)}%`} />
            <Stat tone={adv.aesOk === adv.aesN ? "green" : "rose"} label="AES-GCM tag alone (Merkle bypassed)" value={`${adv.aesOk}/${adv.aesN}`} sub={`${fx((adv.aesOk / adv.aesN) * 100, 1)}%`} />
          </Grid>
        )}
      </Card>
    </div>
  );
}

/* ============================ A: Layer-2 ============================ */
function Layer2Tab({ profiles, setProfiles, ethUsd, getKey }) {
  const [N, setN] = useState(1000), [B, setB] = useState(100);
  const [st, setSt] = useState({ running: false, p: 0 }), [res, setRes] = useState(null);
  const edit = (id, k, v) => setProfiles((ps) => ps.map((p) => (p.id === id ? { ...p, [k]: v } : p)));
  const run = async () => {
    setRes(null); setSt({ running: true, p: 0 });
    const key = await getKey();
    const prep = await prepareLeaves(key, makeRecords(N), { onProgress: (p) => setSt({ running: true, p }) });
    const { batches } = await buildBatches(prep.leaves, B);
    const rows = [];
    for (const p of profiles) {
      const chain = new SimChain(p, ethUsd); let totalConfirm = 0;
      for (const b of batches) totalConfirm += chain.storeMerkleRoot(`batch-${b.id}`, b.root).confirmS;
      const S = Math.min(300, N), T = Math.min(100, N); let ok = 0, caught = 0;
      for (let k = 0; k < S + T; k++) {
        const gi = Math.floor(Math.random() * N), b = batches[Math.floor(gi / B)], i = gi - b.start;
        const proof = getProof(b.levels, i), root = chain.getMerkleRoot(`batch-${b.id}`);
        if (k < S) { if (await verifyProof(b.leaves[i], proof, root)) ok++; }
        else { const bad = (b.leaves[i][0] === "0" ? "1" : "0") + b.leaves[i].slice(1); if (!(await verifyProof(bad, proof, root))) caught++; }
      }
      rows.push({ profile: p, gas: chain.totalGas, feeUsd: chain.totalFeeUsd, perRootUsd: chain.totalFeeUsd / batches.length, meanConfirmS: totalConfirm / batches.length, totalConfirmS: totalConfirm, tput: N / (prep.ms / 1000 + totalConfirm), ok, S, caught, T });
    }
    setRes({ N, B, nBatches: batches.length, rows }); setSt({ running: false, p: 1 });
  };
  const bars = (fn, txt) => res.rows.map((r) => ({ label: r.profile.name, value: fn(r), tone: netTone(r.profile.id), text: txt(r) }));
  const l1 = res?.rows.find((r) => r.profile.id === "l1");
  return (
    <div className="grid fade" style={{ gap: 14 }}>
      <Card tone="violet" top>
        <Flow tone="violet" steps={["Batch roots", "Layer-2 anchor tx", "Settled on L1"]} />
        <div className="muted" style={{ marginTop: 8 }}>The encryption, IPFS and Merkle pipeline is unchanged; only the anchoring target differs. Verification results are real computations against each chain's stored root. Fees and confirmation times come from the editable assumptions below. Replace them with receipts from your own testnet deployments before reporting them as measurements.</div>
      </Card>
      <Grid min={300}>
        {profiles.map((p) => (
          <Card key={p.id} tone={netTone(p.id)} top>
            <H tone={netTone(p.id)}>{p.name}</H>
            <Grid min={120}>
              {[["gasPerRoot", "Gas / root", 1000], ["gasPriceGwei", "Gas price (gwei)", 0.001], ["l1DataFeeUsd", "L1 data fee (USD)", 0.001], ["confirmMeanS", "Confirm mean (s)", 0.1], ["confirmStdS", "Confirm std (s)", 0.1]].map(([k, l, s]) => (
                <NumIn key={k} tone={netTone(p.id)} label={l} value={p[k]} step={s} width="100%" onChange={(v) => edit(p.id, k, v)} />
              ))}
            </Grid>
            <div className="muted" style={{ marginTop: 6 }}>{p.settle}</div>
          </Card>
        ))}
      </Grid>
      <Card tone="violet" top>
        <div className="row">
          <NumIn tone="violet" label="Records (workload)" value={N} min={100} max={10000} step={100} onChange={(v) => setN(Math.round(v))} width={120} />
          <NumIn tone="violet" label="Batch size B" value={B} min={1} max={1000} onChange={(v) => setB(Math.max(1, Math.round(v)))} />
          <Btn tone="violet" pri onClick={run} disabled={st.running}>{st.running ? <><span className="spin" /> {Math.round(st.p * 100)}%</> : "▶ Run comparison"}</Btn>
        </div>
      </Card>
      {res && (
        <>
          <Grid min={320}>
            <Card tone="sky" top><H tone="sky" sub={`${res.nBatches} root txs`}>Total anchoring fee</H><HBars items={bars((r) => r.feeUsd, (r) => usd(r.feeUsd))} /></Card>
            <Card tone="amber" top><H tone="amber">Mean confirmation time</H><HBars items={bars((r) => r.meanConfirmS, (r) => `${fx(r.meanConfirmS, 1)} s`)} /></Card>
            <Card tone="green" top><H tone="green" sub="records / second end to end">Throughput</H><HBars items={bars((r) => r.tput, (r) => fx(r.tput, 1))} /></Card>
          </Grid>
          <Card tone="violet" top>
            <H tone="violet">Detailed comparison</H>
            <Table head={["Metric", ...res.rows.map((r) => r.profile.name)]}>
              {[
                ["Fee per root tx", (r) => usd(r.perRootUsd)], ["Total gas", (r) => num(r.gas)], ["Total anchoring time", (r) => `${fx(r.totalConfirmS, 1)} s`],
                ["Proof verification (measured)", (r) => `${r.ok}/${r.S} pass`], ["Tamper detection (measured)", (r) => `${r.caught}/${r.T} caught`],
              ].map(([l, fn]) => <tr key={l}><td style={{ color: "var(--muted)" }}>{l}</td>{res.rows.map((r) => <td key={r.profile.id}>{fn(r)}</td>)}</tr>)}
            </Table>
          </Card>
          <Grid min={280}>
            {res.rows.filter((r) => r.profile.id !== "l1").map((r) => (
              <Card key={r.profile.id} tone={netTone(r.profile.id)} tint>
                <b style={{ color: "var(--d)" }}>{r.profile.name} vs L1</b>
                <div>Fee ×{fx(l1.feeUsd / r.feeUsd, 0)} lower · confirmation ×{fx(l1.meanConfirmS / r.meanConfirmS, 1)} faster</div>
                <div className="muted" style={{ marginTop: 4 }}>Trade-off: {r.profile.settle}.</div>
              </Card>
            ))}
          </Grid>
        </>
      )}
    </div>
  );
}

/* ============================ B: Adaptive batching ============================ */
const CANDS = [10, 50, 100, 250, 500];
const PRESETS = [
  ["L1 quiet (3 gwei)", { chainId: "l1", gwei: 3, lambda: 20, sla: 60 }, "sky"],
  ["L1 congested (150 gwei)", { chainId: "l1", gwei: 150, lambda: 20, sla: 60 }, "slate"],
  ["L2 relaxed", { chainId: "op", gwei: 0.002, lambda: 50, sla: 60 }, "rose"],
  ["ICU real-time (SLA 5 s)", { chainId: "op", gwei: 0.002, lambda: 100, sla: 5 }, "amber"],
];
function AdaptiveTab({ profiles, ethUsd, getKey }) {
  const [chainId, setChainId] = useState("l1");
  const profile = profiles.find((p) => p.id === chainId);
  const [gasGwei, setGasGwei] = useState(30), [lambda, setLambda] = useState(20), [N, setN] = useState(2000);
  const [w, setW] = useState({ g: 1, d: 1, v: 0.5 }), [budget, setBudget] = useState(0.01), [sla, setSla] = useState(60);
  const [meas, setMeas] = useState(null), [busy, setBusy] = useState(false);
  const pickChain = (id) => { setChainId(id); setGasGwei(profiles.find((p) => p.id === id).gasPriceGwei); };
  const preset = (c) => { setChainId(c.chainId); setGasGwei(c.gwei); setLambda(c.lambda); setSla(c.sla); };
  const runMeasure = async () => {
    setBusy(true);
    const key = await getKey(); const prep = await prepareLeaves(key, makeRecords(N)); const out = {};
    for (const B of CANDS) {
      const { batches, buildMs } = await buildBatches(prep.leaves, B);
      const vm = await measureVerify(batches, 200);
      out[B] = { buildMsPerBatch: buildMs / batches.length, verifyUs: vm.avgMs * 1000 };
      await tick();
    }
    setMeas({ out }); setBusy(false);
  };
  const pol = { wGas: w.g, wDelay: w.d, wDepth: w.v, budgetUsd: budget, slaS: sla };
  const rows = useMemo(() => CANDS.map((B) => {
    const m = batchMetrics({ B, profile, gasPriceGwei: gasGwei, ethUsd, lambda }); const nb = Math.ceil(N / B);
    return { ...m, batches: nb, totalGas: nb * profile.gasPerRoot, totalUsd: nb * m.perRootUsd, meas: meas?.out[B] };
  }), [profile, gasGwei, ethUsd, lambda, N, meas]);
  const { scored, chosen } = useMemo(() => pickPolicy(rows, pol), [rows, w, budget, sla]);
  const base = scored.find((r) => r.B === 100);
  const sweep = useMemo(() => [0.1, 0.5, 1, 2, 5].map((mult) => ({
    gwei: gasGwei * mult,
    picks: [1, 10, 100].map((lam) => pickPolicy(CANDS.map((B) => batchMetrics({ B, profile, gasPriceGwei: gasGwei * mult, ethUsd, lambda: lam })), pol).chosen.B),
  })), [profile, gasGwei, ethUsd, w, budget, sla]);
  const pct = (a, b) => (b === 0 ? 0 : (a / b - 1) * 100);

  return (
    <div className="grid fade" style={{ gap: 14 }}>
      <Card tone="amber" top>
        <Flow tone="amber" steps={["B = 10…500", "gas · delay · depth", "policy picks B"]} />
        <div className="row" style={{ marginTop: 12, alignItems: "center", gap: 8 }}>
          <span className="muted">Try a scenario:</span>
          {PRESETS.map(([l, c, t]) => <Btn key={l} tone={t} sm onClick={() => preset(c)}>{l}</Btn>)}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <Select tone="amber" label="Network" value={chainId} onChange={pickChain} options={profiles.map((p) => [p.id, p.name])} width={230} />
          <NumIn tone="amber" label="Gas price (gwei)" value={gasGwei} min={0.0001} step={0.001} onChange={setGasGwei} />
          <NumIn tone="amber" label="Arrival (records/s)" value={lambda} min={0.1} step={1} onChange={setLambda} width={110} />
          <NumIn tone="amber" label="Workload (records)" value={N} min={100} max={10000} step={100} onChange={(v) => setN(Math.round(v))} width={110} />
          <NumIn tone="amber" label="Budget (USD/record)" value={budget} min={0.0001} step={0.001} onChange={setBudget} width={110} />
          <NumIn tone="amber" label="Delay SLA (s)" value={sla} min={1} onChange={setSla} width={90} />
        </div>
        <Grid min={200} style={{ marginTop: 12 }}>
          {[["g", "Weight: gas cost", "sky"], ["d", "Weight: commit delay", "rose"], ["v", "Weight: proof depth", "violet"]].map(([k, l, t]) => (
            <Field key={k} label={`${l}: ${w[k]}`} tone={t}><input type="range" min={0} max={2} step={0.1} value={w[k]} onChange={(e) => setW((p) => ({ ...p, [k]: parseFloat(e.target.value) }))} /></Field>
          ))}
        </Grid>
        <div className="muted" style={{ marginTop: 8 }}>Policy: minimise <code>wGas·cost/budget + wDelay·worstDelay/SLA + wDepth·depth/10</code> over B ∈ {"{10, 50, 100, 250, 500}"}, excluding sizes that break the delay SLA. Gas and delay are model-based; build and verify times are measured.</div>
        <div style={{ marginTop: 8 }}><Btn tone="amber" onClick={runMeasure} disabled={busy}>{busy ? <><span className="spin" /> Measuring…</> : meas ? "↻ Re-measure build / verify time" : "⏱ Measure build / verify time (real Merkle trees)"}</Btn></div>
      </Card>

      <Grid min={170}>
        <Stat tone="green" label="Policy picks" value={`B = ${chosen.B}`} sub={`${chosen.batches} roots for ${num(N)} records`} />
        {base && <Stat tone="sky" label="Gas vs fixed B = 100" value={`${pct(chosen.totalGas, base.totalGas) >= 0 ? "+" : ""}${fx(pct(chosen.totalGas, base.totalGas), 0)}%`} sub={`${num(chosen.totalGas)} vs ${num(base.totalGas)}`} />}
        {base && <Stat tone="rose" label="Worst delay vs B = 100" value={`${chosen.worstDelayS - base.worstDelayS >= 0 ? "+" : ""}${fx(chosen.worstDelayS - base.worstDelayS, 1)} s`} sub={`${fx(chosen.worstDelayS, 1)} s vs ${fx(base.worstDelayS, 1)} s`} />}
        {base && <Stat tone="violet" label="Objective" value={`${fx(chosen.score, 2)} vs ${fx(base.score, 2)}`} sub="lower is better" />}
      </Grid>

      <Grid min={340}>
        <Card tone="amber" top>
          <H tone="amber" sub="hover a point">Cost vs delay trade-off</H>
          <Scatter pts={scored.map((r) => ({ B: r.B, x: r.worstDelayS, y: r.costPerRecordUsd, hot: r.B === chosen.B, bad: !r.feasible }))} />
        </Card>
        <Card tone="indigo" top>
          <H tone="indigo" sub="lower is better">Policy score by batch size</H>
          <HBars items={scored.map((r) => ({ label: `B = ${r.B}${r.B === chosen.B ? "  ★" : r.B === 100 ? "  (baseline)" : ""}`, value: r.score, tone: r.B === chosen.B ? "green" : r.feasible ? "indigo" : "rose", text: fx(r.score, 2) }))} />
        </Card>
      </Grid>

      <Card tone="amber" top>
        <H tone="amber">Full comparison</H>
        <Table head={["B", "Batches", "Total gas", "Total fee", "Gas savings", "Depth", "Proof (B)", "Build / batch", "Verify / proof", "Mean delay", "Worst delay", ""]}>
          {scored.map((r) => (
            <tr key={r.B} style={{ background: r.B === chosen.B ? "#e2f7e9" : undefined }}>
              <td><b>{r.B}</b></td><td>{num(r.batches)}</td><td>{num(r.totalGas)}</td><td>{usd(r.totalUsd)}</td><td>{fx(r.savingsPct, 2)}%</td><td>{r.depth}</td><td>{r.proofBytes}</td>
              <td>{r.meas ? `${fx(r.meas.buildMsPerBatch, 2)} ms` : "—"}</td><td>{r.meas ? `${fx(r.meas.verifyUs, 0)} µs` : "—"}</td>
              <td>{fx(r.meanDelayS, 1)} s</td><td>{fx(r.worstDelayS, 1)} s</td>
              <td>{r.B === chosen.B && <Pill tone="green">policy pick</Pill>} {r.B === 100 && <Pill tone="slate">fixed baseline</Pill>} {!r.feasible && <Pill tone="rose">breaks SLA</Pill>}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card tone="teal" top>
        <H tone="teal" sub="the policy adapts as conditions change">Policy pick across conditions</H>
        <Table head={["Gas price (gwei)", "1 rec/s", "10 rec/s", "100 rec/s"]}>
          {sweep.map((s) => <tr key={s.gwei}><td>{num(s.gwei, 4)}</td>{s.picks.map((b, i) => <td key={i}><Pill tone={b <= 50 ? "rose" : b <= 100 ? "amber" : "green"}>B = {b}</Pill></td>)}</tr>)}
        </Table>
      </Card>
    </div>
  );
}

/* ============================ C: IoT vitals ============================ */
const VITALS = [["HR", "Heart rate (bpm)", "#e11d48", 55, 100], ["SpO2", "SpO₂ (%)", "#0284c7", 94, 100], ["ECG", "ECG R-peak (mV)", "#7c3aed", 0.7, 1.3]];
const IOT0 = { running: false, sec: 0, samples: 0, buf: 0, hist: {}, batches: [], anchored: 0, gas: 0, fee: 0, latSum: 0, samplesAnchored: 0 };
function IotTab({ profiles, ethUsd }) {
  const [cfg, setCfg] = useState({ devices: 5, windowS: 5, speed: 5, chainId: "op" });
  const [s, setS] = useState(IOT0), [msg, setMsg] = useState(null), [dev, setDev] = useState(0);
  const r = useRef({ t: 0, buf: [], id: 0, timer: null, chain: null, cfg: null });
  useEffect(() => () => clearInterval(r.current.timer), []);

  const ticker = async () => {
    const R = r.current; R.t += 1;
    const fresh = []; for (let d = 0; d < R.cfg.devices; d++) fresh.push(...genVitals(d, R.t));
    R.buf.push(...fresh);
    const seal = R.t % R.cfg.windowS === 0, samples = seal ? R.buf : null;
    if (seal) R.buf = [];
    setS((p) => {
      const hist = { ...p.hist };
      for (const f of fresh) { const h = (hist[f.dev] = { ...(hist[f.dev] || {}) }); h[f.vital] = [...(h[f.vital] || []).slice(-59), f.value]; }
      return { ...p, hist, sec: R.t, samples: p.samples + fresh.length, buf: seal ? 0 : R.buf.length };
    });
    if (!seal) return;
    const id = R.id++;
    const leaves = await Promise.all(samples.map(leafForSample));
    const { root, levels } = await buildMerkle(leaves);
    const key = `iot-${id}`, rc = R.chain.storeMerkleRoot(key, root);
    const b = { id, key, n: samples.length, root, levels, samples, rc, status: "pending", t: R.t };
    setS((p) => ({ ...p, batches: [b, ...p.batches].slice(0, 30), anchored: p.anchored + 1, gas: p.gas + rc.gasUsed, fee: p.fee + rc.feeUsd, samplesAnchored: p.samplesAnchored + samples.length, latSum: p.latSum + R.cfg.windowS / 2 + rc.confirmS }));
    setTimeout(() => setS((p) => ({ ...p, batches: p.batches.map((x) => (x.id === id ? { ...x, status: "confirmed" } : x)) })), (rc.confirmS * 1000) / R.cfg.speed);
  };
  const start = () => {
    const R = r.current; clearInterval(R.timer);
    R.t = 0; R.buf = []; R.id = 0; R.cfg = { ...cfg };
    R.chain = new SimChain(profiles.find((p) => p.id === cfg.chainId), ethUsd);
    setMsg(null); setDev(0); setS({ ...IOT0, running: true });
    R.timer = setInterval(ticker, 1000 / cfg.speed);
  };
  const stop = () => { clearInterval(r.current.timer); setS((p) => ({ ...p, running: false })); };
  const verify = async (b, tamper) => {
    const i = Math.floor(Math.random() * b.samples.length);
    let smp = b.samples[i];
    if (tamper) smp = { ...smp, value: +(smp.value + 1 + Math.random() * 5).toFixed(2) };
    const proof = getProof(b.levels, i), leaf = await leafForSample(smp), t0 = performance.now();
    const root = r.current.chain.getMerkleRoot(b.key);
    const ok = await verifyProof(leaf, proof, root);
    setMsg({ b: b.id, smp, ok, ms: performance.now() - t0, tamper, proof, leaf, root });
  };
  const perSampleFee = s.anchored ? s.samplesAnchored * (s.fee / s.anchored) : 0;
  const savings = s.samplesAnchored ? (1 - s.anchored / s.samplesAnchored) * 100 : 0;
  const good = msg && (msg.tamper ? !msg.ok : msg.ok);
  return (
    <div className="grid fade" style={{ gap: 14 }}>
      <Card tone="rose" top>
        <Flow tone="rose" steps={["IoT and wearable streams", "Edge node micro-batch", "Merkle anchor on blockchain"]} />
        <div className="muted" style={{ marginTop: 8 }}>Simulated wearables emit heart rate, SpO₂ and an ECG summary value once per simulated second per device. The edge node seals a micro-batch every window, hashes each sample into a Merkle tree and anchors the root. Hashing and proof verification are real; the chain is simulated.</div>
        <div className="row" style={{ marginTop: 12 }}>
          <NumIn tone="rose" label="Devices" value={cfg.devices} min={1} max={20} onChange={(v) => setCfg((c) => ({ ...c, devices: Math.max(1, Math.round(v)) }))} width={70} />
          <NumIn tone="rose" label="Window (s)" value={cfg.windowS} min={1} max={10} onChange={(v) => setCfg((c) => ({ ...c, windowS: Math.max(1, Math.round(v)) }))} width={70} />
          <Select tone="rose" label="Speed" value={cfg.speed} onChange={(v) => setCfg((c) => ({ ...c, speed: Number(v) }))} options={[[1, "1× real time"], [5, "5×"], [10, "10×"]]} />
          <Select tone="rose" label="Anchor to" value={cfg.chainId} onChange={(v) => setCfg((c) => ({ ...c, chainId: v }))} options={profiles.map((p) => [p.id, p.name])} width={240} />
          {s.running ? <Btn tone="slate" pri onClick={stop}>■ Stop</Btn> : <Btn tone="rose" pri onClick={start}>▶ Start stream</Btn>}
        </div>
      </Card>

      <Grid min={150}>
        <Stat tone="slate" label="Elapsed" value={`${s.sec} s`} sub={`${s.running ? "streaming" : "stopped"} · ${s.buf} buffered`} />
        <Stat tone="sky" label="Samples" value={num(s.samples)} />
        <Stat tone="violet" label="Micro-batches" value={s.anchored} sub={`window ${cfg.windowS} s`} />
        <Stat tone="green" label="Total fee" value={usd(s.fee)} sub={`${num(s.gas)} gas`} />
        <Stat tone="teal" label="Gas saved" value={`${fx(savings, 1)}%`} sub={`per-sample would cost ${usd(perSampleFee)}`} />
        <Stat tone="amber" label="Sample → verifiable" value={s.anchored ? `${fx(s.latSum / s.anchored, 1)} s` : "—"} sub="window wait + confirmation" />
      </Grid>

      <Card tone="rose" top>
        <div className="row" style={{ alignItems: "center", marginBottom: 8 }}>
          <b style={{ color: "var(--d)" }}>Live vitals</b>
          <div className="row" style={{ gap: 6, marginLeft: "auto" }}>
            {Array.from({ length: r.current.cfg?.devices || cfg.devices }, (_, d) => <span key={d} className={`chip t-rose ${d === dev ? "key" : ""}`} onClick={() => setDev(d)}>Device {d}</span>)}
          </div>
        </div>
        <Grid min={250}>
          {VITALS.map(([k, label, color, lo, hi]) => {
            const data = s.hist[dev]?.[k] || [];
            return (
              <div key={k} className="card" style={{ padding: 10 }}>
                <div className="row" style={{ justifyContent: "space-between" }}><span className="muted">{label}</span><b style={{ color }}>{data.length ? fx(data[data.length - 1], k === "ECG" ? 2 : 1) : "—"}</b></div>
                <LineChart data={data} color={color} min={lo} max={hi} fmt={(v) => fx(v, k === "ECG" ? 1 : 0)} />
              </div>
            );
          })}
        </Grid>
      </Card>

      {msg && (
        <Card tone={good ? "green" : "rose"} tint className="fade">
          <b style={{ color: "var(--d)" }}>{msg.tamper ? (msg.ok ? "Tamper NOT detected (unexpected)" : "🛡 Tamper detected: modified sample failed the Merkle proof") : msg.ok ? "✓ Sample verified against on-chain root" : "✗ Verification failed"}</b>
          <div className="mono" style={{ margin: "4px 0 8px" }}>batch {msg.b} · device {msg.smp.dev} · {msg.smp.vital} = {msg.smp.value} @ t = {msg.smp.t} s · {msg.proof.length} hashes · {fx(msg.ms, 2)} ms</div>
          <ProofChain leaf={msg.leaf} proof={msg.proof} root={msg.root} ok={msg.ok} />
        </Card>
      )}

      <Card tone="slate" top>
        <H tone="slate" sub="newest first">Micro-batch timeline</H>
        <Table head={["Batch", "t (s)", "Samples", "Root", "Fee", "Confirm (s)", "Status", ""]}>
          {s.batches.map((b) => (
            <tr key={b.id}>
              <td>{b.id}</td><td>{b.t}</td><td>{b.n}</td><td className="mono">{short(b.root, 16)}</td><td>{usd(b.rc.feeUsd)}</td><td>{fx(b.rc.confirmS, 1)}</td>
              <td><Pill tone={b.status === "confirmed" ? "green" : "amber"}>{b.status}</Pill></td>
              <td><Btn tone="green" sm onClick={() => verify(b, false)}>Verify</Btn> <Btn tone="rose" sm onClick={() => verify(b, true)}>Tamper + verify</Btn></td>
            </tr>
          ))}
        </Table>
        {!s.batches.length && <div className="muted">Start the stream to see micro-batches appear.</div>}
      </Card>
    </div>
  );
}

/* ============================ App ============================ */
const TABS = [["data", "Data", "teal"], ["pipeline", "Pipeline", "indigo"], ["verify", "Verify", "green"], ["layer2", "A · Layer-2", "violet"], ["adaptive", "B · Adaptive batching", "amber"], ["iot", "C · IoT vitals", "rose"]];
export default function App() {
  const [tab, setTab] = useState("data");
  const [dataset, setDataset] = useState({ name: "7 sample patients", records: SAMPLE_RECORDS });
  const [profiles, setProfiles] = useState(DEFAULT_PROFILES);
  const [ethUsd, setEthUsd] = useState(3000);
  const [art, setArt] = useState(null);
  const keyRef = useRef(null);
  const getKey = async () => (keyRef.current ||= await generateKey());
  const useDataset = (records, name) => { setDataset({ name, records }); setArt(null); setTab("pipeline"); };
  const pane = (id, node) => <div style={{ display: tab === id ? "block" : "none" }}>{node}</div>;
  return (
    <div className="hhc">
      <style>{CSS}</style>
      <div className="hero">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div><h1>🏥⛓ HybridHealthChain</h1><p>AES-256-GCM · IPFS off-chain storage · Merkle batching · Ethereum + Layer-2 anchoring</p></div>
          <div className="row" style={{ alignItems: "center", gap: 10 }}>
            <span className="badge">📁 {dataset.name} · {num(dataset.records.length)} records</span>
            <label className="badge" style={{ display: "flex", gap: 6, alignItems: "center" }}>ETH $<input type="number" value={ethUsd} min={1} step={100} onChange={(e) => setEthUsd(parseFloat(e.target.value) || 1)} /></label>
          </div>
        </div>
        <p style={{ marginTop: 8, fontSize: 11.5 }}>Real: AES-256-GCM, SHA-256, Merkle proofs (Web Crypto). Simulated: IPFS store, blockchain, fees and confirmation times.</p>
      </div>
      <div className="tabs">
        {TABS.map(([id, label, tone], i) => (
          <button key={id} className={`tab t-${tone} ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}><i>{i < 3 ? i + 1 : "★"}</i>{label}</button>
        ))}
      </div>
      <div className="page">
        {pane("data", <DataTab dataset={dataset} onUse={useDataset} />)}
        {pane("pipeline", <PipelineTab records={dataset.records} profiles={profiles} ethUsd={ethUsd} getKey={getKey} art={art} setArt={setArt} goVerify={() => setTab("verify")} />)}
        {pane("verify", <VerifyTab art={art} />)}
        {pane("layer2", <Layer2Tab profiles={profiles} setProfiles={setProfiles} ethUsd={ethUsd} getKey={getKey} />)}
        {pane("adaptive", <AdaptiveTab profiles={profiles} ethUsd={ethUsd} getKey={getKey} />)}
        {pane("iot", <IotTab profiles={profiles} ethUsd={ethUsd} />)}
      </div>
    </div>
  );
}
