// สร้างไฟล์คำตอบ dummy 20 คน รูปแบบเดียวกับที่ Google Form export ใช้ทดสอบเว็บ
import * as XLSX from 'xlsx';
import { writeFileSync } from 'node:fs';

let seed = 7;
const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const clamp = (x) => Math.max(1, Math.min(5, Math.round(x)));
const jit = (base) => clamp(base + (rnd() - 0.5) * 1.6);

const G1 = ['component ใหม่ที่ยังไม่มี', 'variant และ state ให้ครบ', 'guideline พร้อมตัวอย่างการใช้', 'naming และการค้นหาที่ง่ายขึ้น', 'แก้ bug ใน component เดิม', 'ช่องทางเสนอ feedback'];
const headers = [
  'Timestamp', 'Email address',
  'A1. สถานะของคุณ', 'A2. Product ที่ทำหลัก', 'A3. Library ที่ใช้ในงาน', 'A4. ประสบการณ์ออกแบบ', 'A5. ใช้ DS ของ TLI ใน Figma มานานแค่ไหน', 'A6. งานที่ออกแบบบ่อยที่สุด',
  'B1. เป้าหมายหลักที่อยากให้ DS ช่วยในงานของคุณคืออะไร (เลือกไม่เกิน 2 ข้อ)', 'B2. ในงานปกติ คุณรู้สึกกดดันเรื่อง deadline แค่ไหน',
  'C1. คุณเข้าใจความต่างระหว่าง Foundation token กับ Component แค่ไหน', 'C2. คุณรู้ไหมว่า DS แบ่งเป็น 3 ชั้น และแต่ละชั้นทำหน้าที่อะไร', 'C3. คุณเข้าใจเรื่อง theme / multi-brand แค่ไหน', 'C4. คุณหา component ที่ต้องการใน library ได้ง่ายแค่ไหน',
  'C5. ข้อใดเป็น "token"', 'C6. "Alias" ใน DS หมายถึงอะไร', 'C7. ถ้า instance ถูก detach แล้ว DS มีการอัปเดต จะเกิดอะไรกับ instance นั้น',
  'D1. คุณ detach instance บ่อยแค่ไหน', 'D2. คุณ override สี ขนาด หรือ spacing เองนอก token บ่อยแค่ไหน', 'D3. คุณสร้าง component เองนอก DS บ่อยแค่ไหน', 'D4. คุณมั่นใจแค่ไหนว่างานที่ส่งออกไปตรงตาม DS',
  'D5. ถ้า DS ไม่มี component ที่ต้องการ คุณทำอะไรบ่อยที่สุด', 'D6. เวลาจะใช้สี คุณหยิบจากไหนบ่อยที่สุด',
  'E1. เหตุผลที่ทำให้คุณต้อง detach หรือ override บ่อยที่สุด (เลือกไม่เกิน 3 ข้อ)', 'E2. เล่าเหตุการณ์ล่าสุดที่คุณต้อง detach หรือทำเองนอก DS',
  'F1. คุณเสนอ component หรือ variant ใหม่เข้า DS บ่อยแค่ไหน', 'F2. คุณรายงาน bug หรือ gap ของ DS บ่อยแค่ไหน', 'F3. คุณมอง DS เป็นอะไร', 'F4. คุณอยากมีส่วนร่วมพัฒนา DS มากขึ้นแค่ไหน',
  ...G1.map((g) => `G1. เรียงลำดับสิ่งที่อยากให้ทีม DS ทำก่อน [${g}]`), 'G2. ถ้าปรับได้ 1 อย่าง อยากให้ DS ปรับอะไรให้ใช้ง่ายขึ้นที่สุด',
];

