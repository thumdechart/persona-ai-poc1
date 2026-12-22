// แปลงตาราง (array of arrays) จาก Google Form / MS Form ให้เป็นรายการคำถามพร้อมประเภทที่เดาไว้
// ประเภท: scale | single | multiple | ranking | profile | text | ignore

export const TYPES = [
  { id: 'scale', label: 'Scale', cluster: true },
  { id: 'single', label: 'Single choice', cluster: true },
  { id: 'multiple', label: 'Multiple choice', cluster: true },
  { id: 'ranking', label: 'Ranking', cluster: true },
  { id: 'profile', label: 'Profile (About)', cluster: false },
  { id: 'text', label: 'Text (quote)', cluster: false },
  { id: 'ignore', label: 'ไม่ใช้', cluster: false },
];
export const CLUSTER_TYPES = ['scale', 'single', 'multiple', 'ranking'];

const META_RE = /^(timestamp|ประทับเวลา|การประทับเวลา|e-?mail|email address|อีเมล|ที่อยู่อีเมล|id|รหัส|start time|completion time|last modified time|เวลาเริ่ม|เวลาที่เสร็จสมบูรณ์|เวลาที่แก้ไขล่าสุด|name|ชื่อ|score|คะแนนรวม|total points)\s*$/i;
const TEXT_RE = /(เล่า|อธิบาย|ความคิดเห็น|ข้อเสนอแนะ|อื่นๆ ที่อยาก|ทำไม|เพราะอะไร|why|describe|comment|feedback|suggestion|ตอบสั้น|ตอบยาว)/i;
const PROFILE_RE = /(product|ทีม|สังกัด|สถานะ|ประสบการณ์|อายุ|เพศ|ตำแหน่ง|บทบาท|library|แผนก|ฝ่าย|role|team|department|experience|age|gender|position|ภูมิหลัง)/i;

const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';
const str = (v) => (isBlank(v) ? '' : String(v).trim());
const toNum = (v) => {
  if (typeof v === 'number') return v;
  const s = str(v);
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
};
const rankNum = (v) => {
  if (typeof v === 'number') return v;
  const m = str(v).match(/(\d+)/);
  return m ? Number(m[1]) : null;
};

// ตัดรหัสข้อหน้าคำถาม เช่น "C1. คุณเข้าใจ..." → code C1
function splitCode(header) {
  const m = header.match(/^\s*([A-Za-z]{1,3}\d{1,3}[a-z]?)[\.\)\s:]+(.*)$/);
  if (m) return { code: m[1].toUpperCase(), text: m[2].trim() || header };
  return { code: '', text: header };
}

function detectSeparator(values) {
  const semi = values.filter((v) => v.includes(';')).length;
  const comma = values.filter((v) => v.includes(', ')).length;
  if (semi > 0 && semi >= comma) return ';';
  if (comma > 0) return ', ';
  return null;
}

export function splitMulti(value, sep, knownOptions) {
  const s = str(value);
  if (!s) return [];
  if (knownOptions && knownOptions.length) {
    // จับตัวเลือกที่รู้จักก่อน เพื่อรองรับตัวเลือกที่มีเครื่องหมายจุลภาคอยู่ข้างใน
    const found = [];
    let rest = s;
    for (const opt of [...knownOptions].sort((a, b) => b.length - a.length)) {
      if (rest.includes(opt)) { found.push(opt); rest = rest.split(opt).join(''); }
    }
    const leftovers = rest.split(sep || /[;,]/).map((x) => x.trim()).filter(Boolean);
    return [...found, ...leftovers];
  }
  return s.split(sep || ';').map((x) => x.trim()).filter(Boolean);
}

