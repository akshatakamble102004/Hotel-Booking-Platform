import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';

const STATUS = {
  APPROVED: ['green', 'Approved', 'Your KYC is approved. All manager features are unlocked.'],
  PENDING: ['amber', 'Pending', 'Submit or wait for review of your KYC documents. Manager features unlock after administrator approval.'],
  REJECTED: ['red', 'Rejected', 'Your KYC was rejected. Open KYC status to see the reason and resubmit.'],
};

/** Manager "My Profile": identity summary plus links to the separate role-specific areas. */
export default function ManagerProfile() {
  const { user } = useAuth();
  const [tone, label, text] = STATUS[user.managerStatus] || STATUS.PENDING;
  const approved = user.managerStatus === 'APPROVED';
  return (
    <div className="stack pi-page">
      <div>
        <h1>My profile</h1>
        <p className="muted" style={{ margin: 0 }}>Your account at a glance.</p>
      </div>
      <div className="card pi-photo">
        <div className="pi-photo-ring"><Avatar src={user.avatarUrl} name={user.name} size={88} /></div>
        <div className="stack" style={{ gap: '0.3rem' }}>
          <h2 style={{ margin: 0 }}>{user.displayName || user.name}</h2>
          <span className="muted">{user.email}{user.phone ? ` · ${user.phone}` : ''}</span>
          <div className="row" style={{ gap: '0.5rem', marginTop: '0.4rem' }}>
            <Link to="/manager/personal-info" className="btn secondary sm">Edit personal details</Link>
            <Link to="/manager/change-password" className="btn ghost sm">Change password</Link>
          </div>
        </div>
      </div>
      <div className="grid grid-2">
        <div className="card stack">
          <div className="row between"><h3 style={{ margin: 0 }}><Icon name="kyc" /> KYC verification</h3><span className={`badge ${tone}`}>{label}</span></div>
          <p className="muted" style={{ margin: 0 }}>{text}</p>
          <div><Link to="/manager/kyc" className="btn sm">Open KYC status</Link></div>
        </div>
        <div className="card stack">
          <h3 style={{ margin: 0 }}><Icon name="hotel" /> Properties</h3>
          <p className="muted" style={{ margin: 0 }}>{approved ? 'Manage your hotels, rooms, bookings and inventory.' : 'Hotel management unlocks after your KYC is approved.'}</p>
          <div>{approved ? <Link to="/manager/hotels" className="btn sm">Manage hotels</Link> : <button type="button" className="btn sm" disabled><Icon name="lock" /> Locked</button>}</div>
        </div>
      </div>
    </div>
  );
}
