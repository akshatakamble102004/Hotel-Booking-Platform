import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import { errorMessage, profileApi } from '../../services/api';
import Spinner from '../../components/Spinner';
import { ErrorState } from '../../components/States';
import Avatar from '../../components/Avatar';
import PhoneInput from '../../components/PhoneInput';
import OtpVerify from '../../components/OtpVerify';
import { COUNTRIES, GENDERS, INDIAN_STATES, countryName, joinPhone, phoneError, splitPhone } from '../../utils/geo';
import { date } from '../../utils/format';
import Icon from '../../components/Icon';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_MB = 2;
const genderLabel = (g) => (GENDERS.find(([v]) => v === g) || [null, ''])[1];

function isoYearsAgo(years) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d.toISOString().slice(0, 10);
}

/** One row: label + description + current value, with an inline editor opened by "Edit". */
function Row({ title, description, value, empty = 'Not provided', editing, onEdit, onCancel, onSave, saving, error, children, badge, editLabel = 'Edit' }) {
  return (
    <section className={`pi-row ${editing ? 'editing' : ''}`}>
      <div className="pi-label">
        <h3>{title}</h3>
        {description && <p className="muted">{description}</p>}
      </div>
      <div className="pi-value">
        {editing ? (
          <form className="stack" style={{ gap: '0.75rem' }} onSubmit={(e) => { e.preventDefault(); onSave(); }} noValidate>
            {children}
            {error && <div className="notice danger" role="alert">{error}</div>}
            <div className="row" style={{ gap: '0.5rem' }}>
              <button type="submit" className="btn sm" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
              <button type="button" className="btn secondary sm" onClick={onCancel} disabled={saving}>Cancel</button>
            </div>
          </form>
        ) : (
          <div className="pi-display">
            <span className={value ? '' : 'muted'}>{value || empty}</span>
            {badge}
          </div>
        )}
      </div>
      <div className="pi-action">
        {!editing && onEdit && <button type="button" className="btn ghost sm" onClick={onEdit}>{editLabel}</button>}
      </div>
    </section>
  );
}

