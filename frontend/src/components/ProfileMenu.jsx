import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Avatar from './Avatar';
import Icon from './Icon';

/**
 * Profile icon + dropdown (My Profile, Personal Information, Change Password, Logout).
 * `base` is the role's route prefix: '/traveller' or '/manager'.
 */
export default function ProfileMenu({ base, myProfilePath }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const shown = user.displayName || user.name.split(' ')[0];
  const items = [
    [myProfilePath || `${base}/profile`, 'profile', 'My Profile'],
    [`${base}/personal-info`, 'user', 'Personal Information'],
    [`${base}/change-password`, 'lock', 'Change Password'],
  ];

  return (
    <div className="profile-menu" ref={ref}>
      <button type="button" className="profile-trigger" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Avatar src={user.avatarUrl} name={user.name} size={32} />
        <span className="profile-name">{shown}</span>
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="profile-dropdown" role="menu">
          <div className="profile-head">
            <Avatar src={user.avatarUrl} name={user.name} size={40} />
            <div style={{ minWidth: 0 }}>
              <div className="profile-head-name">{user.name}</div>
              <div className="profile-head-email">{user.email}</div>
            </div>
          </div>
          {items.map(([to, icon, label]) => (
            <Link key={label} to={to} role="menuitem" onClick={() => setOpen(false)}><span aria-hidden="true"><Icon name={icon} /></span>{label}</Link>
          ))}
          <button type="button" role="menuitem" className="danger" onClick={() => { setOpen(false); logout(); navigate('/login'); }}>
            <span aria-hidden="true"><Icon name="logout" /></span>Logout
          </button>
        </div>
      )}
    </div>
  );
}
