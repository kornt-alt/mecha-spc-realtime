// backend/routes/kpi.js — แถบ KPI ของ ADMIN บนหน้าแรก (Korn สั่ง 2026-12-10)
//
// 3 เส้น หน้าเว็บโหลดพร้อมกัน (SPC ช้าสุด ไม่ให้บังส่วนอื่น) · ทุกเส้นรับ ?from=&to= (ISO บังคับคู่) &division_id=
//   GET /kpi/inspections — ใบตรวจ Regular time: ยอด · NG · ยกเลิก · แก้ค่า · จุด NG บ่อย · รายเครื่อง/รายผู้ตรวจ
//   GET /kpi/spc         — วิเคราะห์ทุก item ที่มีใบในช่วงด้วย analyzeModel (ตัวเดียวกับรายงาน) + Event Log ที่ยังไม่บันทึก
//   GET /kpi/jobs        — งาน Set up ดิบ + events · ⚠️ เวลาไม่คิดที่นี่ หน้าเว็บคิดผ่าน utils/jobTimeline.js (ที่เดียว)
// ⚠️ ช่วงไม่ครบ = 400 ห้าม fallback เป็น "ทั้งหมด" (ข้อมูลโตขึ้นเรื่อย ๆ) · เกินเพดาน = truncated: true ห้ามตัดเงียบ
'use strict';

const express = require('express');
const { query } = require('../db/pool');
const { buildInspectionFilter } = require('../db/queries');
const { analyzeModel } = require('../services/modelAnalysis');
const { AppError, wrap } = require('../middleware/errorHandler');
const { requireAdmin } = require('../middleware/requireLogin');
const { filterFrom } = require('./charts');

const router = express.Router();
router.use(requireAdmin);

const SPC_MODEL_LIMIT = 100;
const JOB_LIMIT = 2000;
const TOP_N = 10;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const rangeOf = (q) => {
  const { from, to } = q;
  if (!ISO.test(from || '') || !ISO.test(to || '')) throw new AppError('ต้องระบุช่วงวันที่ให้ครบ (from / to)', 400);
  if (from > to) throw new AppError('วันเริ่มต้องไม่หลังวันสิ้นสุด', 400);
  const div = q.division_id ? Number(q.division_id) : null;
  if (q.division_id && !Number.isInteger(div)) throw new AppError('division ไม่ถูกต้อง', 400);
  return { from, to, divisionId: div };
};

// ใบตรวจ Regular time ที่ยังไม่ยกเลิกในช่วง (+ division) — เงื่อนไขชุดเดียวกับรายงาน
const inspectionWhere = ({ from, to, divisionId }) => {
  const { where, params } = buildInspectionFilter(filterFrom({ from, to }));
  if (divisionId) { where.push('m.division_id = ?'); params.push(divisionId); }
  return { sql: where.join(' AND '), params };
};

const rate = (a, b) => (b ? a / b : null);

