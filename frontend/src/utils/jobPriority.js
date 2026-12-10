// งานรอทำ (modal กลางจอ) — เลือกงานของคนนี้ · จัด priority · แยกหมวด
// ⚠️ pure ไม่ import อะไร (ตรวจด้วย node -e ได้) · กฎ priority มีที่เดียวตรงนี้ ห้ามคิดซ้ำใน component
// ข้อมูลมาจาก GET /check-jobs (SELECT_JOBS) — ตัวกั้นจริงว่าใครทำอะไรได้ยังอยู่ที่ routes/checkJobs.js

// waiting_qc ที่รอเกินนี้ (นาที) = ด่วน
export const URGENT_WAIT_MIN = 30;

export const PRIORITY = {
  urgent: { rank: 0, label: 'ด่วน', bg: 'danger' },
  high: { rank: 1, label: 'สูง', bg: 'primary' },
  normal: { rank: 2, label: 'ปกติ', bg: 'secondary' },
};

// QC ตีกลับแล้ว PD ยังไม่กด "รับงานตีกลับ" (กฎเดียวกับ needsReturnAck ใน routes/checkJobs.js)
export const awaitingReturnAck = (job) => job?.status === 'pd_checking'
  && (job.category_flow || 'pd_qc') === 'pd_qc'
  && Number(job.round_no) > 1 && !job.return_acked_at && !job.stage_started_at;

// ป้ายสถานะของงาน (คิว · หน้ารายละเอียด · modal ใช้ตัวเดียวกัน)
// stage_started_at = เวลากดเริ่มเช็คของรอบนี้ · ไม่มี = ยังปรับตั้ง / ยังไม่เริ่มเช็ค
export const statusInfo = (job) => {
  switch (job.status) {
    case 'pd_checking': {
      if (awaitingReturnAck(job)) return { label: `ตีกลับ รอบ ${job.round_no} — รอ PD รับงาน`, bg: 'danger' };
      const sub = job.stage_started_at ? 'PD กำลังเช็คงาน' : 'PD กำลัง Set up & Adjust';
      return Number(job.round_no) > 1
        ? { label: `ตีกลับ รอบ ${job.round_no} — ${sub}`, bg: 'danger' }
        : { label: sub, bg: 'secondary' };
    }
    case 'waiting_qc': return { label: 'รอ QC รับงาน', bg: 'primary' };
    case 'qc_checking':
      return job.stage_started_at ? { label: 'QC กำลังเช็ค', bg: 'info' } : { label: 'QC รับงานแล้ว — ยังไม่เริ่มเช็ค', bg: 'info' };
    case 'passed': return { label: 'ผ่าน', bg: 'success' };
    case 'cancelled': return { label: 'ยกเลิก', bg: 'dark' };
    default: return { label: job.status, bg: 'secondary' };
  }
};

// Dwg No. (+ Rev) ของ item — คิว Set up กับ modal งานรอทำใช้รูปเดียวกัน · ไม่มี = ''
export const dwgOf = (r) => (r?.drawing_no ? `${r.drawing_no}${r.drawing_rev ? ` Rev ${r.drawing_rev}` : ''}` : '');

// ⚠️ ADMIN ผ่านทุก role — ตรงกับ hasRole() ใน utils/auth.js
const can = (roles, role) => roles.includes('ADMIN') || roles.includes(role);

const waitedMin = (job, now) => {
  const t = new Date(job.last_event_at ?? job.opened_at).getTime();
  return Number.isFinite(t) ? Math.max(0, (now - t) / 60000) : 0;
};

export const priorityOf = (job, now) => {
  // ตีกลับแล้ว PD ยังไม่รับ = ด่วน · รับแล้ว = งานที่กำลังทำ
  if (awaitingReturnAck(job)) return 'urgent';
  if (job.status === 'waiting_qc') return waitedMin(job, now) > URGENT_WAIT_MIN ? 'urgent' : 'high';
  if (job.status === 'qc_checking' && !job.stage_started_at) return 'high';
  return 'normal';
};

// งานที่ "รอคนนี้ทำ"
//   QC: waiting_qc ทุกงาน · qc_checking ที่ตัวเองรับ (qc_user_id)
//   PD: pd_checking ที่ตัวเองเปิด หรือถูกตีกลับ (round > 1)
// user = session.user ({ id, roles })
export const myTasks = (jobs, user, now = Date.now()) => {
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const me = Number(user?.id);
  const isQC = can(roles, 'QC');
  const isPD = can(roles, 'PD');
  return (jobs ?? [])
    .filter((j) => (
      (isQC && j.status === 'waiting_qc')
      || (isQC && j.status === 'qc_checking' && Number(j.qc_user_id) === me)
      || (isPD && j.status === 'pd_checking' && (Number(j.opened_by) === me || Number(j.round_no) > 1))
    ))
    .map((j) => ({ ...j, priority: priorityOf(j, now), waited_min: waitedMin(j, now) }))
    .sort((a, b) => PRIORITY[a.priority].rank - PRIORITY[b.priority].rank || b.waited_min - a.waited_min);
};

// แยกกลุ่มตามหมวดการตรวจ (เรียงตาม category_id) — ลำดับในกลุ่มคงตาม myTasks
export const groupByCategory = (tasks) => {
  const map = new Map();
  for (const t of tasks) {
    const id = Number(t.category_id);
    if (!map.has(id)) map.set(id, { categoryId: id, categoryName: t.category_name ?? `หมวด ${id}`, tasks: [] });
    map.get(id).tasks.push(t);
  }
  return [...map.values()].sort((a, b) => a.categoryId - b.categoryId);
};

// event ไหนของ socket check_job_updated ที่ต้องเด้ง modal ให้ role นี้ (ชุดเดียวกับ toast เดิมของหน้า /setup)
// คืน { text, tone } หรือ null · tone = info | danger | success (คลาส .form-note--*)
export const eventNotice = (e, user) => {
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const isQC = can(roles, 'QC');
  const isPD = can(roles, 'PD');
  const wos = e?.moNo ? `WOS ${e.moNo}` : `งาน #${e?.id}`;
  if (isQC && e.action === 'pd_submit') return { text: `${wos} ส่งมาให้ QC ตรวจ`, tone: 'info' };
  if (isQC && e.action === 'open' && e.status === 'qc_checking') return { text: `${wos} เปิดงานใหม่ (QC ตรวจ)`, tone: 'info' };
  if (isPD && e.action === 'qc_reject') return { text: `${wos} QC ไม่ผ่าน — ตีกลับ PD`, tone: 'danger' };
  if (isPD && e.action === 'qc_pass') return { text: `${wos} QC ยืนยันผ่าน`, tone: 'success' };
  return null;
};
