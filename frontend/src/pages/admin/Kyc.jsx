import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import useApi from '../../hooks/useApi';
import { adminApi, errorMessage } from '../../services/api';
import { date } from '../../utils/format';
import Modal from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import { Field, PageHeader, Tabs } from '../../components/ui';
import Icon from '../../components/Icon';

/** Loads a private KYC document through the authenticated API and shows it from a blob URL. */
function DocumentViewer({ request, which }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null);
  const mime = which === 'id' ? request.idDocumentMime : request.propertyDocumentMime;

  useEffect(() => {
    let objectUrl;
    setUrl(null);
    setError(null);
    adminApi.document(request.id, which).then((u) => { objectUrl = u; setUrl(u); }).catch((err) => setError(errorMessage(err)));
    return () => objectUrl && URL.revokeObjectURL(objectUrl);
  }, [request.id, which]);

  if (error) return <ErrorState message={error} />;
  if (!url) return <Spinner label="Loading document…" />;
  return mime === 'application/pdf'
    ? <iframe title={`${which} document`} src={url} className="doc-frame" />
    : <div className="doc-frame" style={{ overflow: 'auto' }}><img src={url} alt={`${which} document`} /></div>;
}

function ReviewModal({ request, onClose, onDone }) {
  const [doc, setDoc] = useState('id');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function decide(status) {
    if (status === 'REJECTED' && !reason.trim()) { toast.error('Give a reason for the rejection'); return; }
    setBusy(true);
    try {
      await adminApi.review(request.id, { status, reason: reason.trim() || null });
      toast.success(status === 'APPROVED' ? `${request.manager.name} approved` : `${request.manager.name} rejected`);
      onDone();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  const pending = request.status === 'PENDING';
  return (
    <Modal open wide title={`KYC review · ${request.businessName}`} onClose={onClose} footer={pending && (
      <>
        <button type="button" className="btn danger" disabled={busy} onClick={() => decide('REJECTED')}>Reject</button>
        <button type="button" className="btn success" disabled={busy} onClick={() => decide('APPROVED')}>Approve manager</button>
      </>
    )}>
      <div className="grid grid-3">
        <div className="stack">
          <dl className="kv">
            <dt>Manager</dt><dd>{request.manager.name}</dd>
            <dt>Email</dt><dd>{request.manager.email}</dd>
            <dt>Full name</dt><dd>{request.fullName}</dd>
            <dt>Phone</dt><dd>{request.phone}</dd>
            <dt>Business</dt><dd>{request.businessName}</dd>
            <dt>Address</dt><dd>{request.propertyAddress}</dd>
            <dt>Submitted</dt><dd>{date(request.createdAt)}</dd>
            <dt>Status</dt><dd>{request.status}</dd>
          </dl>
          {pending ? (
            <Field label="Reason (required to reject)"><textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} /></Field>
          ) : <div className="notice">Reviewed {date(request.reviewedAt)}{request.reviewer ? ` by ${request.reviewer.name}` : ''}{request.reviewReason ? `: ${request.reviewReason}` : ''}</div>}
        </div>
        <div className="span-2">
          <Tabs active={doc} onChange={setDoc} tabs={[{ id: 'id', label: <><Icon name="kyc" /> Identification</> }, { id: 'property', label: <><Icon name="home" /> Property document</> }]} />
          <DocumentViewer request={request} which={doc} />
        </div>
      </div>
    </Modal>
  );
}

export default function AdminKyc() {
  const [status, setStatus] = useState('PENDING');
  const state = useApi(() => adminApi.kyc(status), [status]);
  const [selected, setSelected] = useState(null);

  return (
    <div className="stack">
      <PageHeader title="KYC requests" subtitle="Verify manager identity and property documents before granting access." />
      <Tabs active={status} onChange={setStatus} tabs={['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((s) => ({ id: s, label: s.charAt(0) + s.slice(1).toLowerCase() }))} />
      {state.loading && !state.data && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (state.data.length === 0 ? <EmptyState icon={<Icon name="success" />} title={`No ${status.toLowerCase()} requests`} /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Submitted</th><th>Manager</th><th>Business</th><th>Address</th><th>Status</th><th /></tr></thead>
            <tbody>{state.data.map((r) => (
              <tr key={r.id}>
                <td>{date(r.createdAt)}</td><td><b>{r.manager.name}</b><br /><small>{r.manager.email}</small></td><td>{r.businessName}</td><td><small>{r.propertyAddress}</small></td>
                <td><span className={`badge ${r.status === 'APPROVED' ? 'green' : r.status === 'REJECTED' ? 'red' : 'amber'}`}>{r.status}</span></td>
                <td><button type="button" className="btn sm" onClick={() => setSelected(r)}>{r.status === 'PENDING' ? 'Review' : 'View'}</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
      {selected && <ReviewModal request={selected} onClose={() => setSelected(null)} onDone={() => { setSelected(null); state.reload(); }} />}
    </div>
  );
}