router.get('/inspections', wrap(async (req, res) => {
  const range = rangeOf(req.query);
  const { sql, params } = inspectionWhere(range);
  const divSql = range.divisionId ? ' AND m.division_id = ?' : '';
  const divParams = range.divisionId ? [range.divisionId] : [];
  const dateParams = [range.from, range.to];

  const [[[sum]], [[voided]], [[edits]], [topNg], [byMachine], [byInspector]] = await Promise.all([
    query(
      `SELECT COUNT(*) AS total, SUM(i.overall_result = 'NG') AS ng
         FROM inspections i JOIN models m ON m.id = i.model_id
        WHERE ${sql}`, params),
    // ใบที่ยกเลิก — buildInspectionFilter ตัดออกเป็น default จึงนับแยก (หมวดตรวจตามรอบเหมือนกัน)
    query(
      `SELECT COUNT(*) AS n FROM inspections i JOIN models m ON m.id = i.model_id
        WHERE i.voided_at IS NOT NULL AND i.category_id = 1
          AND i.inspected_at >= ? AND i.inspected_at < DATE_ADD(?, INTERVAL 1 DAY)${divSql}`,
      [...dateParams, ...divParams]),
    query(
      `SELECT COUNT(*) AS n, COUNT(DISTINCT e.inspection_id) AS sheets
         FROM inspection_result_edits e
         JOIN inspections i ON i.id = e.inspection_id
         JOIN models m ON m.id = i.model_id
        WHERE i.category_id = 1
          AND e.edited_at >= ? AND e.edited_at < DATE_ADD(?, INTERVAL 1 DAY)${divSql}`,
      [...dateParams, ...divParams]),
    query(
      `SELECT c.id AS checkpoint_id, c.name AS checkpoint_name, m.id AS model_id, m.item_no,
              d.name AS division_name,
              SUM(r.judgment = 'NG') AS ng, COUNT(*) AS total
         FROM inspection_results r
         JOIN inspections i ON i.id = r.inspection_id
         JOIN models m ON m.id = i.model_id
         JOIN divisions d ON d.id = m.division_id
         JOIN checkpoints c ON c.id = r.checkpoint_id
        WHERE ${sql}
        GROUP BY c.id, c.name, m.id, m.item_no, d.name
       HAVING ng > 0
        ORDER BY ng DESC, total ASC
        LIMIT 5`, params),
    query(
      `SELECT mc.id, mc.code, COUNT(*) AS total, SUM(i.overall_result = 'NG') AS ng
         FROM inspections i JOIN models m ON m.id = i.model_id JOIN machines mc ON mc.id = i.machine_id
        WHERE ${sql}
        GROUP BY mc.id, mc.code
        ORDER BY total DESC
        LIMIT 50`, params),
    query(
      `SELECT ins.id, ins.name, COUNT(*) AS total, SUM(i.overall_result = 'NG') AS ng
         FROM inspections i JOIN models m ON m.id = i.model_id JOIN inspectors ins ON ins.id = i.inspector_id
        WHERE ${sql}
        GROUP BY ins.id, ins.name
        ORDER BY total DESC
        LIMIT 50`, params),
  ]);

  const total = Number(sum.total) || 0;
  const ng = Number(sum.ng) || 0;
  const withRate = (r) => ({ ...r, total: Number(r.total), ng: Number(r.ng) || 0, ngRate: rate(Number(r.ng) || 0, Number(r.total)) });
  res.json({
    total, ng, ngRate: rate(ng, total),
    voided: Number(voided.n) || 0,
    edits: Number(edits.n) || 0,
    editedSheets: Number(edits.sheets) || 0,
    topNg: topNg.map(withRate),
    byMachine: byMachine.map(withRate),
    byInspector: byInspector.map(withRate),
  });
}));