export function parseTable(table) {
  const rows = table.filter((r) => r && r.some((c) => !isBlank(c)));
  if (rows.length < 2) throw new Error('ไฟล์ต้องมีแถวหัวคอลัมน์และคำตอบอย่างน้อย 1 แถว');
  const headers = rows[0].map((h, i) => str(h) || `คอลัมน์ ${i + 1}`);
  // MS Forms ใส่ ; ปิดท้ายคำตอบ (เช่น "Web;") ตัดออกเพื่อให้ตรงกับตัวเลือก
  const tidy = (v) => (typeof v === 'string' && /;\s*$/.test(v) && v.split(';').filter((x) => x.trim()).length === 1 ? v.replace(/;\s*$/, '') : v);
  const data = rows.slice(1).map((r) => headers.map((_, i) => (r[i] === undefined ? '' : tidy(r[i]))));
  const n = data.length;
  const used = new Set();
  const questions = [];
  const excluded = [];

  // 1) Google Form ranking grid: "คำถาม [รายการ]"
  const groups = {};
  headers.forEach((h, i) => {
    const m = h.match(/^(.*?)\s*\[(.+)\]\s*$/);
    if (m) (groups[m[1].trim()] ||= []).push({ i, item: m[2].trim() });
  });
  for (const [prefix, cols] of Object.entries(groups)) {
    if (cols.length < 2) continue;
    let ok = 0, total = 0;
    for (const r of data) {
      const ranks = cols.map((c) => rankNum(r[c.i])).filter((x) => x !== null);
      if (!ranks.length) continue;
      total++;
      if (new Set(ranks).size === ranks.length && Math.max(...ranks) <= cols.length) ok++;
    }
    if (total && ok / total >= 0.8) {
      cols.forEach((c) => used.add(c.i));
      const { code, text } = splitCode(prefix);
      questions.push({
        id: `q${cols[0].i}`, col: cols[0].i, cols: cols.map((c) => c.i), code, header: prefix, label: text,
        type: 'ranking', detected: 'ranking', items: cols.map((c) => c.item), source: 'grid',
        emptyRate: data.filter((r) => cols.every((c) => isBlank(r[c.i]))).length / n,
        note: `ranking ${cols.length} รายการ`,
      });
    }
  }

  // 2) คอลัมน์เดี่ยว
  headers.forEach((h, i) => {
    if (used.has(i)) return;
    const values = data.map((r) => str(r[i])).filter(Boolean);
    const emptyRate = 1 - values.length / n;
    const { code, text } = splitCode(h);
    const base = { id: `q${i}`, col: i, cols: [i], code, header: h, label: text, emptyRate };
    if (META_RE.test(h.trim())) { excluded.push(h); return; }
    if (!values.length) { questions.push({ ...base, type: 'ignore', detected: 'ignore', note: 'ไม่มีคำตอบ' }); return; }

    const nums = values.map(toNum);
    const allNum = nums.every((x) => x !== null);
    const uniq = [...new Set(values)];
    if (allNum && nums.every((x) => Number.isInteger(x)) && Math.min(...nums) >= 0 && Math.max(...nums) <= 10 && uniq.length <= 11) {
      let min = Math.min(...nums), max = Math.max(...nums);
      if (min >= 1 && max <= 5) { min = 1; max = 5; } else if (min >= 0 && max <= 10 && max > 5) { min = Math.min(min, 1); max = 10; }
      if (max === min) max = min + 1;
      questions.push({ ...base, type: 'scale', detected: 'scale', min, max, note: `ช่วง ${min}–${max}` });
      return;
    }

    const sep = detectSeparator(values);
    if (sep) {
      const tokenRows = values.map((v) => v.split(sep).map((x) => x.trim()).filter(Boolean));
      const tokens = tokenRows.flat();
      const opts = [...new Set(tokens)];
      const multiRows = tokenRows.filter((t) => t.length > 1).length;
      // MS Forms ranking: ทุกแถวมีตัวเลือกครบชุดเดียวกัน
      const full = tokenRows.filter((t) => t.length === opts.length && new Set(t).size === opts.length).length;
      if (sep === ';' && opts.length >= 3 && full / tokenRows.length >= 0.8) {
        questions.push({ ...base, type: 'ranking', detected: 'ranking', items: opts, source: 'ordered', sep, note: `ranking ${opts.length} รายการ` });
        return;
      }
      // ดูจากจำนวนครั้งที่ถูกเลือก ไม่ใช่จำนวนตัวเลือก เพราะคำตอบ "อื่นๆ" ที่ไม่ซ้ำกันทำให้ตัวเลือกดูเยอะ
      const cnt = new Map(); tokens.forEach((t) => cnt.set(t, (cnt.get(t) || 0) + 1));
      const recurringShare = tokens.filter((t) => cnt.get(t) >= 2).length / tokens.length;
      if (multiRows > 0 && recurringShare >= 0.7) {
        const type = PROFILE_RE.test(h) ? 'profile' : 'multiple';
        questions.push({ ...base, type, detected: type, options: opts, sep, note: `${opts.length} ตัวเลือก (เลือกได้หลายข้อ)` });
        return;
      }
    }

    const avgLen = values.reduce((a, v) => a + v.length, 0) / values.length;
    if (TEXT_RE.test(h) && (avgLen >= 25 || uniq.length > values.length * 0.5)) { questions.push({ ...base, type: 'text', detected: 'text', note: 'ข้อความ' }); return; }
    if (uniq.length <= Math.max(10, Math.ceil(values.length * 0.5)) && (avgLen < 60 || uniq.length <= 5)) {
      const type = PROFILE_RE.test(h) ? 'profile' : 'single';
      questions.push({ ...base, type, detected: type, options: uniq, note: `${uniq.length} ตัวเลือก` });
      return;
    }
    questions.push({ ...base, type: 'text', detected: 'text', note: 'ข้อความ' });
  });

  questions.sort((a, b) => a.col - b.col);
  questions.forEach((q, k) => {
    if (!q.code) q.code = `Q${k + 1}`;
    q.use = CLUSTER_TYPES.includes(q.type);
    q.weight = 1;
    detectOthers(q, data);
  });
  return { headers, data, questions, excluded, n };
}

