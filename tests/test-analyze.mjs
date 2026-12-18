// ทดสอบการอ่านไฟล์ dummy → เดาประเภท → จัดกลุ่ม → สรุป (ไม่เรียก AI)
import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
import { parseTable } from '../src/parse.js';
import { DEFAULT_TYPE_WEIGHTS, effectiveWeights, runClustering, summarize } from '../src/analyze.js';
import { templatePersona } from '../src/persona.js';

const wb = XLSX.read(readFileSync(new URL('../sample/ds_survey_dummy_responses.xlsx', import.meta.url)), { type: 'buffer' });
const table = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
const parsed = parseTable(table);
console.log('rows', parsed.n, 'excluded', parsed.excluded);
console.table(parsed.questions.map((q) => ({ code: q.code, type: q.type, note: q.note, empty: Math.round(q.emptyRate * 100) })));
const { eff } = effectiveWeights(parsed.questions, DEFAULT_TYPE_WEIGHTS);
console.log('eff sum', Object.values(eff).reduce((a, b) => a + b, 0).toFixed(3));
const res = runClustering(parsed.data, parsed.questions, DEFAULT_TYPE_WEIGHTS, null);
console.log('auto k', res.k, 'sil', res.sil.toFixed(3), res.tried.map((t) => `${t.k}:${t.sil.toFixed(2)}${t.singleton ? '*' : ''}`).join(' '));
const sums = summarize(parsed.data, parsed.questions, DEFAULT_TYPE_WEIGHTS, res);
// เทียบกับ archetype ที่ใช้สร้าง dummy: แถว 0-5, 6-10, 11-15, 16-19
const truth = parsed.data.map((_, i) => (i < 6 ? 'P' : i < 11 ? 'B' : i < 16 ? 'C' : 'L'));
sums.forEach((s) => console.log(`group ${s.index + 1} size ${s.size}:`, s.rows.map((i) => truth[i]).join('')));
const p = templatePersona(sums[0]);
console.log(JSON.stringify({ name: p.name, tagline: p.tagline, bars: p.bars.map((b) => `${b.code} ${b.mean.toFixed(1)}`), pain: p.painPoints, quote: p.quote }, null, 1));
const k4 = runClustering(parsed.data, parsed.questions, DEFAULT_TYPE_WEIGHTS, 4);
const s4 = summarize(parsed.data, parsed.questions, DEFAULT_TYPE_WEIGHTS, k4);
s4.forEach((s) => console.log(`k=4 group ${s.index + 1}:`, s.rows.map((i) => truth[i]).join('')));