function PhotoCard({ info, onChanged }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(e) {
    const f = e.target.files[0] || null;
    e.target.value = '';
    if (!f) return;
    if (!PHOTO_TYPES.includes(f.type)) { toast.error('Choose a JPG, JPEG, PNG or WebP image'); return; }
    if (f.size > PHOTO_MAX_MB * 1024 * 1024) { toast.error(`Maximum photo size is ${PHOTO_MAX_MB} MB`); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }
  async function save() {
    setBusy(true);
    try { await profileApi.uploadAvatar(file); toast.success('Profile photo updated'); setFile(null); setPreview(null); await onChanged(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await profileApi.removeAvatar(); toast.success('Profile photo removed'); await onChanged(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <div className="card pi-photo">
      <div className="pi-photo-ring"><Avatar src={preview || info.avatarUrl} name={info.name} size={96} /></div>
      <div className="stack" style={{ gap: '0.4rem', flex: 1, minWidth: 220 }}>
        <h2 style={{ margin: 0 }}>{info.displayName || info.name}</h2>
        <span className="muted">{info.email} · {info.role === 'MANAGER' ? 'Hotel manager' : 'Traveller'}</span>
        {preview && <div className="notice" style={{ padding: '0.5rem 0.75rem' }}>Preview — save to use this photo.</div>}
        <div className="row" style={{ gap: '0.5rem', marginTop: '0.25rem' }}>
          {file ? (
            <>
              <button type="button" className="btn sm" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save photo'}</button>
              <button type="button" className="btn secondary sm" onClick={() => { setFile(null); setPreview(null); }} disabled={busy}>Cancel</button>
            </>
          ) : (
            <>
              <label className="btn secondary sm" style={{ cursor: 'pointer' }}>
                {info.avatarUrl ? 'Change photo' : 'Upload photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} hidden />
              </label>
              {info.avatarUrl && <button type="button" className="btn ghost sm" onClick={remove} disabled={busy}>Remove</button>}
            </>
          )}
        </div>
        <small className="muted">JPG, JPEG, PNG or WebP · max {PHOTO_MAX_MB} MB</small>
      </div>
    </div>
  );
}

/** Email row: change requires the current password and a code sent to the NEW address. */
function EmailRow({ info, editing, setEditing, onChanged }) {
  const [form, setForm] = useState({ newEmail: '', currentPassword: '' });
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function close() { setEditing(null); setSent(null); setError(null); setForm({ newEmail: '', currentPassword: '' }); }

  async function start() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.newEmail.trim())) { setError('Enter a valid email address.'); return; }
    if (!form.currentPassword) { setError('Enter your current password to confirm.'); return; }
    setBusy(true);
    setError(null);
    try { setSent(await profileApi.startEmailChange(form.newEmail.trim(), form.currentPassword)); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  async function cancelPending() {
    try { await profileApi.cancelEmailChange(); toast('Email change cancelled'); close(); await onChanged(); } catch (err) { toast.error(errorMessage(err)); }
  }

  if (editing && sent) {
    return (
      <section className="pi-row editing">
        <div className="pi-label"><h3>Email address</h3><p className="muted">Enter the code we sent to your new address. Your current email stays active until this is verified.</p></div>
        <div className="pi-value">
          <OtpVerify
            email={sent.email}
            expiresInSeconds={sent.expiresInSeconds}
            resendInSeconds={sent.resendInSeconds}
            verify={(code) => profileApi.verifyEmailChange(code)}
            resend={() => profileApi.resendEmailChange()}
            onVerified={async () => { toast.success('Email address changed and verified'); close(); await onChanged(); }}
            onBack={async () => { await profileApi.cancelEmailChange().catch(() => {}); close(); }}
            backLabel="Cancel email change"
            title="Verify your new email address"
            submitLabel="Verify and change email"
          />
        </div>
        <div className="pi-action" />
      </section>
    );
  }

  return (
    <Row
      title="Email address"
      description="This is the email address you use to sign in. It's also where we send your booking confirmations."
      value={info.email}
      badge={info.emailVerified ? <span className="badge green"><Icon name="check" /> Verified</span> : <span className="badge amber">Not verified</span>}
      editing={editing}
      onEdit={() => setEditing('email')}
      onCancel={close}
      onSave={start}
      saving={busy}
      error={error}
    >
      {info.pendingEmail && (
        <div className="notice warn">A change to <b>{info.pendingEmail}</b> is waiting for verification. <button type="button" className="link-btn" onClick={cancelPending}>Cancel it</button></div>
      )}
      <div className="field"><label htmlFor="pi-new-email">New email address</label><input id="pi-new-email" type="email" autoComplete="email" value={form.newEmail} onChange={(e) => setForm({ ...form, newEmail: e.target.value })} autoFocus /></div>
      <div className="field"><label htmlFor="pi-cur-pw">Current password</label><input id="pi-cur-pw" type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} /></div>
      <small className="muted">We&apos;ll send a 6-digit code to the new address. Your email only changes after you verify it.</small>
    </Row>
  );
}

export default function PersonalInfo() {
  const { user, refresh } = useAuth();
  const state = useApi(() => profileApi.get(), []);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  if (state.loading && !state.data) return <Spinner label="Loading your details…" />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const info = state.data;

  async function reloadAll() { await Promise.all([state.reload(), refresh()]); }

  function edit(key, initial) { setEditing(key); setDraft(initial); setError(null); }
  function cancel() { setEditing(null); setError(null); }

  async function save(body, check) {
    const problem = check ? check() : null;
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError(null);
    try {
      await profileApi.update(body);
      toast.success('Saved');
      setEditing(null);
      await reloadAll();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const a = info.address || {};
  const addressText = a.line1 ? [a.line1, a.line2, [a.city, a.state].filter(Boolean).join(', '), a.postalCode, countryName(a.country)].filter(Boolean).join(' · ') : '';
  const rowProps = (key) => ({ editing: editing === key, onCancel: cancel, saving, error: editing === key ? error : null });
  const isIndia = (draft.country || 'IN') === 'IN';

  return (
    <div className="stack pi-page">
      <div>
        <h1>Personal details</h1>
        <p className="muted" style={{ margin: 0 }}>Update your information and find out how it&apos;s used.</p>
      </div>

      <PhotoCard info={info} onChanged={reloadAll} />

      <div className="card pi-list">
        <Row title="Name" description="Let us know what to call you." value={info.name} {...rowProps('name')}
          onEdit={() => edit('name', { name: info.name })}
          onSave={() => save({ name: draft.name }, () => (String(draft.name || '').trim().length < 2 ? 'Enter your full name' : null))}>
          <div className="field"><label htmlFor="pi-name">Full name</label><input id="pi-name" value={draft.name || ''} onChange={(e) => setDraft({ name: e.target.value })} autoFocus /></div>
        </Row>

        <Row title="Display name" description="Choose a display name." value={info.displayName} empty="Choose a display name" {...rowProps('displayName')}
          onEdit={() => edit('displayName', { displayName: info.displayName || '' })}
          onSave={() => save({ displayName: draft.displayName }, () => (String(draft.displayName || '').length > 60 ? 'At most 60 characters' : null))}>
          <div className="field"><label htmlFor="pi-dn">Display name</label><input id="pi-dn" value={draft.displayName || ''} onChange={(e) => setDraft({ displayName: e.target.value })} autoFocus /></div>
          <small className="muted">Leave empty to use your first name.</small>
        </Row>

        <EmailRow info={info} editing={editing === 'email'} setEditing={setEditing} onChanged={reloadAll} />

        <Row title="Phone number" description="Properties or attractions you book may use this number if they need to contact you." value={info.phone} {...rowProps('phone')}
          onEdit={() => edit('phone', splitPhone(info.phone))}
          onSave={() => save({ phone: joinPhone(draft.code, draft.number) }, () => phoneError(draft.code, draft.number, { required: user.role === 'MANAGER' }))}>
          <div className="field"><label htmlFor="pi-phone">Phone number</label><PhoneInput id="pi-phone" value={{ code: draft.code || '+91', number: draft.number || '' }} onChange={setDraft} /></div>
          {user.role === 'MANAGER' && <small className="muted">Managers must keep a phone number on file.</small>}
        </Row>

        <Row title="Date of birth" value={info.dateOfBirth ? date(info.dateOfBirth) : ''} empty="Enter your date of birth" {...rowProps('dob')}
          onEdit={() => edit('dob', { dateOfBirth: info.dateOfBirth || '' })}
          onSave={() => save({ dateOfBirth: draft.dateOfBirth || null }, () => (draft.dateOfBirth && (draft.dateOfBirth > isoYearsAgo(13) || draft.dateOfBirth < isoYearsAgo(120)) ? 'Enter a valid date of birth (age 13-120)' : null))}>
          <div className="field"><label htmlFor="pi-dob">Date of birth</label><input id="pi-dob" type="date" min={isoYearsAgo(120)} max={isoYearsAgo(13)} value={draft.dateOfBirth || ''} onChange={(e) => setDraft({ dateOfBirth: e.target.value })} /></div>
        </Row>

        <Row title="Nationality" value={countryName(info.nationality)} empty="Select the country/region you're from" {...rowProps('nationality')}
          onEdit={() => edit('nationality', { nationality: info.nationality || '' })}
          onSave={() => save({ nationality: draft.nationality || null })}>
          <div className="field"><label htmlFor="pi-nat">Country/region</label>
            <select id="pi-nat" value={draft.nationality || ''} onChange={(e) => setDraft({ nationality: e.target.value })}>
              <option value="">Select country/region</option>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
        </Row>

        <Row title="Gender" value={genderLabel(info.gender)} empty="Select your gender (optional)" {...rowProps('gender')}
          onEdit={() => edit('gender', { gender: info.gender || '' })}
          onSave={() => save({ gender: draft.gender || null })}>
          <div className="field"><label htmlFor="pi-gender">Gender</label>
            <select id="pi-gender" value={draft.gender || ''} onChange={(e) => setDraft({ gender: e.target.value })}>
              <option value="">Not specified</option>
              {GENDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        </Row>

        <Row title="Address" value={addressText} empty="Add your address" {...rowProps('address')}
          onEdit={() => edit('address', { line1: a.line1 || '', line2: a.line2 || '', city: a.city || '', state: a.state || '', postalCode: a.postalCode || '', country: a.country || 'IN' })}
          onSave={() => save({ address: { line1: draft.line1, line2: draft.line2, city: draft.city, state: draft.state, postalCode: draft.postalCode, country: draft.country } }, () => {
            if ((draft.line1 || '').trim().length < 3) return 'Address line 1 is required';
            if ((draft.city || '').trim().length < 2) return 'City is required';
            if (isIndia && !draft.state) return 'Choose a state or union territory';
            if (isIndia && !/^[1-9]\d{5}$/.test(draft.postalCode || '')) return 'Enter a valid 6-digit PIN code';
            if (!isIndia && !/^[A-Za-z0-9 -]{3,12}$/.test(draft.postalCode || '')) return 'Enter a valid postal code';
            return null;
          })}>
          <div className="form-grid">
            <div className="field full"><label htmlFor="pi-l1">Address line 1</label><input id="pi-l1" autoComplete="address-line1" value={draft.line1 || ''} onChange={(e) => setDraft({ ...draft, line1: e.target.value })} autoFocus /></div>
            <div className="field full"><label htmlFor="pi-l2">Address line 2 (optional)</label><input id="pi-l2" autoComplete="address-line2" value={draft.line2 || ''} onChange={(e) => setDraft({ ...draft, line2: e.target.value })} /></div>
            <div className="field"><label htmlFor="pi-country">Country</label>
              <select id="pi-country" autoComplete="country" value={draft.country || 'IN'} onChange={(e) => setDraft({ ...draft, country: e.target.value, state: '' })}>
                {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="pi-state">{isIndia ? 'State / union territory' : 'State / region'}</label>
              {isIndia ? (
                <select id="pi-state" value={draft.state || ''} onChange={(e) => setDraft({ ...draft, state: e.target.value })}>
                  <option value="">Select state</option>
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              ) : <input id="pi-state" autoComplete="address-level1" value={draft.state || ''} onChange={(e) => setDraft({ ...draft, state: e.target.value })} />}
            </div>
            <div className="field"><label htmlFor="pi-city">City</label><input id="pi-city" autoComplete="address-level2" value={draft.city || ''} onChange={(e) => setDraft({ ...draft, city: e.target.value })} /></div>
            <div className="field"><label htmlFor="pi-pin">{isIndia ? 'PIN code' : 'Postal code'}</label><input id="pi-pin" autoComplete="postal-code" inputMode={isIndia ? 'numeric' : 'text'} maxLength={isIndia ? 6 : 12} value={draft.postalCode || ''} onChange={(e) => setDraft({ ...draft, postalCode: isIndia ? e.target.value.replace(/\D/g, '') : e.target.value })} /></div>
          </div>
        </Row>
      </div>

      {user.role === 'MANAGER' && (
        <div className="notice">
          Your personal details are kept separate from your business verification. KYC documents, property verification and approval status are under{' '}
          <Link to="/manager/kyc">KYC status</Link>{user.managerStatus === 'APPROVED' ? <>, and your properties under <Link to="/manager/hotels">Hotels</Link>.</> : '.'}
        </div>
      )}
    </div>
  );
}