// เมื่อผู้ใช้เปลี่ยนประเภทเอง เตรียมข้อมูลที่ประเภทใหม่ต้องใช้ และคืนคำเตือนถ้าข้อมูลไม่เข้ากับประเภท
export function prepareQuestion(q, data) {
  const values = data.map((r) => str(r[q.col])).filter(Boolean);
  q.warn = '';
  if (q.type === 'scale') {
    const nums = values.map(toNum).filter((x) => x !== null);
    if (!nums.length) { q.warn = 'ค่าไม่ใช่ตัวเลข'; return q; }
    if (nums.length < values.length) q.warn = `ค่าไม่ใช่ตัวเลข ${values.length - nums.length} แถว`;
    if (q.min === undefined) { q.min = Math.min(...nums); q.max = Math.max(...nums); if (q.max === q.min) q.max = q.min + 1; }
  }
  if (q.type === 'multiple' && !q.options) {
    q.sep = detectSeparator(values) || ';';
    q.options = [...new Set(values.flatMap((v) => v.split(q.sep).map((x) => x.trim()).filter(Boolean)))];
  }
  if ((q.type === 'single' || q.type === 'profile') && !q.options) q.options = [...new Set(values)];
  if (q.type === 'ranking' && !q.items) q.warn = 'คอลัมน์นี้ไม่ใช่รูปแบบ ranking';
  detectOthers(q, data);
  return q;
}

// ---------- คำตอบ "อื่นๆ โปรดระบุ" ----------
// Google Form / MS Form ไม่บันทึกคำว่า "อื่นๆ" แต่ใส่ข้อความที่ผู้ตอบพิมพ์แทน
// ตัวเลือกหลัก = คำตอบที่มีคนเลือกตั้งแต่ 2 คนขึ้นไป · คำตอบอื่นๆ = มีคนตอบแบบนั้นคนเดียว
export const OTHER = 'อื่นๆ';
const OTHER_TYPES = ['single', 'multiple', 'profile'];

