// sheet.js - zero-dependency spreadsheet reader for the browser.
// Supports .xlsx / .xlsm (zip + XML via DecompressionStream + DOMParser) and .csv / .tsv.
// Not supported: legacy binary .xls (save as .xlsx or CSV in Excel).

const utf8 = new TextDecoder();

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function openZip(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This does not look like a valid .xlsx file.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    files.set(utf8.decode(u8.subarray(p + 46, p + 46 + nameLen)), { method, csize, lho });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { u8, dv, files };
}

async function readText(zip, name) {
  const f = zip.files.get(name);
  if (!f) return null;
  const nameLen = zip.dv.getUint16(f.lho + 26, true);
  const extraLen = zip.dv.getUint16(f.lho + 28, true);
  const start = f.lho + 30 + nameLen + extraLen;
  const data = zip.u8.subarray(start, start + f.csize);
  if (f.method === 0) return utf8.decode(data);
  if (f.method === 8) return utf8.decode(await inflateRaw(data));
  throw new Error("Unsupported zip compression method in this file.");
}

const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const kids = (el, tag) => Array.from(el.children).filter((c) => c.localName === tag);

function colIndex(ref) {
  const m = /^([A-Z]+)/i.exec(ref);
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const BUILTIN_DATE_FMT = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
function isDateFormat(code) {
  const c = code.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "");
  return /[ymdhs]/i.test(c);
}

function serialToText(serial, date1904) {
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const ms = Math.round(serial * 86400000);
  const d = new Date(epoch + ms);
  const iso = d.toISOString();
  if (serial < 1) return iso.slice(11, 19);
  return Number.isInteger(serial) ? iso.slice(0, 10) : iso.slice(0, 19).replace("T", " ");
}

function textOf(si) {
  let out = "";
  for (const t of si.getElementsByTagName("t")) if (t.parentNode.localName !== "rPh") out += t.textContent;
  return out;
}

async function parseXlsx(buf) {
  const zip = openZip(buf);
  const wbXml = await readText(zip, "xl/workbook.xml");
  if (!wbXml) throw new Error("No workbook found inside this file.");
  const wb = xml(wbXml);
  const date1904 = wb.getElementsByTagName("workbookPr")[0]?.getAttribute("date1904") === "1";
  const relXml = xml((await readText(zip, "xl/_rels/workbook.xml.rels")) || "<r/>");
  const rels = new Map();
  for (const r of relXml.getElementsByTagName("Relationship")) {
    let t = r.getAttribute("Target");
    t = t.startsWith("/") ? t.slice(1) : "xl/" + t;
    rels.set(r.getAttribute("Id"), t);
  }

  const ssXml = await readText(zip, "xl/sharedStrings.xml");
  const shared = ssXml ? Array.from(xml(ssXml).getElementsByTagName("si"), textOf) : [];

  const dateXf = new Set();
  const stXml = await readText(zip, "xl/styles.xml");
  if (stXml) {
    const st = xml(stXml);
    const custom = new Map();
    for (const nf of st.getElementsByTagName("numFmt")) custom.set(+nf.getAttribute("numFmtId"), nf.getAttribute("formatCode"));
    const xfs = st.getElementsByTagName("cellXfs")[0];
    if (xfs) {
      Array.from(xfs.children).forEach((xf, i) => {
        const id = +xf.getAttribute("numFmtId");
        if (BUILTIN_DATE_FMT.has(id) || (custom.has(id) && isDateFormat(custom.get(id)))) dateXf.add(i);
      });
    }
  }

  const sheets = [];
  for (const s of wb.getElementsByTagName("sheet")) {
    const path = rels.get(s.getAttribute("r:id")) || rels.get(s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"));
    const sx = path && (await readText(zip, path));
    if (!sx) continue;
    const doc = xml(sx);
    const rows = [];
    for (const row of doc.getElementsByTagName("row")) {
      const r = +row.getAttribute("r") - 1;
      const arr = [];
      for (const c of kids(row, "c")) {
        const ref = c.getAttribute("r");
        const idx = ref ? colIndex(ref) : arr.length;
        const t = c.getAttribute("t");
        const v = c.getElementsByTagName("v")[0]?.textContent;
        let val = "";
        if (t === "s") val = shared[+v] ?? "";
        else if (t === "inlineStr") val = textOf(c);
        else if (t === "str") val = v ?? "";
        else if (t === "b") val = v === "1";
        else if (t === "e") val = "";
        else if (v !== undefined && v !== "") {
          const num = Number(v);
          val = dateXf.has(+c.getAttribute("s")) && Number.isFinite(num) ? serialToText(num, date1904) : num;
        }
        arr[idx] = val;
      }
      for (let i = 0; i < arr.length; i++) if (arr[i] === undefined) arr[i] = "";
      rows[Number.isFinite(r) && r >= 0 ? r : rows.length] = arr;
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    sheets.push({ name: s.getAttribute("name"), rows });
  }
  return sheets;
}

export function parseCSV(text) {
  text = text.replace(/^﻿/, "");
  const head = text.split(/\r?\n/, 1)[0];
  const delim = [",", ";", "\t"].map((d) => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((v) => (v !== "" && !isNaN(v) && v.trim() !== "" && !/^0\d/.test(v) ? Number(v) : v)));
}

// -> [{ name, rows: any[][] }]
export async function readSpreadsheet(file) {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  if (head[0] === 0x50 && head[1] === 0x4b) return parseXlsx(buf); // "PK" = zip = xlsx
  if (head[0] === 0xd0 && head[1] === 0xcf) {
    throw new Error("Legacy .xls files are not supported. In Excel choose Save As -> .xlsx (or CSV) and upload that.");
  }
  const text = utf8.decode(buf);
  if (/\u0000/.test(text.slice(0, 512))) throw new Error("Unrecognised file type. Upload .xlsx or .csv.");
  return [{ name: file.name, rows: parseCSV(text) }];
}

// First non-empty row = headers. Blank/duplicate headers are repaired.
export function toTable(rows) {
  const first = rows.findIndex((r) => r.some((v) => v !== "" && v !== undefined));
  if (first < 0) return { headers: [], data: [] };
  const width = Math.max(...rows.slice(first).map((r) => r.length));
  const seen = new Map();
  const headers = Array.from({ length: width }, (_, i) => {
    let h = String(rows[first][i] ?? "").trim() || `column_${i + 1}`;
    const k = (seen.get(h) || 0) + 1;
    seen.set(h, k);
    return k > 1 ? `${h}_${k}` : h;
  });
  const data = rows.slice(first + 1).map((r) => headers.map((_, i) => r[i] ?? ""));
  return { headers, data };
}

export function guessUidColumn(headers) {
  const exact = headers.find((h) => /^(patient[\s_-]?)?(uid|id|mrn)$/i.test(h.trim()));
  return exact || headers.find((h) => /uid|patient[\s_-]?id|mrn|record[\s_-]?id/i.test(h)) || null;
}

export const templateCSV = () =>
  [
    "patient_uid,name,age,gender,diagnosis,medication,blood_group,admission_date",
    "P001,Rajan Sharma,45,Male,Hypertension,Amlodipine 5mg,O+,2026-01-12",
    "P002,Priya Mehta,32,Female,Type 2 Diabetes,Metformin 500mg,A+,2026-02-03",
    "P003,Arjun Patel,58,Male,Coronary Artery Disease,Aspirin 75mg,B+,2026-02-19",
  ].join("\n");
