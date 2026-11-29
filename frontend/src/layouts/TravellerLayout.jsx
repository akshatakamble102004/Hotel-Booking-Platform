import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import ProfileMenu from '../components/ProfileMenu';
import Icon from '../components/Icon';
import Footer from '../components/Footer';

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
    <div className="traveller-shell">
      <div className="traveller-bg" aria-hidden="true" />
      <header className="navbar">
        <div className="navbar-inner">
          <Link to="/traveller/dashboard" className="brand"><Icon name="hotel" /> StayWise</Link>
          <button type="button" className="btn secondary sm nav-toggle" onClick={() => setOpen((o) => !o)} aria-label="Menu"><Icon name="menu" /></button>
          <nav className={`nav-links ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
            {LINKS.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
          </nav>
          <ProfileMenu base="/traveller" />
        </div>
      </header>
      <main className="container page-enter" style={{ flex: 1, position: 'relative', zIndex: 1 }}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
