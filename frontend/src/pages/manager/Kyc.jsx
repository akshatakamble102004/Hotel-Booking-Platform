import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import { errorMessage, managerApi } from '../../services/api';
import { date } from '../../utils/format';
import Spinner from '../../components/Spinner';
import { ErrorState } from '../../components/States';
import { Field, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';

const MAX_MB = 5;
const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const POLL_MS = 15000;
const FIELD_LABELS = {
  fullName: 'full name', phone: 'phone', businessName: 'business name', propertyAddress: 'property address',
  idDocument: 'identification document', propertyDocument: 'property document',
};

export default function ManagerKyc() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const state = useApi(() => managerApi.kycStatus(), []);
  const [form, setForm] = useState({ fullName: user.name, phone: user.phone || '', businessName: '', propertyAddress: '' });
  const [files, setFiles] = useState({ idDocument: null, propertyDocument: null });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const isPending = Boolean(state.data && state.data.requests.some((r) => r.status === 'PENDING'));

  // While a request awaits review, check every 15 s; the moment an administrator approves,
  // refresh the session and open the manager dashboard.
  useEffect(() => {
    if (!isPending) return undefined;
    const timer = setInterval(async () => {
      const me = await refresh();
      if (me && me.managerStatus !== 'PENDING') {
        clearInterval(timer);
        if (me.managerStatus === 'APPROVED') {
          toast.success('Your KYC has been approved. Welcome to the manager portal!');
          navigate('/manager/dashboard', { replace: true });
        } else {
          state.reload();
        }
      }
    }, POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending]);

  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const { managerStatus, requests } = state.data;
  const pending = requests.find((r) => r.status === 'PENDING');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function pickFile(k) {
    return (e) => {
      const f = e.target.files[0] || null;
      if (f && !TYPES.includes(f.type)) { toast.error('Upload a PDF, JPG or PNG'); e.target.value = ''; return; }
      if (f && f.size > MAX_MB * 1024 * 1024) { toast.error(`Maximum file size is ${MAX_MB} MB`); e.target.value = ''; return; }
      setFiles({ ...files, [k]: f });
    };
  }

  async function submit(e) {
    e.preventDefault();
    const v = {};
    if (form.fullName.trim().length < 2) v.fullName = 'Required';
    if (!/^[+\d][\d\s-]{6,20}$/.test(form.phone.trim())) v.phone = 'Enter a valid phone number';
    if (form.businessName.trim().length < 2) v.businessName = 'Required';
    if (form.propertyAddress.trim().length < 5) v.propertyAddress = 'Required';
    if (!files.idDocument) v.idDocument = 'Required';
    if (!files.propertyDocument) v.propertyDocument = 'Required';
    setErrors(v);
    if (Object.keys(v).length) {
      toast.error(`Please complete: ${Object.keys(v).map((k) => FIELD_LABELS[k]).join(', ')}`);
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, val]) => fd.append(k, val.trim()));
      fd.append('idDocument', files.idDocument);
      fd.append('propertyDocument', files.propertyDocument);
      await managerApi.submitKyc(fd);
      toast.success('Documents submitted. An administrator will review them shortly.');
      await refresh();
      state.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  async function checkAgain() {
    const me = await refresh();
    if (me && me.managerStatus === 'APPROVED') { toast.success('Approved! Welcome aboard.'); navigate('/manager/dashboard'); } else { state.reload(); toast('Still awaiting review'); }
  }

  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <PageHeader title="KYC verification" subtitle="An administrator must verify your identity and property before you can manage hotels." />
      {managerStatus === 'APPROVED' && (
        <div className="notice success"><Icon name="success" /> Your account is <b>approved</b>. All manager features are unlocked.{' '}
          <button type="button" className="btn sm" onClick={() => navigate('/manager/dashboard')}>Go to dashboard</button>
        </div>
      )}
      {managerStatus !== 'APPROVED' && pending && (
        <div className="notice warn">
          ⏳ <b>Pending approval.</b> Your documents for <b>{pending.businessName}</b> were submitted on {date(pending.createdAt)} and are waiting for an administrator.
          Hotel, room, booking, inventory and analytics features unlock automatically once approved — this page checks every 15 seconds.{' '}
          <button type="button" className="btn secondary sm" onClick={checkAgain}>Check now</button>
        </div>
      )}
      {managerStatus === 'REJECTED' && !pending && (
        <div className="notice danger">
          <Icon name="rejected" /> <b>Your KYC was rejected.</b>{requests[0] && requests[0].reviewReason ? <> Reason: <i>{requests[0].reviewReason}</i>.</> : null} Please correct the issue and resubmit below.
        </div>
      )}
      {managerStatus === 'PENDING' && !pending && (
        <div className="notice"><Icon name="kyc" /> Submit your identification and property documents. An administrator must approve them before you can manage hotels.</div>
      )}

      {requests.length > 0 && (
        <div className="card table-wrap">
          <h3>Submission history</h3>
          <table>
            <thead><tr><th>Submitted</th><th>Business</th><th>Status</th><th>Reviewed</th><th>Reason</th></tr></thead>
            <tbody>{requests.map((r) => (
              <tr key={r.id}><td>{date(r.createdAt)}</td><td>{r.businessName}</td><td><span className={`badge ${r.status === 'APPROVED' ? 'green' : r.status === 'REJECTED' ? 'red' : 'amber'}`}>{r.status}</span></td><td>{r.reviewedAt ? date(r.reviewedAt) : '—'}</td><td>{r.reviewReason || '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {managerStatus !== 'APPROVED' && !pending && (
        <form className="card form-grid" onSubmit={submit} noValidate>
          <h3 className="full">Submit your documents</h3>
          <Field label="Full legal name" error={errors.fullName}><input value={form.fullName} onChange={set('fullName')} /></Field>
          <Field label="Phone" error={errors.phone}><input value={form.phone} onChange={set('phone')} /></Field>
          <Field label="Business / property name" error={errors.businessName}><input value={form.businessName} onChange={set('businessName')} /></Field>
          <Field label="Property address" error={errors.propertyAddress}><input value={form.propertyAddress} onChange={set('propertyAddress')} /></Field>
          <Field label="Identification document" error={errors.idDocument} help={`PDF, JPG or PNG · max ${MAX_MB} MB`}><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={pickFile('idDocument')} /></Field>
          <Field label="Property document (ownership / licence)" error={errors.propertyDocument} help={`PDF, JPG or PNG · max ${MAX_MB} MB`}><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={pickFile('propertyDocument')} /></Field>
          <div className="full"><small>Documents are stored privately and are only visible to administrators.</small></div>
          <div className="full"><button type="submit" className="btn" disabled={busy}>{busy ? 'Uploading…' : 'Submit for review'}</button></div>
        </form>
      )}
    </div>
  );
}
