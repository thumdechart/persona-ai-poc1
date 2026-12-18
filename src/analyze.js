// คำนวณน้ำหนัก ระยะห่าง clustering และสรุปโปรไฟล์ของแต่ละกลุ่ม
import { CLUSTER_TYPES, readValue } from './parse.js';

export const DEFAULT_TYPE_WEIGHTS = { scale: 0.45, single: 0.25, multiple: 0.15, ranking: 0.15 };

export function activeQuestions(questions) {
  return questions.filter((q) => q.use && CLUSTER_TYPES.includes(q.type) && !(q.type === 'ranking' && !q.items) && Number(q.weight) > 0);
}

// สัดส่วนจริงของแต่ละข้อ = น้ำหนักประเภท × (น้ำหนักข้อ / ผลรวมน้ำหนักข้อในประเภทเดียวกัน)
// ถ้าประเภทไหนไม่เหลือข้อ จะเกลี่ยน้ำหนักของประเภทนั้นให้ประเภทอื่นตามสัดส่วน
export function effectiveWeights(questions, typeWeights) {
  const act = activeQuestions(questions);
  const sumByType = {};
  act.forEach((q) => { sumByType[q.type] = (sumByType[q.type] || 0) + Number(q.weight); });
  const liveTypes = CLUSTER_TYPES.filter((t) => sumByType[t] > 0);
  const totalW = liveTypes.reduce((a, t) => a + Number(typeWeights[t] || 0), 0) || 1;
  const typeNorm = {};
  liveTypes.forEach((t) => { typeNorm[t] = Number(typeWeights[t] || 0) / totalW; });
  const eff = {};
  questions.forEach((q) => { eff[q.id] = 0; });
  act.forEach((q) => { eff[q.id] = typeNorm[q.type] * (Number(q.weight) / sumByType[q.type]); });
  return { eff, typeNorm, count: act.length };
}

function qDistance(q, a, b) {
  if (a === null || b === null) return null;
  switch (q.type) {
    case 'scale': return Math.abs(a.norm - b.norm);
    case 'single': return a === b ? 0 : 1;
    case 'multiple': {
      if (!a.size && !b.size) return 0;
      let inter = 0; a.forEach((x) => { if (b.has(x)) inter++; });
      const union = new Set([...a, ...b]).size;
      return 1 - inter / union;
    }
    case 'ranking': {
      let s = 0; for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - b[k]);
      return s / a.length;
    }
    default: return null;
  }
}

export function buildMatrix(data, questions, typeWeights) {
  const act = activeQuestions(questions);
  const { eff } = effectiveWeights(questions, typeWeights);
  const vals = data.map((row) => act.map((q) => readValue(q, row)));
  // ตัดผู้ตอบที่ไม่มีคำตอบในข้อที่ใช้จัดกลุ่มเลย
  const keep = vals.map((v, i) => (v.some((x) => x !== null) ? i : -1)).filter((i) => i >= 0);
  const n = keep.length;
  const D = Array.from({ length: n }, () => new Float64Array(n));
  for (let x = 0; x < n; x++) {
    for (let y = x + 1; y < n; y++) {
      const va = vals[keep[x]], vb = vals[keep[y]];
      let num = 0, den = 0;
      act.forEach((q, k) => {
        const d = qDistance(q, va[k], vb[k]);
        if (d === null) return;
        num += eff[q.id] * d; den += eff[q.id];
      });
      const d = den > 0 ? num / den : 0.5;
      D[x][y] = D[y][x] = d;
    }
  }
  return { D, keep, vals, act };
}

// Hierarchical clustering แบบ average linkage (UPGMA) คืนลำดับการรวมกลุ่ม
export function upgma(D) {
  const n = D.length;
  const dist = D.map((r) => Float64Array.from(r));
  let clusters = Array.from({ length: n }, (_, i) => ({ id: i, members: [i] }));
  const alive = new Array(n).fill(true);
  const merges = [];
  for (let step = 0; step < n - 1; step++) {
    let best = Infinity, bi = -1, bj = -1;
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!alive[j]) continue;
        if (dist[i][j] < best) { best = dist[i][j]; bi = i; bj = j; }
      }
    }
    const si = clusters[bi].members.length, sj = clusters[bj].members.length;
    for (let k = 0; k < n; k++) {
      if (!alive[k] || k === bi || k === bj) continue;
      const v = (dist[bi][k] * si + dist[bj][k] * sj) / (si + sj);
      dist[bi][k] = dist[k][bi] = v;
    }
    clusters[bi] = { id: bi, members: [...clusters[bi].members, ...clusters[bj].members] };
    alive[bj] = false;
    merges.push({ a: bi, b: bj, d: best });
  }
  return merges;
}

export function cutTree(n, merges, k) {
  const groups = Array.from({ length: n }, (_, i) => [i]);
  const alive = new Array(n).fill(true);
  for (let s = 0; s < n - k; s++) {
    const { a, b } = merges[s];
    groups[a] = groups[a].concat(groups[b]); alive[b] = false;
  }
  const labels = new Array(n);
  const out = groups.filter((_, i) => alive[i]).sort((x, y) => y.length - x.length);
  out.forEach((g, c) => g.forEach((i) => { labels[i] = c; }));
  return labels;
}

