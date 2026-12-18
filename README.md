# Persona AI · POC 1

เว็บที่รับไฟล์คำตอบแบบสอบถาม (Google Form / MS Form) แล้วจัดกลุ่มผู้ตอบเป็น persona
ดาวน์โหลดผลเป็น Word และ Excel ได้ คนที่ไม่มี Claude ก็ใช้ได้

## ขั้นตอนการใช้งาน
1. อัปโหลดไฟล์ .xlsx หรือ .csv · ใส่จำนวนกลุ่ม (ไม่บังคับ) · ตั้งน้ำหนักตามประเภทคำถาม
2. ตรวจประเภทคำถามที่ระบบเดา (scale, single, multiple, ranking, profile, text, ไม่ใช้) และปรับน้ำหนักรายข้อ
3. กด Run → ดูผล → ดาวน์โหลด Word / Excel หรือกลับไปแก้น้ำหนักแล้วรันใหม่

## โครงสร้างไฟล์
| ไฟล์ | หน้าที่ |
|---|---|
| `src/parse.js` | อ่านตารางและเดาประเภทคำถาม |
| `src/analyze.js` | น้ำหนัก, ระยะห่าง, clustering (average linkage), silhouette, สรุปกลุ่ม |
| `src/persona.js` | ส่งค่าสรุปให้ AI เขียน persona ถ้าไม่มี key ใช้ template แทน |
| `src/export.js` | สร้างไฟล์ Excel และ Word |
| `src/main.js`, `src/style.css` | หน้าจอ 3 หน้า |
| `netlify/functions/personas.js` | เรียก Claude API (เก็บ API key ฝั่ง server) |
| `sample/ds_survey_dummy_responses.xlsx` | ไฟล์ทดสอบ 20 คน |

## Environment variables (ตั้งใน Netlify)
| ชื่อ | จำเป็น | ค่า |
|---|---|---|
| `ANTHROPIC_API_KEY` | ใช่ (ถ้าอยากให้ AI เขียนข้อความ) | key จาก console.anthropic.com |
| `ANTHROPIC_MODEL` | ไม่ | ค่าเริ่มต้น `claude-sonnet-5-5` |

ถ้าไม่ตั้ง key เว็บยังใช้งานได้ แต่ข้อความ persona จะสรุปจากข้อมูลตรงๆ แทน AI

## รันในเครื่อง (สำหรับ dev)
```
npm install
npm run dev        # หน้าเว็บ (ไม่มี AI)
npm test           # ทดสอบ clustering กับไฟล์ dummy
```

## ข้อจำกัดของ POC 1
- คำนวณในเบราว์เซอร์ ไม่มี database ปิดหน้าแล้วข้อมูลหาย
- เว็บเปิดให้ทุกคนที่มีลิงก์ ทุกครั้งที่รันจะเรียก AI 1 ครั้งต่อกลุ่ม ควรตั้งวงเงินใน Anthropic Console
- ยังไม่ผ่านการตรวจ PDPA ห้ามใช้กับข้อมูลลูกค้าจนกว่าจะตรวจ
- รอพัฒนา: เทียบกับกรอบ 2×2, รูป persona, ส่งออก PDF, Figma plugin
