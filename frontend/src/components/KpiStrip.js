// components/KpiStrip.js — แถบ KPI ของ ADMIN บนหน้าแรก (Korn สั่ง 2026-12-10)
//
// 3 กลุ่ม โหลดแยกกันพร้อมกัน (GET /kpi/jobs · /kpi/inspections · /kpi/spc — backend/routes/kpi.js):
//   งาน Set up / Last Piece (เวลาคิดที่ utils/kpiStats.js → jobTimeline ที่เดียว) · ใบตรวจ Regular time · SPC / Capability
// ช่วงตั้งต้น = เดือนนี้ (เวลาไทย) แบบหน้ารายงาน · ช่วงไม่ครบ/กลับด้าน = ไม่โหลด (ห้ามส่งไปครึ่งเดียว)
// ไม่ฟัง socket โดยตั้งใจ (KPI ไม่ต้องสด · ปุ่มรีเฟรชแทน) · loader มี reqRef กัน response เก่าทับ
// สี: แดง = NG / Cpk < 1 · เหลือง = OCS / ต่ำกว่าเกณฑ์ (แกนสีของทั้งระบบ) · เขียว = ผ่าน
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Table } from 'react-bootstrap';

import { apiCall } from '../utils/api';
import { fmtDuration, SEGMENTS } from '../utils/jobTimeline';
import { summarizeJobs } from '../utils/kpiStats';
import { capTone } from '../utils/capability';
import { scHref } from '../utils/useModelParam';
import DateInput from './DateInput';
import SearchSelect from './SearchSelect';

const thisMonth = () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
  return { from: `${today.slice(0, 8)}01`, to: today, division: '' };
};

const pct = (v) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);
const num = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—');

const Card = ({ label, value, sub, tone = '' }) => (
  <div className={`kpi-card ${tone}`}>
    <div className="kpi-card__label">{label}</div>
    <div className="kpi-card__value num">{value}</div>
    {sub && <div className="kpi-card__sub">{sub}</div>}
  </div>
);

const Group = ({ title, state, children, note }) => (
  <section className="kpi-group">
    <h3 className="kpi-group__title">{title}{note && <small className="kpi-group__note">{note}</small>}</h3>
    {state.error ? <div className="form-note form-note--danger">{state.error}</div>
      : !state.data ? <div className="text-muted small">กำลังโหลด…</div>
        : <div className="kpi-grid">{children}</div>}
  </section>
);

// โหลด 1 เส้น · reqRef ต่อเส้น — เปลี่ยนช่วงเร็ว ๆ แล้วผลเก่าห้ามทับ
const useKpi = (path, qs, tick) => {
  const [state, setState] = useState({ data: null, error: null });
  const reqRef = useRef(0);
  useEffect(() => {
    if (!qs) { setState({ data: null, error: 'เลือกช่วงวันที่ให้ครบ (วันเริ่มไม่หลังวันสิ้นสุด)' }); return; }
    const req = ++reqRef.current;
    setState({ data: null, error: null });
    apiCall(`/kpi/${path}?${qs}`)
      .then((data) => { if (req === reqRef.current) setState({ data, error: null }); })
      .catch((err) => { if (req === reqRef.current) setState({ data: null, error: err.message }); });
  }, [path, qs, tick]);
  return state;
};