export function silhouette(D, labels) {
  const n = D.length; const k = Math.max(...labels) + 1;
  if (k < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const sums = new Array(k).fill(0), counts = new Array(k).fill(0);
    for (let j = 0; j < n; j++) { if (i === j) continue; sums[labels[j]] += D[i][j]; counts[labels[j]]++; }
    const own = labels[i];
    if (counts[own] === 0) continue; // กลุ่มที่มีคนเดียวได้ค่า 0
    const a = sums[own] / counts[own];
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== own && counts[c]) b = Math.min(b, sums[c] / counts[c]);
    total += (b - a) / Math.max(a, b || 1e-9);
  }
  return total / n;
}

export function runClustering(data, questions, typeWeights, kWanted) {
  const { D, keep, vals, act } = buildMatrix(data, questions, typeWeights);
  const n = keep.length;
  if (n < 3) throw new Error('ต้องมีผู้ตอบที่ใช้ได้อย่างน้อย 3 คน');
  if (!act.length) throw new Error('ยังไม่ได้เลือกข้อที่ใช้จัดกลุ่ม');
  const merges = upgma(D);
  let k, sil, tried = [];
  if (kWanted) {
    k = Math.max(2, Math.min(Number(kWanted), n - 1));
    const labels = cutTree(n, merges, k);
    sil = silhouette(D, labels);
    return { labels, k, sil, keep, auto: false, tried, act };
  }
  let best = null;
  for (let c = 2; c <= Math.min(5, n - 1); c++) {
    const labels = cutTree(n, merges, c);
    const sizes = new Array(c).fill(0); labels.forEach((l) => sizes[l]++);
    const s = silhouette(D, labels);
    const singleton = sizes.some((x) => x < 2);
    tried.push({ k: c, sil: s, singleton });
    const score = s - (singleton ? 1 : 0);
    if (!best || score > best.score) best = { k: c, sil: s, labels, score };
  }
  return { labels: best.labels, k: best.k, sil: best.sil, keep, auto: true, tried, act };
}

const topCounts = (arr, limit = 5) => {
  const m = new Map(); arr.forEach((v) => m.set(v, (m.get(v) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([v, c]) => ({ v, c }));
};

// สรุปค่าของแต่ละกลุ่ม ใช้ทั้งบนหน้าเว็บ ไฟล์ Excel/Word และส่งให้ AI
export function summarize(data, questions, typeWeights, result) {
  const { eff } = effectiveWeights(questions, typeWeights);
  const { labels, keep, k } = result;
  const total = keep.length;
  const members = Array.from({ length: k }, () => []);
  labels.forEach((l, idx) => members[l].push(keep[idx]));
  const scaleQs = questions.filter((q) => q.type === 'scale');
  const overall = {};
  scaleQs.forEach((q) => {
    const xs = keep.map((i) => readValue(q, data[i])).filter(Boolean).map((x) => x.v);
    overall[q.id] = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  });
  return members.map((rows, c) => {
    const size = rows.length;
    const s = { index: c, size, pct: Math.round((size / total) * 100), rows, scale: [], single: [], multiple: [], ranking: [], profile: [], text: [] };
    questions.forEach((q) => {
      if (q.type === 'ignore') return;
      const vs = rows.map((i) => readValue(q, data[i])).filter((v) => v !== null);
      const base = { id: q.id, code: q.code, label: q.label, eff: eff[q.id] || 0, answered: vs.length };
      if (q.type === 'scale') {
        const xs = vs.map((x) => x.v);
        const mean = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
        s.scale.push({ ...base, mean, min: q.min, max: q.max, overall: overall[q.id] });
      } else if (q.type === 'single' || q.type === 'profile') {
        const flat = q.type === 'profile' && q.sep ? vs.flatMap((v) => v.split(q.sep).map((x) => x.trim()).filter(Boolean)) : vs;
        s[q.type].push({ ...base, top: topCounts(flat, 3) });
      } else if (q.type === 'multiple') {
        s.multiple.push({ ...base, top: topCounts(vs.flatMap((set) => [...set]), 5) });
      } else if (q.type === 'ranking' && q.items) {
        const avg = q.items.map((it, j) => ({ item: it, mean: vs.length ? vs.reduce((a, v) => a + v[j], 0) / vs.length : 1 }));
        avg.sort((a, b) => a.mean - b.mean);
        s.ranking.push({ ...base, order: avg.map((x) => ({ item: x.item, rank: Math.round((x.mean * (q.items.length - 1) + 1) * 10) / 10 })) });
      } else if (q.type === 'text') {
        s.text.push({ ...base, answers: vs });
      }
    });
    return s;
  });
}

// ข้อ scale ที่ใช้แสดงเป็นแถบคะแนนในการ์ด persona: 4 ข้อที่สัดส่วนจริงสูงสุด
export function scoreBars(summary, limit = 4) {
  return [...summary.scale].filter((x) => x.mean !== null).sort((a, b) => b.eff - a.eff || a.code.localeCompare(b.code)).slice(0, limit)
    .map((x) => ({ label: x.label, code: x.code, mean: x.mean, max: x.max, min: x.min, pct: Math.round(((x.mean - x.min) / ((x.max - x.min) || 1)) * 100) }));
}
