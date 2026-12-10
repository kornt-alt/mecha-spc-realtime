// backend/services/modelAnalysis.js — วิเคราะห์ทุกจุดตรวจของ 1 item (กราฟ + Cp/Cpk + กฎ OCS)
//
// แยกออกมาจาก GET /reports/model/:id ให้แถบ KPI (routes/kpi.js) ใช้ตัวเดียวกัน
// ⚠️ ห้าม copy loop นี้ไปที่อื่น — รายงาน / Dashboard / KPI ต้องได้เลขชุดเดียวกัน
//    (ถ้าคิดแยก วันหนึ่งสองหน้าไม่ตรงกันแล้วไม่มีใครรู้ว่าอันไหนถูก)
'use strict';

const {
  fetchModelRows, fetchModelCheckpoints, fetchModelBaselines, fetchModelTargets,
} = require('../db/queries');
const { targetFor } = require('./capabilityTarget');
const { analyze } = require('./spcStats');
const { baselineOf, pickBaseline, scopeOf } = require('./baseline');

// filter = รูปเดียวกับ filterFrom() ของ routes/charts.js · activeOnly = ตัดจุดที่ปิดใช้งาน
// คืน { checkpoints, targets, charts }
const analyzeModel = async (modelId, filter, { activeOnly = true } = {}) => {
  // ⚠️ baseline แยกรายเครื่อง — ขอบเขตต้องตรงกับตัวกรองที่ใช้ดึงค่าวัดเสมอ
  const scope = scopeOf(filter);
  const isRoutine = !filter.category_id || Number(filter.category_id) === 1;

  const [checkpoints, rowsByCheckpoint, baselinesByCheckpoint, targets] = await Promise.all([
    fetchModelCheckpoints(modelId, { activeOnly, category: filter.category_id }),
    fetchModelRows(modelId, filter),
    fetchModelBaselines(modelId),
    fetchModelTargets(modelId),
  ]);

  const charts = checkpoints.map((checkpoint) => {
    const rows = rowsByCheckpoint.get(checkpoint.id) ?? [];

    if (checkpoint.char_type === 'attribute') {
      const ngCount = rows.filter((r) => r.judgment === 'NG').length;
      return {
        checkpoint,
        mode: 'attribute',
        total: rows.length,
        ngCount,
        ngRate: rows.length ? ngCount / rows.length : null,
        points: [], limits: null, capability: null, violations: [],
        capabilityTarget: null,
      };
    }

    const baselineRows = baselinesByCheckpoint.get(checkpoint.id) ?? [];
    // หมวดอื่นที่ไม่ใช่ตรวจตามรอบ = provisional เสมอ (เหตุผลเดียวกับ routes/charts.js)
    const baseline = isRoutine ? baselineOf(pickBaseline(baselineRows, scope)) : null;

    const result = analyze(rows, { usl: checkpoint.usl, lsl: checkpoint.lsl, baseline, ruleSet: targets.ruleSet });
    const ngCount = rows.filter((r) => r.judgment === 'NG').length;

    return {
      checkpoint,
      baseline,
      baselines: baselineRows.map(baselineOf),
      ngCount,
      ngRate: rows.length ? ngCount / rows.length : null,
      capabilityTarget: targetFor(checkpoint, targets),
      ...result,
    };
  });

  return { checkpoints, targets, charts };
};

module.exports = { analyzeModel };
