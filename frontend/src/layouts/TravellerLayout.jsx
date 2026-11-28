import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ChatWidget from '../components/ChatWidget';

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
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const hotelMatch = location.pathname.match(/^\/traveller\/hotels\/(\d+)/);

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <Link to="/traveller/dashboard" className="brand">🏨 StayWise</Link>
          <button type="button" className="btn secondary sm nav-toggle" onClick={() => setOpen((o) => !o)} aria-label="Menu">☰</button>
          <nav className={`nav-links ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
            {LINKS.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
          </nav>
          <div className="row" style={{ gap: '0.5rem' }}>
            <small>Hi, {user.name.split(' ')[0]}</small>
            <button type="button" className="btn secondary sm" onClick={() => { logout(); navigate('/login'); }}>Log out</button>
          </div>
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
      {location.pathname !== '/traveller/chat' && <ChatWidget hotelId={hotelMatch ? Number(hotelMatch[1]) : null} />}
    </>
  );
}