function tokensOf(q, raw, main) {
  const s = str(raw);
  if (!s) return [];
  if (q.type !== 'multiple') return [s];
  const sep = q.sep || detectSeparator([s]) || ';';
  if (!main || !main.length) return s.split(sep).map((x) => x.trim()).filter(Boolean);
  const found = []; let rest = s;
  for (const opt of [...main].sort((a, b) => b.length - a.length)) {
    if (rest.includes(opt)) { found.push(opt); rest = rest.split(opt).join(' '); }
  }
  const left = rest.split(sep).map((x) => x.trim()).filter(Boolean).join(', ').trim();
  return left ? [...found, left] : found;
}

export function detectOthers(q, data) {
  q.otherCandidates = []; q.mainOptions = null;
  if (!OTHER_TYPES.includes(q.type) || (q.type === 'profile' && q.sep)) { q.otherMap = {}; return q; }
  const count = (toks) => { const m = new Map(); toks.forEach((t) => m.set(t, (m.get(t) || 0) + 1)); return m; };
  const first = count(data.flatMap((r) => tokensOf(q, r[q.col], null)));
  const main = [...first.entries()].filter(([, c]) => c >= 2).map(([t]) => t);
  if (main.length < 2) { q.otherMap = {}; return q; }
  const again = count(data.flatMap((r) => tokensOf(q, r[q.col], main)));
  q.mainOptions = main;
  q.otherCandidates = [...again.entries()].filter(([t]) => !main.includes(t)).map(([text, c]) => ({ text, count: c }));
  const prev = q.otherMap || {};
  q.otherMap = {}; q.otherSource = q.otherSource || {};
  q.otherCandidates.forEach(({ text }) => { q.otherMap[text] = prev[text] || '__other__'; });
  return q;
}

function mapToken(q, t) {
  const m = q.otherMap && q.otherMap[t];
  if (!m) return t;
  if (m === '__keep__') return t;
  if (m === '__other__') return OTHER;
  return m;
}

// อ่านค่าของผู้ตอบ 1 คนสำหรับคำถาม 1 ข้อ ตามประเภทที่ตั้งไว้ตอนนี้
export function readValue(q, row) {
  const raw = row[q.col];
  switch (q.type) {
    case 'scale': {
      const v = toNum(raw);
      if (v === null) return null;
      const min = q.min ?? 1, max = q.max ?? 5;
      return { v, norm: Math.min(1, Math.max(0, (v - min) / (max - min || 1))) };
    }
    case 'single':
    case 'profile':
      return isBlank(raw) ? null : mapToken(q, str(raw));
    case 'multiple': {
      if (isBlank(raw)) return null;
      if (q.mainOptions) return new Set(tokensOf(q, raw, q.mainOptions).map((t) => mapToken(q, t)));
      return new Set(splitMulti(raw, q.sep || detectSeparator([str(raw)]) || ';', q.options));
    }
    case 'ranking': {
      if (!q.items) return null;
      const m = q.items.length;
      const pos = {};
      if (q.source === 'grid') {
        q.cols.forEach((c, k) => { const r = rankNum(row[c]); if (r !== null) pos[q.items[k]] = r; });
      } else {
        splitMulti(raw, q.sep || ';').forEach((it, k) => { pos[it] = k + 1; });
      }
      if (!Object.keys(pos).length) return null;
      // รายการที่ไม่ได้จัดอันดับ ให้อยู่ท้ายสุด
      return q.items.map((it) => ((pos[it] ?? m) - 1) / Math.max(1, m - 1));
    }
    case 'text':
      return isBlank(raw) ? null : str(raw);
    default:
      return null;
  }
}
