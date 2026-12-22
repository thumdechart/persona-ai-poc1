import './style.css';
import * as XLSX from 'xlsx';
import { parseTable, prepareQuestion, TYPES, CLUSTER_TYPES, OTHER } from './parse.js';
import { DEFAULT_TYPE_WEIGHTS, effectiveWeights, runClustering, summarize } from './analyze.js';
import { generatePersonas } from './persona.js';
import { exportExcel, exportWord } from './export.js';

const COLORS = ['#009cde', '#ffc20a', '#98a1a6', '#e42313', '#1e9e4a'];
const app = document.getElementById('app');
const state = {
  view: 'upload', file: null, parsed: null, questions: [], typeWeights: { ...DEFAULT_TYPE_WEIGHTS }, k: '',
  error: '', loading: '', result: null, summaries: null, personas: null, eff: {}, active: 0,
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const f3 = (x) => (Math.round(x * 1000) / 1000).toFixed(3);
const sumTW = () => CLUSTER_TYPES.reduce((a, t) => a + Number(state.typeWeights[t] || 0), 0);

function steps(active) {
  const names = ['Upload', 'Weights', 'Results'];
  return `<nav class="steps" aria-label="Steps">${names.map((n, i) => {
    const cls = i + 1 < active ? 'done' : i + 1 === active ? 'active' : '';
    const line = i < 2 ? `<span class="line ${i + 1 < active ? 'done' : ''}"></span>` : '';
    return `<span class="step ${cls}"><span class="dot">${i + 1 < active ? '✓' : i + 1}</span>${n}</span>${line}`;
  }).join('')}</nav>`;
}
const head = (title, desc) => `<div class="page-head"><h1>${esc(title)}</h1><p class="muted" style="margin:0">${esc(desc)}</p></div>`;
const alertBox = (type, title, body) => `<div class="alert ${type}" role="${type === 'error' ? 'alert' : 'status'}"><b>${esc(title)}</b><span>${esc(body)}</span></div>`;

// ---------- หน้า 1 Upload ----------
function viewUpload() {
  const total = sumTW();
  const ok = Math.abs(total - 1) < 0.001;
  return `${steps(1)}${head('Persona AI: อัปโหลดผลแบบสอบถาม', 'อัปโหลดไฟล์คำตอบจาก Google Form หรือ MS Form แล้วให้ระบบจัดกลุ่มผู้ตอบเป็น persona')}
  <div class="row">
    <div class="card grow">
      <div class="section"><h2>1. ไฟล์ผลแบบสอบถาม</h2><span class="muted small">รองรับ .xlsx และ .csv ที่ export จาก Google Form หรือ MS Form</span>
        <div class="drop" id="drop" tabindex="0" role="button" aria-label="Choose file">
          <span class="icon">⬆</span><span>Drag & drop a file here, or <u>browse</u></span><span class="muted xs">.xlsx or .csv · max 10 MB</span>
          ${state.file ? `<span class="file-chip">📄 ${esc(state.file.name)}</span>` : ''}
        </div><input type="file" id="file" accept=".xlsx,.xls,.csv" hidden />
      </div>
      <div class="section"><h2>2. จำนวน persona (ไม่บังคับ)</h2><span class="muted small">เว้นว่างไว้ ระบบจะเลือกจำนวนกลุ่มที่เหมาะกับข้อมูลเอง (2–5 กลุ่ม)</span>
        <label class="field" style="max-width:320px">จำนวนกลุ่ม<input type="number" id="k" min="2" max="10" placeholder="เช่น 4" value="${esc(state.k)}" /></label>
      </div>
      <div class="section"><h2>3. น้ำหนักตามประเภทคำถาม</h2><span class="muted small">ค่าเริ่มต้นจากงานวิจัยรอบก่อน แก้ได้ รวมกันต้องเท่ากับ 1.00</span>
        <div class="weights">${CLUSTER_TYPES.map((t) => `<label class="field">${TYPES.find((x) => x.id === t).label}<input type="number" step="0.05" min="0" max="1" data-tw="${t}" value="${state.typeWeights[t]}" /></label>`).join('')}</div>
        <span class="${ok ? '' : 'tag err'}" style="font-weight:600">รวม ${f2(total)} ${ok ? '✓' : '· ต้องเท่ากับ 1.00'}</span>
      </div>
      ${state.error ? alertBox('error', 'อ่านไฟล์ไม่สำเร็จ', state.error) : ''}
      <div class="actions"><span class="spacer"></span><button class="btn primary" id="go" ${state.file && ok ? '' : 'disabled'}>Upload</button></div>
    </div>
    <div class="card" style="width:380px;gap:16px">
      <h2>ระบบจะทำอะไรต่อ</h2>
      <p class="muted" style="margin:0">1. อ่านไฟล์และเดาประเภทคำถามแต่ละคอลัมน์ (scale, single, multiple, ranking, profile, text)</p>
      <p class="muted" style="margin:0">2. ให้คุณตรวจประเภทและปรับน้ำหนักรายข้อ</p>
      <p class="muted" style="margin:0">3. จัดกลุ่มผู้ตอบด้วย clustering แล้วสรุปเป็น persona ดาวน์โหลดเป็น Word และ Excel</p>
      ${alertBox('info', 'ข้อมูลของคุณ', 'การคำนวณทั้งหมดทำในเบราว์เซอร์ ส่วนที่ส่งออกไปมีแค่ค่าสรุปของแต่ละกลุ่มและคำตอบปลายเปิด เพื่อให้ AI เขียนข้อความ persona')}
    </div>
  </div>`;
}

async function readFile(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', codepage: 65001 });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
}

async function onUpload() {
  state.error = '';
  try {
    if (state.file.size > 10 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 10 MB');
    const table = await readFile(state.file);
    state.parsed = parseTable(table);
    state.questions = state.parsed.questions;
    state.view = 'weights';
    state.otherStatus = '';
    if (otherQs().length) { state.otherStatus = 'loading'; render(); await suggestOthers(); }
  } catch (e) { state.error = e.message || String(e); }
  render();
}

// ---------- คำตอบ "อื่นๆ" ----------
const otherQs = () => state.questions.filter((q) => q.otherCandidates?.length && q.mainOptions);

async function suggestOthers() {
  const qs = otherQs();
  try {
    const res = await fetch('/api/map-others', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: qs.map((q) => ({ id: q.id, question: q.label, options: q.mainOptions, others: q.otherCandidates.map((c) => c.text) })) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { state.otherStatus = data.error === 'NO_KEY' ? 'nokey' : 'error'; return; }
    const maps = data.mappings || {};
    qs.forEach((q) => {
      const m = maps[q.id] || {};
      q.otherCandidates.forEach(({ text }) => {
        const v = m[text];
        if (v && q.mainOptions.includes(v)) { q.otherMap[text] = v; q.otherSource[text] = 'ai'; }
        else if (v) q.otherSource[text] = 'ai';
      });
    });
    state.otherStatus = 'done';
  } catch { state.otherStatus = 'error'; }
}

function viewOthers() {
  const qs = otherQs();
  if (!qs.length) return '';
  const total = qs.reduce((a, q) => a + q.otherCandidates.length, 0);
  const note = { loading: '<span class="loading"><span class="spinner"></span>AI กำลังเสนอการจับคู่…</span>', nokey: 'ยังไม่ได้ตั้ง API key เลือกการจับคู่เองได้ในตาราง', error: 'AI เสนอการจับคู่ไม่สำเร็จ เลือกการจับคู่เองได้ในตาราง', done: 'AI เสนอการจับคู่ให้แล้ว ตรวจและแก้ได้ก่อนกด Run' }[state.otherStatus] || '';
  const rows = qs.flatMap((q) => q.otherCandidates.map((c, k) => {
    const cur = q.otherMap[c.text];
    const opts = [...q.mainOptions.map((o) => [o, o]), ['__other__', `${OTHER} (รวมเป็นกลุ่มเดียว)`], ['__keep__', 'เก็บเป็นตัวเลือกแยก']]
      .map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const tag = q.otherSource[c.text] === 'ai' ? '<span class="tag info">AI เสนอ</span>' : '';
    return `<tr><td class="code">${esc(q.code)}</td><td class="q">“${esc(c.text)}”</td><td class="num">${c.count}</td>
      <td><select data-other="${q.id}" data-k="${k}" aria-label="จับคู่คำตอบ ${esc(c.text)}" style="width:280px">${opts}</select> ${tag}</td></tr>`;
  })).join('');
  return `<div class="section"><h2>คำตอบอื่นๆ (${total})</h2>
    <span class="muted small">ข้อความที่ผู้ตอบพิมพ์เองในช่อง "อื่นๆ" เลือกว่าจะนับรวมกับตัวเลือกไหน ข้อความเดิมยังเก็บไว้ในไฟล์ Excel · ${note}</span>
    <table class="qt"><thead><tr><th>ข้อ</th><th>คำตอบที่พิมพ์มา</th><th style="text-align:right">จำนวน</th><th>นับรวมกับ</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ---------- หน้า 2 Weight ----------
function viewWeights() {
  const { parsed, questions } = state;
  const { eff, count } = effectiveWeights(questions, state.typeWeights);
  state.eff = eff;
  const byType = (t) => questions.filter((q) => q.type === t && q.use);
  const off = questions.filter((q) => !CLUSTER_TYPES.includes(q.type) || !q.use).length;
  const warns = [];
  if (parsed.n < 30) warns.push(`ผู้ตอบ ${parsed.n} คน น้อยกว่า 30 คน ผลอาจยังไม่นิ่ง`);
  questions.filter((q) => q.emptyRate > 0.2).forEach((q) => warns.push(`${q.code} มีค่าว่าง ${Math.round(q.emptyRate * 100)}%`));
  const opts = (q) => TYPES.map((t) => `<option value="${t.id}" ${q.type === t.id ? 'selected' : ''} ${t.id === 'ranking' && !q.items ? 'disabled' : ''}>${t.label}</option>`).join('');
  const rows = questions.map((q) => {
    const canUse = CLUSTER_TYPES.includes(q.type);
    const on = canUse && q.use;
    const tags = [q.note ? `<span class="tag">${esc(q.note)}</span>` : '', q.emptyRate > 0.2 ? `<span class="tag warn">ค่าว่าง ${Math.round(q.emptyRate * 100)}%</span>` : '', q.warn ? `<span class="tag err">${esc(q.warn)}</span>` : '', q.type !== q.detected ? '<span class="tag info">แก้ประเภทแล้ว</span>' : ''].join('');
    return `<tr class="${on ? '' : 'off'}">
      <td><input type="checkbox" data-use="${q.id}" ${on ? 'checked' : ''} ${canUse ? '' : 'disabled'} aria-label="ใช้ ${esc(q.code)} จัดกลุ่ม" /></td>
      <td class="code">${esc(q.code)}</td>
      <td class="q"><div title="${esc(q.header)}">${esc(q.label)}</div><div class="meta">${tags}</div></td>
      <td><select data-type="${q.id}" aria-label="ประเภทของ ${esc(q.code)}">${opts(q)}</select></td>
      <td><input type="number" step="0.05" min="0" data-w="${q.id}" value="${on ? q.weight : ''}" ${on ? '' : 'disabled'} aria-label="น้ำหนัก ${esc(q.code)}" /></td>
      <td class="num">${on ? f3(eff[q.id]) : '—'}</td></tr>`;
  }).join('');
  return `${steps(2)}${head('ตรวจประเภทคำถามและน้ำหนัก', 'ระบบเดาประเภทของแต่ละคอลัมน์ให้แล้ว ตรวจและแก้ได้ก่อนกด Run สัดส่วนจริงคำนวณใหม่ทุกครั้งที่แก้')}
  <div class="row">
    <div class="grow">${alertBox('success', `อ่านไฟล์สำเร็จ: ${state.file?.name || ''}`, `${parsed.n} แถว · ${parsed.headers.length} คอลัมน์${parsed.excluded.length ? ` · ตัดออกอัตโนมัติ ${parsed.excluded.length} คอลัมน์ (${parsed.excluded.join(', ')})` : ''}`)}</div>
    ${warns.length ? `<div class="grow">${alertBox('warning', `ตรวจก่อน Run ${warns.length} เรื่อง`, warns.join(' · '))}</div>` : ''}
  </div>
  <div class="summary">${CLUSTER_TYPES.map((t) => `<div class="card"><span class="muted small">${TYPES.find((x) => x.id === t).label}</span><span class="val">${f2(Number(state.typeWeights[t]))}</span><span class="muted small">${byType(t).length} ข้อ</span></div>`).join('')}
    <div class="card"><span class="muted small">ไม่ใช้จัดกลุ่ม</span><span class="val">profile · text</span><span class="muted small">${off} ข้อ</span></div></div>
  <table class="qt"><thead><tr><th>ใช้</th><th>ข้อ</th><th>คำถาม</th><th>ประเภท</th><th>น้ำหนักที่ตั้ง</th><th style="text-align:right">สัดส่วนจริง</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="muted small" style="margin:-16px 0 0">ติ๊กออกเพื่อไม่ใช้ข้อนั้นจัดกลุ่ม ระบบจะเกลี่ยสัดส่วนจริงของข้อที่เหลือให้อัตโนมัติ · Profile ใช้ในหัวข้อ About · Text ใช้ดึง quote</p>
  ${viewOthers()}
  ${state.error ? alertBox('error', 'วิเคราะห์ไม่สำเร็จ', state.error) : ''}
  <div class="sticky"><div class="card"><span class="grow" style="font-weight:600">ใช้จัดกลุ่ม ${count} ข้อ · สัดส่วนรวม ${count ? '1.00' : '0.00'} · จำนวนกลุ่ม: ${state.k ? state.k : 'ให้ระบบเลือก'}</span>
    ${state.loading ? `<span class="loading"><span class="spinner"></span>${esc(state.loading)}</span>` : `<button class="btn secondary" id="back1">Back</button><button class="btn primary" id="run" ${count ? '' : 'disabled'}>Run</button>`}
  </div></div>`;
}

async function onRun() {
  state.error = '';
  try {
    state.loading = 'กำลังจัดกลุ่ม…'; render();
    await new Promise((r) => setTimeout(r, 30));
    const result = runClustering(state.parsed.data, state.questions, state.typeWeights, state.k ? Number(state.k) : null);
    const summaries = summarize(state.parsed.data, state.questions, state.typeWeights, result);
    state.loading = 'กำลังเขียนข้อความ persona…'; render();
    const personas = await generatePersonas(summaries, result.keep.length);
    Object.assign(state, { result, summaries, personas, active: 0, view: 'result', loading: '', ranAt: new Date() });
  } catch (e) { state.loading = ''; state.error = e.message || String(e); }
  render(); window.scrollTo(0, 0);
}

// ---------- หน้า 3 Result ----------
function personaCard(c) {
  const p = state.personas[c], s = state.summaries[c];
  const list = (title, items) => `<div class="psec"><h3>${title}</h3>${items.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted small">ไม่มีข้อมูลพอ</p>'}</div>`;
  return `<div class="persona">
    <div class="left"><span class="tag info" style="align-self:flex-start">กลุ่ม ${c + 1} จาก ${state.personas.length}</span>
      <h1>${esc(p.name)}</h1><p class="muted" style="margin:0">${esc(p.tagline)}</p>
      <div><div class="big">${s.size} คน</div><span class="muted small">${s.pct}% ของผู้ตอบทั้งหมด (${state.result.keep.length} คน)</span></div>
      ${list('About', p.about)}
    </div>
    <div class="right">
      ${list('Core Needs', p.coreNeeds)}
      <div class="psec"><h3>คะแนนเฉลี่ยของกลุ่ม</h3>${p.bars.length ? p.bars.map((b) => `<div class="bar"><span class="lbl"><span>${esc(b.label)}</span><b>${(Math.round(b.mean * 10) / 10)} / ${b.max}</b></span><span class="track"><span class="fill" style="width:${Math.max(2, b.pct)}%"></span></span></div>`).join('') : '<p class="muted small">ไม่มีข้อ scale</p>'}</div>
      ${list('Motivation', p.motivation)}
      ${list('Pain Points', p.painPoints)}
      ${p.quote ? `<div class="quote"><p>“${esc(p.quote)}”</p><span class="muted small">คำตอบจริงจากผู้ตอบในกลุ่มนี้</span></div>` : ''}
    </div></div>`;
}

function viewResult() {
  const { result, summaries, personas } = state;
  const ai = personas.some((p) => p.source === 'ai');
  const aiErr = personas.find((p) => p.aiError)?.aiError;
  const when = state.ranAt.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  return `${steps(3)}${head(`ผลวิเคราะห์: ${result.k} persona จาก ${result.keep.length} คน`, `${result.auto ? `ระบบเลือก ${result.k} กลุ่มจาก silhouette score สูงสุด (${f2(result.sil)})` : `จำนวนกลุ่มตามที่กำหนด · silhouette ${f2(result.sil)}`} · รันเมื่อ ${when}`)}
  <div class="actions"><button class="btn tertiary" id="back2">← Edit weights</button><button class="btn tertiary" id="restart">↺ Start over</button><span class="spacer"></span><button class="btn secondary" id="xlsx">Download Excel</button><button class="btn primary" id="docx">Download Word</button></div>
  <div class="clusters">${summaries.map((s, c) => {
    const bars = personas[c].bars.map((b) => `<span title="${esc(b.label)}">${esc(b.code)} ${(Math.round(b.mean * 10) / 10)}</span>`).join(' · ');
    return `<div class="card ccard ${c === state.active ? 'sel' : ''}" data-p="${c}" tabindex="0" role="button">
      <div class="title"><span class="cdot" style="background:${COLORS[c % COLORS.length]}"></span><h3>${esc(personas[c].name)}</h3></div>
      <span class="tag info" style="align-self:flex-start">${s.size} คน · ${s.pct}%</span>
      <span class="muted">${esc(personas[c].tagline)}</span>${bars ? `<span class="small"><span class="muted">คะแนนเฉลี่ย: </span><b>${bars}</b></span>` : ''}
      <span class="btn tertiary" style="align-self:flex-start;padding-left:0">View persona</span></div>`;
  }).join('')}</div>
  ${ai && aiErr ? alertBox('warning', `AI เขียนไม่สำเร็จ ${personas.filter((p) => p.source !== 'ai').length} กลุ่ม`, `กลุ่มที่ชื่อ "กลุ่มที่ …" ใช้ข้อความสรุปจากข้อมูลแทน (${aiErr}) กด Edit weights แล้ว Run ใหม่ได้`) : ''}
  ${ai ? alertBox('info', 'ข้อความ persona สร้างโดย AI', 'AI เขียนชื่อ tagline และสรุปจากค่าเฉลี่ยของกลุ่ม ส่วน quote ดึงจากคำตอบจริงโดยไม่แก้คำ ควรตรวจทานก่อนนำไปใช้')
    : alertBox('warning', 'ยังไม่ได้ใช้ AI เขียนข้อความ', aiErr === 'NO_KEY' ? 'ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY ใน Netlify ระบบจึงสรุปข้อความจากข้อมูลตรงๆ แทน' : `เรียก AI ไม่สำเร็จ (${aiErr || 'ไม่ทราบสาเหตุ'}) ระบบจึงสรุปข้อความจากข้อมูลตรงๆ แทน`)}
  <div id="card" class="section" style="gap:24px"><h2>การ์ด persona</h2>
    <div class="tabs" role="tablist">${personas.map((p, c) => `<button role="tab" aria-selected="${c === state.active}" class="${c === state.active ? 'on' : ''}" data-tab="${c}">${esc(p.name)}</button>`).join('')}</div>
    ${personaCard(state.active)}
    <div class="actions"><span class="spacer"></span><button class="btn secondary" id="docx1">Download this persona</button></div>
  </div>`;
}

// ---------- render + events ----------
function render() {
  app.innerHTML = state.view === 'upload' ? viewUpload() : state.view === 'weights' ? viewWeights() : viewResult();
  bind();
}

function bind() {
  const $ = (s) => app.querySelector(s);
  if (state.view === 'upload') {
    const drop = $('#drop'), input = $('#file');
    const pick = (f) => { if (f) { state.file = f; state.error = ''; render(); } };
    drop.onclick = () => input.click();
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } };
    input.onchange = () => pick(input.files[0]);
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); };
    $('#k').oninput = (e) => { state.k = e.target.value; };
    app.querySelectorAll('[data-tw]').forEach((el) => { el.onchange = () => { state.typeWeights[el.dataset.tw] = Number(el.value || 0); render(); }; });
    $('#go').onclick = onUpload;
  }
  if (state.view === 'weights') {
    const q = (id) => state.questions.find((x) => x.id === id);
    app.querySelectorAll('[data-use]').forEach((el) => { el.onchange = () => { q(el.dataset.use).use = el.checked; render(); }; });
    app.querySelectorAll('[data-type]').forEach((el) => { el.onchange = () => { const x = q(el.dataset.type); x.type = el.value; x.use = CLUSTER_TYPES.includes(x.type); prepareQuestion(x, state.parsed.data); render(); }; });
    app.querySelectorAll('[data-w]').forEach((el) => { el.onchange = () => { q(el.dataset.w).weight = Math.max(0, Number(el.value || 0)); render(); }; });
    app.querySelectorAll('[data-other]').forEach((el) => { el.onchange = () => { const x = q(el.dataset.other); const c = x.otherCandidates[Number(el.dataset.k)]; x.otherMap[c.text] = el.value; x.otherSource[c.text] = 'user'; render(); }; });
    $('#back1')?.addEventListener('click', () => { state.view = 'upload'; render(); });
    $('#run')?.addEventListener('click', onRun);
  }
  if (state.view === 'result') {
    const show = (c) => { state.active = c; render(); document.getElementById('card').scrollIntoView({ behavior: 'smooth' }); };
    app.querySelectorAll('[data-p]').forEach((el) => { el.onclick = () => show(Number(el.dataset.p)); el.onkeydown = (e) => { if (e.key === 'Enter') show(Number(el.dataset.p)); }; });
    app.querySelectorAll('[data-tab]').forEach((el) => { el.onclick = () => { state.active = Number(el.dataset.tab); render(); document.getElementById('card').scrollIntoView(); }; });
    $('#back2').onclick = () => { state.view = 'weights'; render(); };
    $('#restart').onclick = () => {
      if (!confirm('เริ่มใหม่? ผลวิเคราะห์ในหน้านี้จะหายไป ถ้ายังไม่ได้ดาวน์โหลด ให้ดาวน์โหลดก่อน')) return;
      Object.assign(state, { view: 'upload', file: null, parsed: null, questions: [], typeWeights: { ...DEFAULT_TYPE_WEIGHTS }, k: '', error: '', loading: '', result: null, summaries: null, personas: null, eff: {}, active: 0 });
      render(); window.scrollTo(0, 0);
    };
    $('#xlsx').onclick = () => exportExcel(state);
    $('#docx').onclick = () => exportWord(state);
    $('#docx1').onclick = () => exportWord(state, state.active);
  }
}

render();
