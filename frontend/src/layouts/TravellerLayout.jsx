import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import ProfileMenu from '../components/ProfileMenu';

const LINKS = [
  ['/traveller/dashboard', 'Home'],
  ['/traveller/hotels', 'Hotels'],
  ['/traveller/recommendations', 'For you'],
  ['/traveller/planner', 'Trip planner'],
  ['/traveller/bookings', 'My bookings'],
  ['/traveller/chat', 'Assistant'],
  ['/traveller/profile', 'Profile'],
];

export default function TravellerLayout() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <Link to="/traveller/dashboard" className="brand">🏨 StayWise</Link>
          <button type="button" className="btn secondary sm nav-toggle" onClick={() => setOpen((o) => !o)} aria-label="Menu">☰</button>
          <nav className={`nav-links ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
            {LINKS.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
          </nav>
          <ProfileMenu base="/traveller" />
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
      {/* The assistant is available from the "Assistant" page (/traveller/chat); no floating chat button is shown. */}
    </>
  );
}
