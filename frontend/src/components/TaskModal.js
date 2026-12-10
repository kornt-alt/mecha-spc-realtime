// modal งานรอทำ (กลางจอ ทุกหน้า) — ตารางงาน Set up / Last Piece ที่รอคนนี้ทำ แยกหมวด เรียงตาม priority
// mount ที่ SiteHeader (มีทุกหน้า + มี session) · กฎเลือกงาน/priority อยู่ที่ utils/jobPriority.js ที่เดียว
//
// เด้งเอง 2 กรณี:
//   1. หลัง login ถ้ามีงาน — ครั้งเดียวต่อ token (จำใน sessionStorage · รีเฟรชไม่เด้งซ้ำ)
//   2. มี event ที่ต้องทำของ role นี้ (eventNotice) — ไม่เด้งให้คนที่กดเอง
// ⚠️ animation={false} ตามกฎของ AppDialog · ห้ามใช้ <Alert> ในกล่อง (role="alert")
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, Modal, Table } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { apiCall } from '../utils/api';
import { hasRole } from '../utils/auth';
import { on } from '../utils/socket';
import { fmtDuration } from '../utils/jobTimeline';
import { dwgOf, eventNotice, groupByCategory, myTasks, PRIORITY, statusInfo, URGENT_WAIT_MIN } from '../utils/jobPriority';
import useNow from '../utils/useNow';

const SEEN_KEY = 'spc.taskModalSeen';
const readSeen = () => { try { return sessionStorage.getItem(SEEN_KEY); } catch { return null; } };
const writeSeen = (v) => { try { sessionStorage.setItem(SEEN_KEY, v); } catch { /* ไม่จำก็แค่เด้งซ้ำตอนรีเฟรช */ } };

// โหลดงานที่ยังเปิดทั้งหมด (ทุกหมวด) แล้วเลือกของคนนี้ · ไม่ได้ login เป็น PD/QC = ไม่ยิง · ล้ม = เงียบ (ไม่มีสิทธิ์เมนู setup ก็ 403 เงียบ)
export const useMyTasks = (session) => {
  const active = hasRole(session, 'PD', 'QC');
  const [jobs, setJobs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const reqRef = useRef(0);
  const load = useCallback(async () => {
    const req = ++reqRef.current;
    if (!active) { setJobs([]); setLoaded(false); return; }
    try {
      const rows = await apiCall('/check-jobs');
      if (req === reqRef.current) { setJobs(Array.isArray(rows) ? rows : []); setLoaded(true); }
    } catch {
      if (req === reqRef.current) { setJobs([]); setLoaded(true); }
    }
  }, [active]);
  useEffect(() => { load(); }, [load, session?.token]);
  return { jobs, loaded, reload: load };
};

const TaskModal = ({ session, show, onShow, onHide, onCount }) => {
  const navigate = useNavigate();
  const now = useNow();
  const user = session?.user;
  const { jobs, loaded, reload } = useMyTasks(session);
  const [notice, setNotice] = useState(null); // { text, tone, jobId }

  const tasks = useMemo(() => myTasks(jobs, user, now), [jobs, user, now]);
  const groups = useMemo(() => groupByCategory(tasks), [tasks]);

  useEffect(() => { onCount?.(tasks.length); }, [tasks.length, onCount]);

  // 1. หลัง login — ครั้งเดียวต่อ token
  useEffect(() => {
    const token = session?.token;
    if (!token || !loaded || tasks.length === 0 || readSeen() === token) return;
    writeSeen(token);
    setNotice(null);
    onShow();
  }, [session?.token, loaded, tasks.length, onShow]);

  // 2. event ใหม่ที่ต้องทำของ role นี้ — โหลดใหม่แล้วเด้ง
  useEffect(() => on('check_job_updated', (e) => {
    reload();
    if (!user || Number(e?.userId) === Number(user.id)) return;
    const n = eventNotice(e, user);
    if (!n) return;
    setNotice({ ...n, jobId: Number(e.id) });
    onShow();
  }), [reload, user, onShow]);

  const open = (t) => {
    onHide();
    navigate(`/setup?cat=${t.category_id}&job=${t.id}`);
  };

  return (
    <Modal show={show} onHide={onHide} centered size="lg" animation={false} className="task-modal">
      <Modal.Header closeButton>
        <Modal.Title>งานรอคุณ <Badge bg={tasks.length ? 'danger' : 'secondary'} pill>{tasks.length}</Badge></Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {notice && <div className={`form-note form-note--${notice.tone} mb-3`}>{notice.text}</div>}
        {tasks.length === 0 ? (
          <div className="text-muted text-center py-3">ไม่มีงานรอ</div>
        ) : (
          <div className="mc-freeze" style={{ maxHeight: '60vh' }}>
            <Table bordered hover size="sm" className="mb-0 text-nowrap task-modal__table">
              <thead>
                <tr><th>Priority</th><th>WOS</th><th>Item</th><th>Dwg No.</th><th>เครื่อง</th><th>สถานะ</th><th>รอมาแล้ว</th></tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <React.Fragment key={g.categoryId}>
                    <tr className="task-modal__group">
                      <th colSpan={7}>{g.categoryName} <span className="text-muted fw-normal">({g.tasks.length})</span></th>
                    </tr>
                    {g.tasks.map((t) => {
                      const p = PRIORITY[t.priority];
                      const st = statusInfo(t);
                      return (
                        <tr key={t.id} role="button" tabIndex={0}
                          className={notice?.jobId === Number(t.id) ? 'task-modal__row--new' : ''}
                          onClick={() => open(t)} onKeyDown={(ev) => { if (ev.key === 'Enter') open(t); }}>
                          <td><Badge bg={p.bg}>{p.label}</Badge></td>
                          <td>{t.mo_no}</td>
                          <td>{t.item_no}{t.item_name ? <span className="small text-muted ms-1">{t.item_name}</span> : null}</td>
                          <td>{dwgOf(t) || '—'}</td>
                          <td>{t.machine_code}</td>
                          <td><Badge bg={st.bg}>{st.label}</Badge></td>
                          <td className="num">{fmtDuration(t.waited_min)}</td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </Table>
          </div>
        )}
        <div className="small text-muted mt-2">
          ด่วน = ถูกตีกลับแล้วยังไม่รับงาน หรือรอ QC รับเกิน {URGENT_WAIT_MIN} นาที · สูง = รอ QC รับ / รับแล้วยังไม่เริ่มเช็ค · ปกติ = กำลังทำ · คลิกแถวเพื่อเปิดงาน
        </div>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-primary" onClick={() => { onHide(); navigate('/setup'); }}>ไปหน้า Set up / Last Piece</Button>
        <Button variant="secondary" autoFocus onClick={onHide}>ปิด</Button>
      </Modal.Footer>
    </Modal>
  );
};

export default TaskModal;