const types = {
  pragmatic: { n: 6, U: 4.2, C: 2.2, F: 3.8, B2: 4.6, rank: [1, 0, 3, 4, 2, 5], E1: ['variant หรือ state ไม่พอ', 'deadline กดดัน', 'ทำเองเร็วกว่า'], B1: ['ส่งงานได้เร็วขึ้น', 'ส่งงานให้ dev ราบรื่น ไม่ต้องแก้ไปมา'], D5: 'เอาตัวที่ใกล้เคียงมา detach แล้วปรับ', F3: 'สิ่งที่ร่วมพัฒนาได้',
    E2: ['ทำหน้า claim ต้องใช้ dropdown ที่มี state readOnly แต่ DS ยังไม่มี เลย detach แล้วแก้เอง งานทัน แต่รู้ว่าวันหลังต้องตามแก้', 'สัปดาห์ที่แล้วต้องรีบส่ง ปุ่มใน DS ไม่มี size ที่ต้องการ เลยปรับ padding เอง', 'Data Table ไม่มี state ว่าง เลยทำ empty state เองในไฟล์งาน'] },
  builder: { n: 5, U: 4.3, C: 4.3, F: 3.2, B2: 2.8, rank: [0, 1, 5, 3, 2, 4], E1: ['DS ไม่มี component นั้น'], B1: ['งานหน้าตาสม่ำเสมอข้าม product', 'ไม่ต้องตัดสินใจเรื่องเล็กๆ เอง'], D5: 'แจ้งทีม DS แล้วรอ', F3: 'เครื่องมือช่วยงาน',
    E2: ['แทบไม่ได้ detach ถ้าไม่มีจะถามทีม DS ก่อน', 'ครั้งล่าสุดต้องทำ date range picker ที่ยังไม่มีใน DS เลยแจ้งทีมและรอ'] },
  cautious: { n: 5, U: 2.4, C: 3.8, F: 1.8, B2: 3.2, rank: [2, 3, 0, 1, 4, 5], E1: ['ไม่รู้ว่า DS มีตัวนั้น', 'DS มี bug หรือใช้ยาก'], B1: ['เรียนรู้ best practice', 'งานหน้าตาสม่ำเสมอข้าม product'], D5: 'ถามทีม DS ก่อนเริ่มทำ', F3: 'กฎที่ต้องทำตาม',
    E2: ['ไม่ค่อยกล้า detach กลัวผิด แต่บางทีไม่แน่ใจว่าควรใช้ตัวไหน', 'เคยใช้ Chip ผิดประเภท เพราะไม่รู้ว่าต่างกับ Tag ยังไง'] },
  lost: { n: 4, U: 2.0, C: 2.1, F: 1.5, B2: 3.8, rank: [3, 2, 1, 0, 5, 4], E1: ['ไม่รู้ว่า DS มีตัวนั้น', 'ทำเองเร็วกว่า', 'DS มี bug หรือใช้ยาก'], B1: ['ส่งงานได้เร็วขึ้น', 'ลดงานซ้ำ'], D5: 'สร้างใหม่เอง', F3: 'เครื่องมือช่วยงาน',
    E2: ['หา component ไม่เจอใน library เลยวาดใหม่เองทั้งหน้า', 'ไม่รู้ว่ามี Snackbar อยู่แล้ว เลยทำ toast เอง'] },
};
const prod = ['TLI App', 'TL Smart (NASA)', 'UP', 'Website / Microsite'];
const rows = [];
let day = 1;
for (const [name, t] of Object.entries(types)) {
  for (let i = 0; i < t.n; i++) {
    const U = t.U, C = t.C;
    const know = U > 3 ? 0.85 : 0.35;
    const ranks = t.rank.map((r) => r + (rnd() < 0.3 ? (rnd() < 0.5 ? -1 : 1) : 0));
    const order = ranks.map((r, k) => ({ k, r })).sort((a, b) => a.r - b.r || a.k - b.k).map((x) => x.k);
    const rankOf = []; order.forEach((k, pos) => { rankOf[k] = pos + 1; });
    rows.push([
      `12/${String(day++).padStart(2, '0')}/2026 10:${10 + i}:00`, `designer${rows.length + 1}@example.com`,
      rnd() < 0.1 ? 'Outsource' : 'พนักงาน TLI', `${pick(prod)}${rnd() < 0.4 ? ', ' + pick(prod) : ''}`.replace(/(.+), \1/, '$1'), name === 'lost' ? 'ไม่แน่ใจ' : pick(['TLI Library', 'TLI Library', 'Bluebik Library', 'ทั้งคู่']),
      U > 3 ? pick(['3–5 ปี', 'มากกว่า 5 ปี']) : pick(['ต่ำกว่า 1 ปี', '1–3 ปี']), U > 3 ? 'มากกว่า 1 ปี' : pick(['ต่ำกว่า 3 เดือน', '3–12 เดือน']), pick(['Web', 'App', 'ทั้งสองอย่าง']),
      t.B1.join(', '), jit(t.B2),
      jit(U), jit(U), jit(U - 0.3), jit(U - 0.2),
      rnd() < know ? 'สี neutral/text/primary' : pick(['ปุ่ม Primary', 'ไม่แน่ใจ']), rnd() < know ? 'การชี้ token หนึ่งไปยังอีก token โดยไม่ copy ค่า' : pick(['การ copy ค่าสีมาใส่', 'ไม่แน่ใจ']), rnd() < know ? 'ไม่อัปเดตตามแล้ว' : pick(['อัปเดตตาม DS', 'ไม่แน่ใจ']),
      jit(6 - C), jit(6 - C), jit(6 - C - 0.3), jit(C),
      t.D5, name === 'builder' || name === 'cautious' ? 'variable / style จาก DS' : (rnd() < 0.25 ? '' : pick(['copy ค่า hex', 'กำหนดเองตามงาน'])),
      t.E1.join(', '), pick(t.E2), jit(t.F), jit(t.F), t.F3, jit(t.F + 0.5),
      ...G1.map((_, k) => String(rankOf[k])), pick(['เพิ่ม state ให้ครบ', 'ทำให้ค้นหา component ง่ายขึ้น', 'มีตัวอย่างการใช้ในแต่ละ component', 'อัปเดตเร็วขึ้น']),
    ]);
  }
}
const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Form Responses 1');
const out = new URL('../sample/ds_survey_dummy_responses.xlsx', import.meta.url);
writeFileSync(out, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
console.log('rows', rows.length, 'cols', headers.length);
