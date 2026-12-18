// Netlify Function: รับค่าสรุปของ 1 กลุ่ม แล้วให้ Claude เขียนข้อความ persona เป็น JSON
// ต้องตั้ง Environment variable ANTHROPIC_API_KEY ใน Netlify (ANTHROPIC_MODEL ไม่บังคับ)

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const SYSTEM = `คุณเป็น UX researcher ที่สรุปผลแบบสอบถามเป็น UX persona แบบ NN/g
กติกา:
- เขียนเป็นภาษาไทย กระชับ ใช้ศัพท์อังกฤษได้ตามที่ปรากฏในคำถาม
- ใช้เฉพาะข้อมูลที่ให้มา ห้ามแต่งตัวเลขหรือข้อเท็จจริงเพิ่ม ถ้าอ้างจำนวนคน ให้ใช้ตัวเลขจากข้อมูล
- name: ชื่อ archetype ภาษาอังกฤษ 2–3 คำ ที่บอกลักษณะเด่นของกลุ่มนี้ และต่างจากกลุ่มอื่น
- tagline: 1 ประโยคสั้น บอกพฤติกรรมเด่น
- about: 3–5 ข้อ จากข้อมูล profile
- coreNeeds, motivation, painPoints: ข้อละ 2–4 bullet แต่ละ bullet ไม่เกิน 1 บรรทัด
- quote: คัดลอก 1 ประโยคจาก texts.answers มาแบบตรงตัวทุกตัวอักษร ห้ามแก้คำ ถ้าไม่มีให้เป็น ""
- ตอบเป็น JSON อย่างเดียว ไม่มีข้อความอื่น: {"name":"","tagline":"","about":[],"coreNeeds":[],"motivation":[],"painPoints":[],"quote":""}`;

export async function handler(event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json(501, { error: 'NO_KEY' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'BAD_JSON' }); }
  if (JSON.stringify(body).length > 60000) return json(413, { error: 'TOO_LARGE' });

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, max_tokens: 1500, system: SYSTEM,
        messages: [{ role: 'user', content: `ข้อมูลสรุปของกลุ่มที่ ${body.group} จาก ${body.groups} กลุ่ม (ผู้ตอบทั้งหมด ${body.total} คน):\n${JSON.stringify(body)}` }],
      }),
    });
    const data = await res.json();
    if (!res.ok) return json(502, { error: data?.error?.message || `ANTHROPIC_${res.status}` });
    const text = (data.content || []).map((c) => c.text || '').join('');
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return json(502, { error: 'NO_JSON' });
    return json(200, JSON.parse(m[0]));
  } catch (e) {
    return json(500, { error: String(e.message || e) });
  }
}

function json(status, obj) {
  return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) };
}
