// core.js - HybridHealthChain core logic (pure JS, zero dependencies).
// Real:      AES-256-GCM, SHA-256, Merkle build / proof / verify (Web Crypto).
// Simulated: IPFS store (in-memory), blockchain (SimChain), fees and confirmation times.
//            Replace SimChain with an ethers.js contract wrapper to use a real testnet.

const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;
const rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const tick = () => new Promise((r) => setTimeout(r, 0));

export const PER_FILE_GAS = 20000; // baseline: one SSTORE-style tx per record

// ---------- hex / hashing ----------
export const toHex = (buf) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

export const fromHex = (hex) => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

export const sha256Hex = async (data) =>
  toHex(await subtle().digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));

// ---------- AES-256-GCM ----------
export const generateKey = () =>
  subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);

// blob = 12-byte nonce || ciphertext || 16-byte GCM tag
export async function encryptRecord(key, record) {
  const nonce = rand(12);
  const pt = enc.encode(JSON.stringify(record));
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: nonce }, key, pt));
  const blob = new Uint8Array(12 + ct.length);
  blob.set(nonce, 0);
  blob.set(ct, 12);
  return blob;
}

export async function decryptBlob(key, blob) {
  try {
    const pt = await subtle().decrypt({ name: "AES-GCM", iv: blob.slice(0, 12) }, key, blob.slice(12));
    return JSON.parse(dec.decode(pt));
  } catch {
    throw new Error("InvalidTag: AES-GCM authentication failed");
  }
}

// ---------- CIDv0-format identifier ----------
// Base58 multihash (0x12 0x20 || sha256) -> 46 chars starting "Qm".
// Real `ipfs add` wraps data in UnixFS/dag-pb first, so real CIDs differ.
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function cidFromDigest(hex) {
  const bytes = new Uint8Array(34);
  bytes[0] = 0x12;
  bytes[1] = 0x20;
  bytes.set(fromHex(hex), 2);
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let s = "";
  while (n > 0n) {
    s = B58[Number(n % 58n)] + s;
    n /= 58n;
  }
  return s;
}

// ---------- Merkle tree (SHA-256, last-node duplication) ----------
export async function buildMerkle(leaves) {
  if (!leaves.length) return { root: "", levels: [] };
  let level = [...leaves];
  const levels = [level];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const l = level[i];
      const r = level[i + 1] ?? level[i];
      next.push(await sha256Hex(fromHex(l + r)));
    }
    level = next;
    levels.push(level);
  }
  return { root: level[0], levels };
}

// proof entries: { h: siblingHash, p: "L" | "R" } (position of the sibling)
export function getProof(levels, index) {
  const proof = [];
  let i = index;
  for (let d = 0; d < levels.length - 1; d++) {
    const isRight = i % 2 === 1;
    const sib = levels[d][isRight ? i - 1 : i + 1] ?? levels[d][i];
    proof.push({ h: sib, p: isRight ? "L" : "R" });
    i = Math.floor(i / 2);
  }
  return proof;
}

export async function verifyProof(leaf, proof, root) {
  if (!root) return false;
  let cur = leaf;
  for (const { h, p } of proof) cur = await sha256Hex(fromHex(p === "R" ? cur + h : h + cur));
  return cur === root;
}

// ---------- simulated chain ----------
// All values below are ASSUMPTIONS - overwrite them with receipts measured on a real testnet.
export const DEFAULT_PROFILES = [
  { id: "l1", name: "Ethereum Sepolia (L1)", gasPerRoot: 30000, gasPriceGwei: 30, l1DataFeeUsd: 0,
    confirmMeanS: 14.3, confirmStdS: 4.1, settle: "Final on L1 after ~2 epochs (about 13 min typical)" },
  { id: "op", name: "Optimistic rollup (OP-style L2)", gasPerRoot: 30000, gasPriceGwei: 0.002, l1DataFeeUsd: 0.001,
    confirmMeanS: 2, confirmStdS: 0.5, settle: "Batch posted to L1 within minutes; challenge window about 7 days on mainnet" },
  { id: "zk", name: "ZK rollup (zkSync-style L2)", gasPerRoot: 30000, gasPriceGwei: 0.02, l1DataFeeUsd: 0.005,
    confirmMeanS: 1.5, confirmStdS: 0.5, settle: "Validity proof settles on L1 (typically hours)" },
];

