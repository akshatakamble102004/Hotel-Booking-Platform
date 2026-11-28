import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProfileMenu from '../components/ProfileMenu';

const MANAGER_NAV = [
  { section: 'Overview' },
  ['/manager/dashboard', '📊', 'Dashboard'],
  ['/manager/analytics', '📈', 'Analytics'],
  ['/manager/growth', '🗺️', 'Neighbourhood growth'],
  { section: 'Property' },
  ['/manager/hotels', '🏨', 'Hotels'],
  ['/manager/rooms', '🛏️', 'Rooms & pricing'],
  ['/manager/bookings', '📅', 'Bookings'],
  { section: 'Operations' },
  ['/manager/restaurant-inventory', '🍽️', 'Restaurant inventory'],
  { section: 'Account' },
  ['/manager/kyc', '🪪', 'KYC status'],
  ['/manager/personal-info', '👤', 'Personal information'],
];
// Before KYC approval every module is listed but locked (the router and the API refuse them too),
// so a new manager can see what unlocks after an administrator approves the documents.
const PENDING_NAV = [
  { section: 'Account' },
  ['/manager/kyc', '🪪', 'KYC verification'],
  ['/manager/personal-info', '👤', 'Personal information'],
  ...MANAGER_NAV.slice(0, MANAGER_NAV.findIndex((item) => item.section === 'Account'))
    .map((item) => (item.section ? item : [...item, true])), // 4th element = locked
];
const ADMIN_NAV = [
  { section: 'Overview' },
  ['/admin/dashboard', '📊', 'Dashboard & analytics'],
  { section: 'People' },
  ['/admin/users', '👥', 'Users & managers'],
  ['/admin/kyc', '🪪', 'KYC requests'],
  { section: 'Platform' },
  ['/admin/hotels', '🏨', 'Hotels & listings'],
  ['/admin/bookings', '📅', 'Bookings'],
  ['/admin/activity', '🧾', 'Activity log'],
];

/** Sidebar layout shared by the manager and admin portals. */
export default function PortalLayout({ variant }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const nav = variant === 'admin' ? ADMIN_NAV : user.managerStatus === 'APPROVED' ? MANAGER_NAV : PENDING_NAV;

  return (
    <div className="portal">
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <Link to="/" className="brand">🏨 StayWise <small style={{ color: '#c9a96e', fontWeight: 500 }}>{variant === 'admin' ? 'Admin' : 'Manager'}</small></Link>
        {nav.map((item) => (item.section
          ? <div key={item.section} className="section">{item.section}</div>
          : item[3]
            ? <span key={item[0]} className="locked" title="Unlocks after your KYC is approved by an administrator" aria-disabled="true"><span>{item[1]}</span>{item[2]}<span className="lock">🔒</span></span>
            : <NavLink key={item[0]} to={item[0]}><span>{item[1]}</span>{item[2]}</NavLink>))}
        <div className="footer">
          <div style={{ color: 'white', fontWeight: 600 }}>{user.name}</div>
          <div style={{ fontSize: '0.78rem', marginBottom: '0.5rem' }}>{user.email}</div>
          <button type="button" className="btn secondary sm" onClick={() => { logout(); navigate('/login'); }}>Log out</button>
        </div>
      </aside>
      <div className="portal-main">
        <div className="portal-top">
          <button type="button" className="btn secondary sm portal-menu" onClick={() => setOpen((o) => !o)} aria-label="Menu">☰</button>
          <span className="muted">{variant === 'admin' ? 'Administrator portal' : 'Hotel manager portal'}</span>
          {variant !== 'admin' && (
            <div className="row" style={{ gap: '0.75rem' }}>
              <span className={`badge ${user.managerStatus === 'APPROVED' ? 'green' : user.managerStatus === 'REJECTED' ? 'red' : 'amber'}`}>
                KYC {user.managerStatus}
              </span>
              <ProfileMenu base="/manager" />
            </div>
          )}
        </div>
        <main className="container"><Outlet /></main>
      </div>
    </div>
  );
}
