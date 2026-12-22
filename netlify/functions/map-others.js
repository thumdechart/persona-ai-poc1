// Netlify Function: ให้ Claude เสนอว่าคำตอบ "อื่นๆ" แต่ละข้อความ ใกล้กับตัวเลือกไหน
// ผลเป็นแค่ข้อเสนอ ผู้ใช้ตรวจและแก้ได้ที่หน้า Weights ก่อนกด Run

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const SYSTEM = `คุณช่วยจัดคำตอบ "อื่นๆ โปรดระบุ" ของแบบสอบถาม
สำหรับแต่ละข้อความ ให้เลือกตัวเลือกที่มีความหมายตรงหรือใกล้มากที่สุดจาก options ของคำถามนั้น
- เลือกเฉพาะเมื่อความหมายเป็นเรื่องเดียวกันจริง ถ้าแค่เกี่ยวข้องกันหลวมๆ หรือเป็นประเด็นใหม่ ให้ตอบ "อื่นๆ"
- คัดลอกชื่อ option มาแบบตรงตัวทุกตัวอักษร
- ตอบเป็น JSON อย่างเดียว: {"mappings":{"<question id>":{"<ข้อความเดิม>":"<option หรือ อื่นๆ>"}}}`;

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
        model: MODEL, max_tokens: 3000, system: SYSTEM,
        messages: [{ role: 'user', content: JSON.stringify(body.questions || []) }],
      }),
    });
    const data = await res.json();
    if (!res.ok) return json(502, { error: data?.error?.message || `ANTHROPIC_${res.status}` });
    const text = (data.content || []).map((c) => c.text || '').join('');
    const start = text.indexOf('{'), end = text.lastIndexOf('}');
    if (start < 0 || end < start) return json(502, { error: data.stop_reason === 'max_tokens' ? 'AI_TOO_LONG' : 'NO_JSON' });
    try { return json(200, JSON.parse(text.slice(start, end + 1))); }
    catch { return json(502, { error: 'BAD_AI_JSON' }); }
  } catch (e) {
    return json(500, { error: String(e.message || e) });
  }
}

function json(status, obj) {
  return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) };
}
