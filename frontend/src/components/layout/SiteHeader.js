// components/layout/SiteHeader.js — header 2 ชั้นตามธีมมาตรฐาน (skill korn-ui-theme · ต้นแบบ ENG_MECHA2)
//
// ชั้นบน: โหมดสว่าง/มืด · ผู้ใช้ + บทบาท · ออกจากระบบ · ยังไม่ login = ปุ่ม "เข้าสู่ระบบ" เปิดกล่อง LoginForm (Korn สั่ง 2026-12-10
//   — modal งานรอทำเด้งเฉพาะคนที่ login จึงต้องเข้าได้จากทุกหน้า ไม่ใช่แค่ Master / Set up) · login แล้วอยู่หน้าเดิม
// ชั้นหลัก: โลโก้ + เมนูกลุ่ม "ตรวจ" / "วิเคราะห์" / "ตั้งค่า Master"
// เลื่อนลง → mc-header--compact (แถบบนพับ) · ต้องอยู่ใน <Router>
//
// ⚠️ เมนูพา ?model= ที่กำลังดูข้ามหน้าไปด้วย (ไม่มีใน URL = รุ่นของสถานีที่เครื่องนี้จำไว้) — ของเดิมก่อนธีมใหม่ก็ทำแบบนี้
// ⚠️ เมนูซ่อนตามสิทธิ์ที่ ADMIN ตั้ง (useMenuAccess) เฉพาะคนที่ login แล้ว — ยังไม่ login ต้องเห็นทุกเมนู เพราะกล่อง login อยู่ที่หน้านั้น
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Navbar, Nav, Container, NavDropdown, Modal } from 'react-bootstrap';

import BrandLogo from './BrandLogo';
import ThemeToggle from './ThemeToggle';
import Icon from './Icon';
import { hasRole, logout, rolesOf } from '../../utils/auth';
import useSession from '../../utils/useSession';
import { readStation } from '../../utils/station';
import { modelHref } from '../../utils/useModelParam';
import useMenuAccess, { MENU, MASTER_KEYS } from '../../utils/useMenuAccess';
import TaskModal from '../TaskModal';
import { LoginForm } from '../RequireLogin';

// ⚠️ เกณฑ์ย่อ/คลายต่างกัน (hysteresis) — แถบบนพับแล้วหน้าเตี้ยลง ถ้าใช้เกณฑ์เดียว scroll ที่ขยับตามจะสลับไปมาจนกระพริบ
const COMPACT_AT = 80;
const EXPAND_AT = 10;

const useCompactOnScroll = () => {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        setCompact((c) => (c ? y > EXPAND_AT : y > COMPACT_AT));
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  return compact;
};

const Count = ({ n, title }) => (n > 0 ? <span className="mc-topbar__badge mc-nav__badge" title={title}>{n}</span> : null);

const MenuItem = ({ to, title, desc, active, badge }) => (
  <NavDropdown.Item as={Link} to={to} active={active}>
    <span className="mc-dd-title">{title}</span>{badge}
    {desc && <small>{desc}</small>}
  </NavDropdown.Item>
);

const ROLE_LABEL = { ADMIN: 'Admin', PD: 'PD', QC: 'QC' };

