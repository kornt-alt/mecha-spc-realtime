// utils/kpiStats.js — สรุปเวลางาน Set up / Last Piece ของแถบ KPI (pure · ไม่แตะ React/DB)
//
// ข้อมูลดิบมาจาก GET /kpi/jobs ({ jobs, events }) · ⚠️ ช่วงเวลาคิดด้วย buildTimeline (utils/jobTimeline.js)
// ที่เดียว ห้ามลบเวลา event เองที่นี่ — หน้า JobDetail กับ KPI ต้องได้เลขชุดเดียวกัน
//
// อัตราผ่านรอบแรก = งานที่ผ่านโดย round_no = 1 ÷ งานที่ผ่าน (ยกเลิก/ค้างไม่นับ)
// รายคนนับเฉพาะช่วงที่จบแล้ว และยกเครดิตให้คนที่ "ปิด" ช่วงนั้น (byEnd) — adjust ของรอบ 2+ เริ่มที่ event ตีกลับ
//   ของ QC ถ้าใช้ by (คนเริ่ม) เวลาปรับตั้งของ PD จะไปตกที่ชื่อ QC
import { buildTimeline, TOTAL_KEYS } from './jobTimeline';

const avg = (sum, n) => (n ? sum / n : null);

const bump = (map, key, init) => {
  if (!map.has(key)) map.set(key, init());
  return map.get(key);
};

export const summarizeJobs = (jobs = [], events = [], now = Date.now()) => {
  const evByJob = new Map();
  for (const e of events) bump(evByJob, e.job_id, () => []).push(e);

  const seg = Object.fromEntries(TOTAL_KEYS.map((k) => [k, { sum: 0, n: 0 }]));
  let passed = 0; let cancelled = 0; let open = 0; let firstPass = 0; let rejects = 0;
  let leadSum = 0; let leadN = 0;
  const pd = new Map(); // ชื่อ → { rounds, adjust, pdCheck }
  const qc = new Map(); // ชื่อ → { checks, qcCheck, rejects }
  const machines = new Map(); // code → { jobs, passed, firstPass, rejects }

  for (const job of jobs) {
    const evs = evByJob.get(job.id) ?? [];
    const tl = buildTimeline(evs, job.category_flow || 'pd_qc', now);
    const isPassed = job.status === 'passed';
    const nReject = evs.filter((e) => e.action === 'qc_reject' || e.action === 'pd_reject').length;

    if (isPassed) passed += 1;
    else if (job.status === 'cancelled') cancelled += 1;
    else open += 1;
    const fp = isPassed && Number(job.round_no) === 1;
    if (fp) firstPass += 1;
    rejects += nReject;
    if (isPassed && Number.isFinite(tl.leadMinutes)) { leadSum += tl.leadMinutes; leadN += 1; }

    // ค่าเฉลี่ยต่องาน — นับเฉพาะงานที่ปิดแล้ว (งานค้างยังเดินอยู่ ดึงค่าเฉลี่ยเพี้ยน)
    if (tl.closed && job.status !== 'cancelled') {
      for (const k of TOTAL_KEYS) {
        const v = tl.totals?.[k];
        if (typeof v === 'number' && v > 0) { seg[k].sum += v; seg[k].n += 1; }
      }
    }

    for (const r of tl.rounds) {
      r.segments.forEach((s, i) => {
        if (s.running || !Number.isFinite(s.minutes)) return;
        // ช่วงสุดท้ายของรอบที่ถูกยกเลิก = จบเพราะยกเลิก ไม่ใช่ทำขั้นนั้นเสร็จ — ไม่นับเป็นเวลาของคน
        if (r.outcome === 'cancel' && i === r.segments.length - 1) return;
        const who = s.byEnd ?? s.by;
        if (!who) return;
        if (s.key === 'adjust' || s.key === 'pd_check') {
          const p = bump(pd, who, () => ({ name: who, adjust: 0, adjustN: 0, pdCheck: 0, pdCheckN: 0 }));
          if (s.key === 'adjust') { p.adjust += s.minutes; p.adjustN += 1; } else { p.pdCheck += s.minutes; p.pdCheckN += 1; }
        } else if (s.key === 'qc_check') {
          const q = bump(qc, who, () => ({ name: who, qcCheck: 0, qcCheckN: 0, rejects: 0 }));
          q.qcCheck += s.minutes; q.qcCheckN += 1;
          if (r.outcome === 'reject') q.rejects += 1;
        }
      });
    }

    const code = job.machine_code || `#${job.machine_id}`;
    const m = bump(machines, code, () => ({ code, jobs: 0, passed: 0, firstPass: 0, rejects: 0 }));
    m.jobs += 1; m.rejects += nReject;
    if (isPassed) m.passed += 1;
    if (fp) m.firstPass += 1;
  }

  return {
    total: jobs.length,
    passed, cancelled, open, rejects,
    firstPassRate: avg(firstPass, passed),
    leadAvg: avg(leadSum, leadN),
    segments: TOTAL_KEYS.map((k) => ({ key: k, avg: avg(seg[k].sum, seg[k].n), n: seg[k].n })),
    byPd: [...pd.values()]
      .map((p) => ({ name: p.name, adjustAvg: avg(p.adjust, p.adjustN), pdCheckAvg: avg(p.pdCheck, p.pdCheckN), rounds: Math.max(p.adjustN, p.pdCheckN) }))
      .sort((a, b) => b.rounds - a.rounds),
    byQc: [...qc.values()]
      .map((q) => ({ name: q.name, qcCheckAvg: avg(q.qcCheck, q.qcCheckN), checks: q.qcCheckN, rejects: q.rejects }))
      .sort((a, b) => b.checks - a.checks),
    byMachine: [...machines.values()]
      .map((m) => ({ ...m, firstPassRate: avg(m.firstPass, m.passed) }))
      .sort((a, b) => b.jobs - a.jobs),
  };
};
