// ดาวน์โหลดผลเป็น Excel และ Word
import * as XLSX from 'xlsx';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, PageBreak } from 'docx';
import { TYPES } from './parse.js';

const typeLabel = (t) => TYPES.find((x) => x.id === t)?.label || t;
const safeSheet = (s) => s.replace(/[\[\]\*\?\/\\:]/g, ' ').slice(0, 31);

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function exportExcel(state) {
  const { parsed, questions, summaries, personas, eff, result, typeWeights } = state;
  const wb = XLSX.utils.book_new();
  const groupOf = {};
  summaries.forEach((s, c) => s.rows.forEach((i) => { groupOf[i] = c; }));
  const pname = (c) => `P${c + 1} ${personas[c].name}`;
  const header = ['persona', ...parsed.headers];
  const allRows = parsed.data.map((r, i) => [groupOf[i] === undefined ? '(ไม่ได้จัดกลุ่ม)' : pname(groupOf[i]), ...r]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...allRows]), 'ทั้งหมด');
  summaries.forEach((s, c) => {
    const rows = s.rows.map((i) => [pname(c), ...parsed.data[i]]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...rows]), safeSheet(pname(c)));
  });
  const prof = [['ข้อ', 'คำถาม', 'ประเภท', ...summaries.map((_, c) => pname(c))]];
  questions.filter((q) => q.type !== 'ignore' && q.type !== 'text').forEach((q) => {
    const cells = summaries.map((s) => {
      if (q.type === 'scale') { const x = s.scale.find((y) => y.id === q.id); return x?.mean == null ? '' : Math.round(x.mean * 100) / 100; }
      const list = (s[q.type] || []).find((y) => y.id === q.id);
      if (!list) return '';
      if (q.type === 'ranking') return list.order.map((o, i) => `${i + 1}. ${o.item}`).join('\n');
      return list.top.map((t) => `${t.v} (${t.c}/${s.size})`).join('\n');
    });
    prof.push([q.code, q.label, typeLabel(q.type), ...cells]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(prof), 'โปรไฟล์กลุ่ม');
  const w = [['ข้อ', 'คำถาม', 'ประเภท', 'ใช้จัดกลุ่ม', 'น้ำหนักที่ตั้ง', 'สัดส่วนจริง']];
  questions.forEach((q) => w.push([q.code, q.label, typeLabel(q.type), q.use ? 'ใช้' : 'ไม่ใช้', Number(q.weight), Math.round((eff[q.id] || 0) * 1000) / 1000]));
  w.push([]); w.push(['น้ำหนักตามประเภท', JSON.stringify(typeWeights)]);
  w.push(['จำนวนกลุ่ม', result.k, result.auto ? 'ระบบเลือกเอง' : 'ผู้ใช้กำหนด', 'silhouette', Math.round(result.sil * 100) / 100]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(w), 'น้ำหนักที่ใช้');
  const om = [['ข้อ', 'คำถาม', 'คำตอบที่พิมพ์มา', 'จำนวน', 'นับรวมกับ', 'ที่มา']];
  questions.filter((q) => q.otherCandidates?.length).forEach((q) => q.otherCandidates.forEach((c) => {
    const m = q.otherMap[c.text];
    om.push([q.code, q.label, c.text, c.count, m === '__other__' ? 'อื่นๆ' : m === '__keep__' ? '(ตัวเลือกแยก)' : m, q.otherSource?.[c.text] === 'ai' ? 'AI เสนอ' : q.otherSource?.[c.text] === 'user' ? 'ผู้ใช้เลือก' : 'ค่าเริ่มต้น']);
  }));
  if (om.length > 1) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(om), 'คำตอบอื่นๆ');
  const p = [['persona', 'ขนาดกลุ่ม', 'tagline', 'About', 'Core Needs', 'Motivation', 'Pain Points', 'Quote']];
  personas.forEach((x, c) => p.push([pname(c), `${summaries[c].size} คน (${summaries[c].pct}%)`, x.tagline, x.about.join('\n'), x.coreNeeds.join('\n'), x.motivation.join('\n'), x.painPoints.join('\n'), x.quote]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(p), 'persona');
  XLSX.writeFile(wb, 'persona-ai-result.xlsx');
}

const font = 'Sarabun';
const para = (text, opts = {}) => new Paragraph({ spacing: { after: 80 }, ...opts, children: [new TextRun({ text, font, size: opts.size || 24, bold: opts.bold, italics: opts.italics, color: opts.color })] });
const heading = (text, level) => new Paragraph({ heading: level, spacing: { before: 240, after: 120 }, children: [new TextRun({ text, font, bold: true, size: level === HeadingLevel.HEADING_1 ? 40 : 28 })] });
const bullets = (items) => items.map((t) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: t, font, size: 24 })] }));

export async function exportWord(state, only) {
  const { personas, summaries, result } = state;
  const idx = only === undefined ? personas.map((_, i) => i) : [only];
  const children = [];
  idx.forEach((c, n) => {
    const p = personas[c], s = summaries[c];
    if (n > 0) children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(para(`Persona ${c + 1} จาก ${personas.length}`, { color: '72797C', size: 20 }));
    children.push(heading(p.name, HeadingLevel.HEADING_1));
    children.push(para(p.tagline, { italics: true }));
    children.push(para(`${s.size} คน · ${s.pct}% ของผู้ตอบ`, { bold: true }));
    if (p.about.length) { children.push(heading('About', HeadingLevel.HEADING_2)); children.push(...bullets(p.about)); }
    if (p.bars.length) { children.push(heading('คะแนนเฉลี่ยของกลุ่ม', HeadingLevel.HEADING_2)); children.push(...bullets(p.bars.map((b) => `${b.label}: ${Math.round(b.mean * 10) / 10} / ${b.max}`))); }
    if (p.coreNeeds.length) { children.push(heading('Core Needs', HeadingLevel.HEADING_2)); children.push(...bullets(p.coreNeeds)); }
    if (p.motivation.length) { children.push(heading('Motivation', HeadingLevel.HEADING_2)); children.push(...bullets(p.motivation)); }
    if (p.painPoints.length) { children.push(heading('Pain Points', HeadingLevel.HEADING_2)); children.push(...bullets(p.painPoints)); }
    if (p.quote) { children.push(heading('Quote', HeadingLevel.HEADING_2)); children.push(para(`“${p.quote}”`, { italics: true })); }
  });
  children.push(para(`สร้างจาก Persona AI · ${result.k} กลุ่ม · ${new Date().toLocaleString('th-TH')}${personas.some((p) => p.source === 'ai') ? ' · ข้อความเขียนโดย AI ควรตรวจทานก่อนใช้' : ''}`, { color: '98A1A6', size: 18 }));
  const doc = new Document({ styles: { default: { document: { run: { font } } } }, sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  download(blob, only === undefined ? 'persona-ai-personas.docx' : `persona-${only + 1}.docx`);
}