const SiteHeader = () => {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const compact = useCompactOnScroll();
  const session = useSession();
  // งานรอทำ — ตัวเลขบนเมนู = จำนวนแถวใน modal (utils/jobPriority.js ที่เดียว)
  const [setupCount, setSetupCount] = useState(0);
  const [taskOpen, setTaskOpen] = useState(false);
  const openTasks = useCallback(() => setTaskOpen(true), []);
  const closeTasks = useCallback(() => setTaskOpen(false), []);
  const [loginOpen, setLoginOpen] = useState(false);
  const closeLogin = useCallback(() => setLoginOpen(false), []);
  const isWorker = hasRole(session, 'PD', 'QC');
  const modelId = params.get('model') || readStation().modelId;
  const user = session?.user;
  const roles = rolesOf(session);
  // เมนูตามสิทธิ์ที่ ADMIN ตั้ง · ยังไม่ login = เห็นทุกเมนู (กล่อง login อยู่ที่หน้านั้น ซ่อนไว้ = หาทางเข้าไม่เจอ)
  const access = useMenuAccess();
  const see = (keys) => !session || !access.loaded || access.can(keys);
  const showMaster = see(MASTER_KEYS);

  const inspectActive = ['/', '/inspect', '/setup'].includes(pathname);
  const analyseActive = ['/dashboard', '/sc', '/report'].includes(pathname);
  const setupBadge = <Count n={setupCount} title="งาน Set up ที่รอคุณ" />;

  return (
    <header className={`mc-header${compact ? ' mc-header--compact' : ''}`}>
      {isWorker && (
        <TaskModal session={session} show={taskOpen} onShow={openTasks} onHide={closeTasks} onCount={setSetupCount} />
      )}
      <div className="mc-topbar">
        <Container fluid className="mc-bar-container">
          <ThemeToggle />
          {user && (
            <>
              <span className="mc-topbar__user">
                <Icon name="user" size={14} /> {user.display_name || user.username}
                {roles.map((r) => <span key={r} className="mc-topbar__role">{ROLE_LABEL[r] ?? r}</span>)}
              </span>
              {isWorker && (
                <button type="button" onClick={openTasks} title="งาน Set up / Last Piece ที่รอคุณ">
                  <Icon name="clipboard" size={14} /> งานรอ{setupCount > 0 && <span className="mc-topbar__badge">{setupCount}</span>}
                </button>
              )}
              <button type="button" onClick={logout}><Icon name="logout" size={14} /> ออกจากระบบ</button>
            </>
          )}
          {!user && (
            <button type="button" onClick={() => setLoginOpen(true)}><Icon name="login" size={14} /> เข้าสู่ระบบ</button>
          )}
        </Container>
      </div>
      {/* animation={false} ตามกฎ AppDialog · session เกิดแล้ว (!user เป็นเท็จ) กล่องปิดเอง */}
      <Modal show={loginOpen && !user} onHide={closeLogin} animation={false} centered size="sm">
        <Modal.Header closeButton>
          <Modal.Title as="h2" className="fs-5">เข้าสู่ระบบ</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <LoginForm idPrefix="login-header" onDone={closeLogin} />
        </Modal.Body>
      </Modal>

      <div className="mc-mainbar">
        <Navbar expand="lg">
          <Container fluid className="mc-bar-container">
            <Navbar.Brand as={Link} to="/" className="mc-brand">
              <BrandLogo />
              <span className="mc-brand__text">
                <span className="mc-brand__title">Mecha QC Inspection</span>
                <span className="mc-brand__sub">ใบตรวจ · Control chart · Set up</span>
              </span>
            </Navbar.Brand>
            <Navbar.Toggle aria-controls="mc-main-nav" />
            <Navbar.Collapse id="mc-main-nav">
              <Nav className="ms-auto mc-nav">
                <NavDropdown
                  id="mc-nav-inspect"
                  align="end"
                  className={inspectActive ? 'mc-active' : ''}
                  title={<>ตรวจ{setupBadge}</>}
                >
                  <MenuItem to="/" title="เลือกหมวดที่จะตรวจ" desc="Inspection Record · Set up · Last Piece" active={pathname === '/'} />
                  {see(MENU.inspect) && (
                    <MenuItem to={modelHref('/inspect', modelId)} title="Inspection Record" desc="Regular time — สแกน MO แล้วกรอกค่าวัด" active={pathname === '/inspect'} />
                  )}
                  {see(MENU.setup) && (
                    <MenuItem to="/setup" title="Set up / Last Piece" desc="งานตรวจส่งต่อ PD → QC" active={pathname === '/setup'} badge={setupBadge} />
                  )}
                </NavDropdown>
                {see([MENU.dashboard, MENU.sc, MENU.report]) && (
                  <NavDropdown id="mc-nav-analyse" align="end" title="วิเคราะห์" className={analyseActive ? 'mc-active' : ''}>
                    {see(MENU.dashboard) && <MenuItem to={modelHref('/dashboard', modelId)} title="Dashboard" desc="สถานะทุกจุดตรวจของ item" active={pathname === '/dashboard'} />}
                    {see(MENU.sc) && <MenuItem to={modelHref('/sc', modelId)} title="SC Chart" desc="ฟอร์ม SC ราย 1 จุด × เดือน + Event Log" active={pathname === '/sc'} />}
                    {see(MENU.report) && <MenuItem to={modelHref('/report', modelId)} title="รายงาน" desc="สรุป Cp/Cpk · ตาราง Input · Excel" active={pathname === '/report'} />}
                  </NavDropdown>
                )}
                {showMaster && (
                  <Nav.Link as={Link} to="/master" className={pathname === '/master' ? 'mc-active' : ''}>ตั้งค่า Master</Nav.Link>
                )}
              </Nav>
            </Navbar.Collapse>
          </Container>
        </Navbar>
      </div>
    </header>
  );
};

export default SiteHeader;
