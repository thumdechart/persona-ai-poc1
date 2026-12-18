// สร้างข้อความ persona: เรียก AI ผ่าน Netlify Function ถ้าไม่ได้ ใช้ template จากข้อมูลแทน
import { scoreBars } from './analyze.js';

const fmt = (x) => (x === null || x === undefined ? '-' : (Math.round(x * 10) / 10).toString());

// ข้อมูลย่อของกลุ่มที่ส่งให้ AI (ไม่ส่งข้อมูลดิบรายคน ยกเว้นคำตอบปลายเปิด)
export function payloadFor(summary, all, total) {
  const pick = (arr, n) => arr.slice(0, n);
  return {
    group: summary.index + 1, groups: all.length, size: summary.size, pct: summary.pct, total,
    scale: summary.scale.map((x) => ({ q: x.label, mean: fmt(x.mean), range: `${x.min}-${x.max}`, overall: fmt(x.overall) })),
    single: summary.single.map((x) => ({ q: x.label, top: x.top.map((t) => `${t.v} (${t.c}/${summary.size})`) })),
    multiple: summary.multiple.map((x) => ({ q: x.label, top: x.top.map((t) => `${t.v} (${t.c}/${summary.size})`) })),
    ranking: summary.ranking.map((x) => ({ q: x.label, order: x.order.map((o) => o.item) })),
    profile: summary.profile.map((x) => ({ q: x.label, top: x.top.map((t) => `${t.v} (${t.c}/${summary.size})`) })),
    texts: summary.text.map((x) => ({ q: x.label, answers: pick(x.answers, 12).map((a) => a.slice(0, 400)) })),
    others: all.filter((o) => o.index !== summary.index).map((o) => ({ group: o.index + 1, size: o.size, scale: o.scale.map((x) => ({ q: x.label, mean: fmt(x.mean) })) })),
  };
}

export function templatePersona(s) {
  const top = (arr) => arr.flatMap((x) => (x.top[0] ? [`${x.top[0].v} (${x.top[0].c} ใน ${s.size} คน)`] : []));
  const bars = scoreBars(s);
  const goalQs = s.multiple.filter((x) => /(เป้าหมาย|goal|อยากได้|ต้องการ|motivat|แรงจูงใจ)/i.test(x.label));
  const painQs = s.multiple.filter((x) => /(เหตุผล|ปัญหา|อุปสรรค|pain|ยาก|ติด)/i.test(x.label));
  const hi = [...s.scale].filter((x) => x.mean !== null && x.overall !== null).sort((a, b) => (b.mean - b.overall) - (a.mean - a.overall));
  return {
    name: `กลุ่มที่ ${s.index + 1}`,
    tagline: hi[0] ? `เด่นเรื่อง "${hi[0].label}" สูงกว่าค่าเฉลี่ย` : 'สรุปจากคำตอบของกลุ่ม',
    about: s.profile.map((x) => (x.top[0] ? `${x.label}: ${x.top[0].v} (${x.top[0].c} ใน ${s.size} คน)` : '')).filter(Boolean),
    coreNeeds: s.ranking.flatMap((x) => x.order.slice(0, 3).map((o, i) => `${o.item} (อันดับ ${i + 1})`)),
    motivation: (goalQs.length ? goalQs : []).flatMap((x) => x.top.slice(0, 2).map((t) => `${t.v} (${t.c} ใน ${s.size} คน)`)).concat(top(s.single).slice(0, 2)).slice(0, 4),
    painPoints: (painQs.length ? painQs : s.multiple.filter((x) => !goalQs.includes(x))).flatMap((x) => x.top.slice(0, 3).map((t) => `${t.v} (${t.c} ใน ${s.size} คน)`)).slice(0, 4),
    quote: s.text.flatMap((x) => x.answers).sort((a, b) => b.length - a.length)[0] || '',
    bars, source: 'template',
  };
}

const allAnswers = (s) => s.text.flatMap((x) => x.answers);

export async function generatePersonas(summaries, total) {
  const results = await Promise.all(summaries.map(async (s) => {
    const fallback = templatePersona(s);
    try {
      const call = () => fetch('/api/personas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadFor(s, summaries, total)),
      });
      let res = await call();
      // ลองใหม่ 1 ครั้งถ้า AI ตอบไม่สำเร็จ (ยกเว้นยังไม่ได้ใส่ key)
      if (!res.ok && res.status !== 501) res = await call();
      if (!res.ok) { const e = await res.json().catch(() => ({})); return { ...fallback, aiError: e.error || `HTTP ${res.status}` }; }
      const p = await res.json();
      // quote ต้องตรงกับคำตอบจริงทุกตัวอักษร ถ้าไม่ตรง ใช้ quote จาก template
      const answers = allAnswers(s);
      const quoteOk = p.quote && answers.some((a) => a.includes(p.quote.replace(/^[“"]|[”"]$/g, '')));
      return {
        name: p.name || fallback.name, tagline: p.tagline || fallback.tagline,
        about: arr(p.about, fallback.about), coreNeeds: arr(p.coreNeeds, fallback.coreNeeds),
        motivation: arr(p.motivation, fallback.motivation), painPoints: arr(p.painPoints, fallback.painPoints),
        quote: quoteOk ? p.quote.replace(/^[“"]|[”"]$/g, '') : fallback.quote, bars: fallback.bars, source: 'ai',
      };
    } catch (e) {
      return { ...fallback, aiError: String(e.message || e) };
    }
  }));
  return results;
}

function arr(x, fb) { return Array.isArray(x) && x.length ? x.map(String).slice(0, 4) : fb; }