const KpiStrip = ({ divisions = [] }) => {
  const [filter, setFilter] = useState(thisMonth);
  const [tick, setTick] = useState(0);
  const [detail, setDetail] = useState(false);
  const pick = (key) => (value) => setFilter((f) => ({ ...f, [key]: value }));

  const qs = useMemo(() => {
    if (!filter.from || !filter.to || filter.from > filter.to) return null;
    const q = new URLSearchParams({ from: filter.from, to: filter.to });
    if (filter.division) q.set('division_id', filter.division);
    return q.toString();
  }, [filter]);

  const jobsRaw = useKpi('jobs', qs, tick);
  const insp = useKpi('inspections', qs, tick);
  const spc = useKpi('spc', qs, tick);
  const jobs = useMemo(
    () => (jobsRaw.data ? { data: summarizeJobs(jobsRaw.data.jobs, jobsRaw.data.events), error: null } : jobsRaw),
    [jobsRaw],
  );
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const divOptions = [{ value: '', label: 'ทั้งหมด' }, ...divisions.map((d) => ({ value: String(d.id), label: d.name }))];
  const j = jobs.data;
  const i = insp.data;
  const s = spc.data;
  const segAvg = (key) => j?.segments.find((x) => x.key === key)?.avg ?? null;

  return (
    <div className="kpi">
      <div className="kpi__head">
        <h2 className="kpi__title">KPI <small>เฉพาะ Admin</small></h2>
        <div className="kpi__filters">
          <DateInput size="sm" value={filter.from} onChange={pick('from')} aria-label="จากวันที่" />
          <span className="text-muted">ถึง</span>
          <DateInput size="sm" value={filter.to} onChange={pick('to')} aria-label="ถึงวันที่" />
          <div className="kpi__division">
            <SearchSelect id="kpi-division" value={filter.division} options={divOptions} onChange={pick('division')} placeholder="Division" />
          </div>
          <Button size="sm" variant="outline-primary" onClick={() => setFilter(thisMonth())}>เดือนนี้</Button>
          <Button size="sm" variant="outline-secondary" onClick={refresh}>รีเฟรช</Button>
        </div>
      </div>

      <Group title="งาน Set up / Last Piece" state={jobs}
        note={jobsRaw.data?.truncated ? 'แสดง 2,000 งานล่าสุด — แคบช่วงลง' : 'เฉลี่ยจากงานที่ปิดแล้ว'}>
        {j && (
          <>
            <Card label="งานในช่วง" value={j.total} sub={`ผ่าน ${j.passed} · ยกเลิก ${j.cancelled} · ค้าง ${j.open}`} />
            <Card label="ผ่านรอบแรก" value={pct(j.firstPassRate)} sub={`ตีกลับรวม ${j.rejects} ครั้ง`}
              tone={j.firstPassRate !== null && j.firstPassRate < 0.8 ? 'kpi-card--amber' : 'kpi-card--green'} />
            <Card label="Lead time เฉลี่ย" value={fmtDuration(j.leadAvg)} sub="เปิดงาน → ผ่าน" />
            <Card label={SEGMENTS.adjust.label} value={fmtDuration(segAvg('adjust'))} sub={`PD เช็ค ${fmtDuration(segAvg('pd_check'))}`} />
            <Card label={SEGMENTS.wait_qc.label} value={fmtDuration(segAvg('wait_qc'))} sub={`QC เช็ค ${fmtDuration(segAvg('qc_check'))}`} />
            <Card label={SEGMENTS.wait_pd.label} value={fmtDuration(segAvg('wait_pd'))} sub="QC ตีกลับ → PD กดรับ" />
          </>
        )}
      </Group>

      <Group title="ใบตรวจ Regular time" state={insp}>
        {i && (
          <>
            <Card label="ใบตรวจ" value={i.total} sub={`ยกเลิก ${i.voided} ใบ`} />
            <Card label="ใบที่มี NG" value={i.ng} sub={`อัตรา ${pct(i.ngRate)}`} tone={i.ng > 0 ? 'kpi-card--red' : 'kpi-card--green'} />
            <Card label="แก้ค่าในใบเดิม" value={i.edits} sub={`${i.editedSheets} ใบ`} tone={i.edits > 0 ? 'kpi-card--amber' : ''} />
            <Card label="จุดที่ NG บ่อยสุด" value={i.topNg[0] ? i.topNg[0].ng : '—'}
              sub={i.topNg[0] ? `${i.topNg[0].item_no} · ${i.topNg[0].checkpoint_name}` : 'ไม่มี NG'} tone={i.topNg[0] ? 'kpi-card--red' : ''} />
          </>
        )}
      </Group>

      <Group title="SPC / Capability" state={spc}
        note={s?.truncated ? `วิเคราะห์ ${s.models} item แรก — แคบช่วงหรือเลือก Division` : (s ? `${s.models} item · ${s.points} จุด` : null)}>
        {s && (
          <>
            <Card label="จุดที่ผิดกฎ OCS" value={s.withViolations} sub={`${s.violations} ครั้ง`} tone={s.withViolations ? 'kpi-card--amber' : 'kpi-card--green'} />
            <Card label="ยังไม่บันทึก Event Log" value={s.unrecorded} sub="สาเหตุ + มาตรการแก้ไข" tone={s.unrecorded ? 'kpi-card--amber' : 'kpi-card--green'} />
            <Card label="Cpk ต่ำกว่าเกณฑ์" value={s.belowTarget} sub={`ข้อมูลไม่พอคิด ${s.noCpk} จุด`} tone={s.belowTarget ? 'kpi-card--amber' : 'kpi-card--green'} />
            <Card label="Cpk < 1.00" value={s.belowOne} sub="ของเสียออกแน่ ๆ" tone={s.belowOne ? 'kpi-card--red' : 'kpi-card--green'} />
          </>
        )}
      </Group>

      <div className="kpi__more">
        <Button size="sm" variant="link" onClick={() => setDetail((d) => !d)} aria-expanded={detail}>
          {detail ? '▴ ซ่อนรายละเอียด' : '▾ ดูรายละเอียด — จุดที่ต้องดู · รายคน · รายเครื่อง'}
        </Button>
      </div>

      {detail && (
        <div className="kpi-detail">
          {s?.attention?.length > 0 && (
            <div className="kpi-detail__block">
              <h4>จุดที่ต้องดู (SPC)</h4>
              <Table size="sm" className="mb-0">
                <thead><tr><th>Item</th><th>จุดตรวจ</th><th className="text-end">Cpk</th><th className="text-end">เกณฑ์</th><th className="text-end">ผิดกฎ</th><th className="text-end">ยังไม่บันทึก</th></tr></thead>
                <tbody>
                  {s.attention.map((p) => (
                    <tr key={p.checkpoint_id}>
                      <td>{p.item_no} <small className="text-muted">{p.division_name}</small></td>
                      <td><Link to={scHref({ modelId: p.model_id, checkpointId: p.checkpoint_id, month: filter.to.slice(0, 7) })}>{p.checkpoint_name}</Link>{p.provisional && <small className="text-muted"> (provisional)</small>}</td>
                      <td className={`text-end num kpi-tone--${capTone(p.cpk, p.minCpk)}`}>{num(p.cpk)}</td>
                      <td className="text-end num">{num(p.minCpk)}</td>
                      <td className="text-end num">{p.violations}</td>
                      <td className={`text-end num${p.unrecorded ? ' kpi-tone--below' : ''}`}>{p.unrecorded}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          {i?.topNg?.length > 0 && (
            <div className="kpi-detail__block">
              <h4>จุดที่ NG บ่อย (Regular time)</h4>
              <Table size="sm" className="mb-0">
                <thead><tr><th>Item</th><th>จุดตรวจ</th><th className="text-end">NG / ชิ้น</th><th className="text-end">อัตรา</th></tr></thead>
                <tbody>
                  {i.topNg.map((p) => (
                    <tr key={p.checkpoint_id}>
                      <td>{p.item_no} <small className="text-muted">{p.division_name}</small></td>
                      <td>{p.checkpoint_name}</td>
                      <td className="text-end num">{p.ng} / {p.total}</td>
                      <td className="text-end num kpi-tone--poor">{pct(p.ngRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          {j && (j.byPd.length > 0 || j.byQc.length > 0) && (
            <div className="kpi-detail__block">
              <h4>รายคน — งาน Set up</h4>
              <Table size="sm" className="mb-0">
                <thead><tr><th>PD</th><th className="text-end">รอบ</th><th className="text-end">Adjust เฉลี่ย</th><th className="text-end">เช็คเฉลี่ย</th></tr></thead>
                <tbody>
                  {j.byPd.map((p) => (
                    <tr key={p.name}><td>{p.name}</td><td className="text-end num">{p.rounds}</td><td className="text-end">{fmtDuration(p.adjustAvg)}</td><td className="text-end">{fmtDuration(p.pdCheckAvg)}</td></tr>
                  ))}
                  {/* ตารางมี thead ได้ตัวเดียว — หัวของ QC เป็นแถวใน tbody */}
                  <tr className="kpi-subhead"><th>QC</th><th className="text-end">ครั้งที่เช็ค</th><th className="text-end">เช็คเฉลี่ย</th><th className="text-end">ตีกลับ</th></tr>
                  {j.byQc.map((q) => (
                    <tr key={q.name}><td>{q.name}</td><td className="text-end num">{q.checks}</td><td className="text-end">{fmtDuration(q.qcCheckAvg)}</td><td className="text-end num">{q.rejects}</td></tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          {(j?.byMachine?.length > 0 || i?.byMachine?.length > 0) && (
            <div className="kpi-detail__block">
              <h4>รายเครื่อง</h4>
              <Table size="sm" className="mb-0">
                <thead><tr><th>เครื่อง</th><th className="text-end">งาน Set up</th><th className="text-end">ผ่านรอบแรก</th><th className="text-end">ตีกลับ</th><th className="text-end">ใบตรวจ</th><th className="text-end">ใบ NG</th></tr></thead>
                <tbody>
                  {[...new Set([...(j?.byMachine ?? []).map((m) => m.code), ...(i?.byMachine ?? []).map((m) => m.code)])].map((code) => {
                    const a = j?.byMachine.find((m) => m.code === code);
                    const b = i?.byMachine.find((m) => m.code === code);
                    return (
                      <tr key={code}>
                        <td>{code}</td>
                        <td className="text-end num">{a?.jobs ?? 0}</td>
                        <td className="text-end num">{pct(a?.firstPassRate ?? null)}</td>
                        <td className="text-end num">{a?.rejects ?? 0}</td>
                        <td className="text-end num">{b?.total ?? 0}</td>
                        <td className={`text-end num${b?.ng ? ' kpi-tone--poor' : ''}`}>{b ? `${b.ng} (${pct(b.ngRate)})` : 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          )}
          {i?.byInspector?.length > 0 && (
            <div className="kpi-detail__block">
              <h4>รายผู้ตรวจ — Regular time</h4>
              <Table size="sm" className="mb-0">
                <thead><tr><th>ผู้ตรวจ</th><th className="text-end">ใบตรวจ</th><th className="text-end">ใบ NG</th></tr></thead>
                <tbody>
                  {i.byInspector.map((p) => (
                    <tr key={p.id}><td>{p.name}</td><td className="text-end num">{p.total}</td><td className="text-end num">{p.ng} ({pct(p.ngRate)})</td></tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default KpiStrip;