export function normal(mean, std) {
  const u = 1 - Math.random();
  const v = Math.random();
  return mean + std * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Mirrors MerkleRootCommitment.sol: owner-only, write-once per batch id.
export class SimChain {
  constructor(profile, ethUsd = 3000) {
    this.profile = profile;
    this.ethUsd = ethUsd;
    this.owner = "0xOWNER";
    this.roots = new Map();
    this.txCount = 0;
    this.totalGas = 0;
    this.totalFeeUsd = 0;
  }
  storeMerkleRoot(batchId, root, sender = this.owner) {
    if (sender !== this.owner) throw new Error("Unauthorized");
    if (this.roots.has(batchId)) throw new Error("Already committed");
    this.roots.set(batchId, root);
    const p = this.profile;
    const gasUsed = p.gasPerRoot;
    const feeUsd = gasUsed * p.gasPriceGwei * 1e-9 * this.ethUsd + p.l1DataFeeUsd;
    const confirmS = Math.max(0.2, normal(p.confirmMeanS, p.confirmStdS));
    this.txCount++;
    this.totalGas += gasUsed;
    this.totalFeeUsd += feeUsd;
    return { txHash: "0x" + toHex(rand(32)), gasUsed, feeUsd, confirmS };
  }
  getMerkleRoot(batchId) {
    return this.roots.get(batchId) ?? null;
  }
}

// ---------- dataset ----------
export const SAMPLE_RECORDS = [
  { patient_uid: "P001", name: "Rajan Sharma", age: 45, gender: "Male", diagnosis: "Hypertension", medication: "Amlodipine 5mg", blood_group: "O+" },
  { patient_uid: "P002", name: "Priya Mehta", age: 32, gender: "Female", diagnosis: "Type 2 Diabetes", medication: "Metformin 500mg", blood_group: "A+" },
  { patient_uid: "P003", name: "Arjun Patel", age: 58, gender: "Male", diagnosis: "Coronary Artery Disease", medication: "Aspirin 75mg", blood_group: "B+" },
  { patient_uid: "P004", name: "Sunita Verma", age: 41, gender: "Female", diagnosis: "Asthma", medication: "Salbutamol", blood_group: "AB-" },
  { patient_uid: "P005", name: "Deepak Singh", age: 67, gender: "Male", diagnosis: "Osteoarthritis", medication: "Ibuprofen 400mg", blood_group: "O-" },
  { patient_uid: "P006", name: "Kavitha Nair", age: 29, gender: "Female", diagnosis: "Migraine", medication: "Sumatriptan", blood_group: "A-" },
  { patient_uid: "P007", name: "Vikram Rao", age: 53, gender: "Male", diagnosis: "CKD Stage 3", medication: "Losartan 50mg", blood_group: "B-" },
];

const DIAG = ["Hypertension", "Type 2 Diabetes", "Asthma", "Migraine", "Anemia", "COPD", "Hypothyroidism", "Osteoarthritis"];
const MEDS = ["Amlodipine 5mg", "Metformin 500mg", "Salbutamol", "Sumatriptan", "Iron 65mg", "Tiotropium", "Levothyroxine 50mcg", "Ibuprofen 400mg"];
const BG = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Synthetic records only - contains no real patient data.
export function makeRecords(n, startId = 1) {
  return Array.from({ length: n }, (_, i) => {
    const id = startId + i;
    return {
      patient_uid: `S${String(id).padStart(6, "0")}`,
      name: `Synthetic ${id}`,
      age: 18 + Math.floor(Math.random() * 72),
      gender: pick(["Male", "Female"]),
      diagnosis: pick(DIAG),
      medication: pick(MEDS),
      blood_group: pick(BG),
    };
  });
}

// ---------- batching pipeline ----------
export async function prepareLeaves(key, records, { keepBlobs = false, onProgress } = {}) {
  const t0 = performance.now();
  const leaves = [];
  const blobs = keepBlobs ? [] : null;
  let bytes = 0;
  for (let i = 0; i < records.length; i++) {
    const blob = await encryptRecord(key, records[i]);
    bytes += blob.length;
    leaves.push(await sha256Hex(blob));
    if (keepBlobs) blobs.push(blob);
    if (i % 100 === 0) {
      if (onProgress) onProgress(i / records.length);
      await tick();
    }
  }
  return { leaves, blobs, bytes, ms: performance.now() - t0 };
}

export async function buildBatches(leaves, B) {
  const t0 = performance.now();
  const batches = [];
  for (let s = 0, id = 0; s < leaves.length; s += B, id++) {
    const slice = leaves.slice(s, s + B);
    const { root, levels } = await buildMerkle(slice);
    batches.push({ id, start: s, leaves: slice, root, levels });
  }
  return { batches, buildMs: performance.now() - t0 };
}

export async function measureVerify(batches, samples = 200) {
  const jobs = [];
  for (let k = 0; k < samples; k++) {
    const b = batches[Math.floor(Math.random() * batches.length)];
    const i = Math.floor(Math.random() * b.leaves.length);
    jobs.push({ leaf: b.leaves[i], proof: getProof(b.levels, i), root: b.root });
  }
  let ok = 0;
  const t0 = performance.now();
  for (const j of jobs) if (await verifyProof(j.leaf, j.proof, j.root)) ok++;
  return { avgMs: (performance.now() - t0) / samples, okCount: ok, samples };
}

// ---------- adaptive batch-size policy (feature B) ----------
// Analytic model per candidate batch size B. lambda = record arrival rate (records/s).
export function batchMetrics({ B, profile, gasPriceGwei, ethUsd, lambda }) {
  const perRootUsd = profile.gasPerRoot * gasPriceGwei * 1e-9 * ethUsd + profile.l1DataFeeUsd;
  const depth = Math.ceil(Math.log2(B));
  return {
    B,
    depth,
    proofBytes: depth * 32,
    perRootUsd,
    costPerRecordUsd: perRootUsd / B,
    savingsPct: (1 - profile.gasPerRoot / (B * PER_FILE_GAS)) * 100,
    meanDelayS: (B - 1) / (2 * lambda) + profile.confirmMeanS,
    worstDelayS: (B - 1) / lambda + profile.confirmMeanS,
  };
}

// Scalarised objective with fixed references so absolute gas price matters:
// J = wGas*cost/budget + wDelay*worstDelay/SLA + wDepth*depth/maxDepth.
// Candidates violating the delay SLA are excluded when any candidate is feasible.
export function pickPolicy(rows, { wGas, wDelay, wDepth, budgetUsd, slaS, maxDepth = 10 }) {
  const scored = rows.map((r) => ({
    ...r,
    score: wGas * (r.costPerRecordUsd / budgetUsd) + wDelay * (r.worstDelayS / slaS) + wDepth * (r.depth / maxDepth),
    feasible: r.worstDelayS <= slaS,
  }));
  const pool = scored.filter((r) => r.feasible);
  const chosen = pool.length
    ? pool.reduce((a, b) => (b.score < a.score ? b : a))
    : scored.reduce((a, b) => (b.worstDelayS < a.worstDelayS ? b : a));
  return { scored, chosen };
}

// ---------- IoT vitals (feature C) ----------
// ECG here is a per-second summary value (R-peak mV); a raw 250 Hz waveform would be
// buffered as fixed-size chunks and each chunk hashed as one leaf.
export function genVitals(dev, t) {
  const hr = 72 + 9 * Math.sin(t / 15 + dev) + (Math.random() - 0.5) * 3;
  const spo2 = Math.min(100, 97 + (Math.random() - 0.5) * 2.5);
  const ecg = 1.0 + (Math.random() - 0.5) * 0.3;
  return [
    { dev, t, vital: "HR", value: +hr.toFixed(1) },
    { dev, t, vital: "SpO2", value: +spo2.toFixed(1) },
    { dev, t, vital: "ECG", value: +ecg.toFixed(2) },
  ];
}

export const leafForSample = (s) => sha256Hex(JSON.stringify([s.dev, s.t, s.vital, s.value]));