router.get('/spc', wrap(async (req, res) => {
  const range = rangeOf(req.query);
  const { sql, params } = inspectionWhere(range);
  const [models] = await query(
    `SELECT m.id, m.item_no, d.name AS division_name, COUNT(*) AS n
       FROM inspections i JOIN models m ON m.id = i.model_id JOIN divisions d ON d.id = m.division_id
      WHERE ${sql}
      GROUP BY m.id, m.item_no, d.name
      ORDER BY n DESC
      LIMIT ${SPC_MODEL_LIMIT + 1}`, params);
  const truncated = models.length > SPC_MODEL_LIMIT;
  const picked = models.slice(0, SPC_MODEL_LIMIT);

  // ขอบเขตเดียวกับรายงานที่ไม่กรองเครื่อง (baseline ชุดรวม) · ทีละ 4 item ไม่ให้ pool ตัน
  const filter = filterFrom({ from: range.from, to: range.to });
  const analysed = [];
  for (let k = 0; k < picked.length; k += 4) {
    const chunk = picked.slice(k, k + 4);
    const out = await Promise.all(chunk.map((m) => analyzeModel(m.id, filter)));
    chunk.forEach((m, j) => analysed.push({ model: m, charts: out[j].charts }));
  }

  // Event Log ที่บันทึกแล้ว — key = จุด × ใบ × กราฟ (UNIQUE ของ ocs_events)
  const cpIds = analysed.flatMap((a) => a.charts.filter((c) => c.mode !== 'attribute').map((c) => c.checkpoint.id));
  const recorded = new Set();
  if (cpIds.length) {
    const [ev] = await query(
      'SELECT checkpoint_id, inspection_id, chart FROM ocs_events WHERE checkpoint_id IN (?)', [cpIds]);
    for (const e of ev) recorded.add(`${e.checkpoint_id}:${e.inspection_id}:${e.chart}`);
  }

  const points = [];
  for (const { model, charts } of analysed) {
    for (const c of charts) {
      if (c.mode === 'attribute' || !c.points?.length) continue;
      const violations = c.violations ?? [];
      const unrecorded = violations.filter((v) => {
        const insp = c.points[v.index]?.inspectionId;
        return !recorded.has(`${c.checkpoint.id}:${insp}:${v.chart}`);
      }).length;
      const cpk = c.capability?.cpk ?? null;
      const minCpk = c.capabilityTarget?.minCpk ?? null;
      points.push({
        model_id: model.id,
        item_no: model.item_no,
        division_name: model.division_name,
        checkpoint_id: c.checkpoint.id,
        checkpoint_name: c.checkpoint.name,
        critical: Boolean(c.checkpoint.is_critical),
        subgroups: c.points.length,
        provisional: Boolean(c.limits?.provisional),
        cpk,
        minCpk,
        violations: violations.length,
        unrecorded,
      });
    }
  }

  const belowTarget = (p) => p.cpk !== null && p.minCpk !== null && p.cpk < p.minCpk;
  const attention = points
    .filter((p) => p.unrecorded > 0 || belowTarget(p))
    .sort((a, b) => (b.unrecorded - a.unrecorded) || ((a.cpk ?? Infinity) - (b.cpk ?? Infinity)))
    .slice(0, TOP_N);

  res.json({
    models: picked.length,
    truncated,
    points: points.length,
    withViolations: points.filter((p) => p.violations > 0).length,
    violations: points.reduce((s, p) => s + p.violations, 0),
    unrecorded: points.reduce((s, p) => s + p.unrecorded, 0),
    belowTarget: points.filter(belowTarget).length,
    belowOne: points.filter((p) => p.cpk !== null && p.cpk < 1).length,
    noCpk: points.filter((p) => p.cpk === null).length,
    attention,
  });
}));

router.get('/jobs', wrap(async (req, res) => {
  const range = rangeOf(req.query);
  const divSql = range.divisionId ? ' AND m.division_id = ?' : '';
  const [jobs] = await query(
    `SELECT j.id, j.category_id, c.name AS category_name, c.flow AS category_flow,
            j.status, j.result, j.round_no, j.opened_at, j.closed_at, j.mo_no,
            m.id AS model_id, m.item_no, mc.id AS machine_id, mc.code AS machine_code,
            COALESCE(oi.name, ou.display_name) AS opened_by_name
       FROM check_jobs j
       JOIN check_categories c ON c.id = j.category_id
       JOIN models m ON m.id = j.model_id
       JOIN machines mc ON mc.id = j.machine_id
       LEFT JOIN users ou ON ou.id = j.opened_by
       LEFT JOIN inspectors oi ON oi.id = ou.inspector_id
      WHERE j.opened_at >= ? AND j.opened_at < DATE_ADD(?, INTERVAL 1 DAY)${divSql}
      ORDER BY j.opened_at DESC, j.id DESC
      LIMIT ${JOB_LIMIT + 1}`,
    [range.from, range.to, ...(range.divisionId ? [range.divisionId] : [])]);
  const truncated = jobs.length > JOB_LIMIT;
  const list = jobs.slice(0, JOB_LIMIT);

  let events = [];
  if (list.length) {
    [events] = await query(
      `SELECT id, job_id, round_no, action, user_id, user_name, at
         FROM check_job_events WHERE job_id IN (?)
        ORDER BY job_id, at ASC, id ASC`, [list.map((j) => j.id)]);
  }
  res.json({ jobs: list, events, truncated });
}));

module.exports = router;
