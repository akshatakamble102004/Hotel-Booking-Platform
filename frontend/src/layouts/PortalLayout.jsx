import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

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
  ['/manager/inventory', '📦', 'Hotel inventory'],
  ['/manager/restaurant-inventory', '🍽️', 'Restaurant inventory'],
  { section: 'Account' },
  ['/manager/kyc', '🪪', 'KYC status'],
];
const PENDING_NAV = [{ section: 'Account' }, ['/manager/kyc', '🪪', 'KYC verification']];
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
        <Link to="/" className="brand">🏨 StayWise <small style={{ color: '#9fb6b8', fontWeight: 500 }}>{variant === 'admin' ? 'Admin' : 'Manager'}</small></Link>
        {nav.map((item) => (item.section
          ? <div key={item.section} className="section">{item.section}</div>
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
            <span className={`badge ${user.managerStatus === 'APPROVED' ? 'green' : user.managerStatus === 'REJECTED' ? 'red' : 'amber'}`}>
              KYC {user.managerStatus}
            </span>
          )}
        </div>
        <main className="container"><Outlet /></main>
      </div>
    </div>
  );
}
