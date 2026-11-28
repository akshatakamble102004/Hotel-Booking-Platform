import { useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage, profileApi } from '../../services/api';
import { Field } from '../../components/ui';

export default function ChangePassword() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const v = {};
    if (!form.current) v.current = 'Enter your current password';
    if (form.next.length < 8 || !/[A-Za-z]/.test(form.next) || !/\d/.test(form.next)) v.next = 'At least 8 characters with a letter and a number';
    if (form.next !== form.confirm) v.confirm = 'Passwords do not match';
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setError(null);
    try {
      await profileApi.changePassword(form.current, form.next);
      toast.success('Password changed');
      setForm({ current: '', next: '', confirm: '' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack pi-page">
      <div>
        <h1>Change password</h1>
        <p className="muted" style={{ margin: 0 }}>Use a strong password you don&apos;t use anywhere else.</p>
      </div>
      <form className="card stack" style={{ maxWidth: 520 }} onSubmit={submit} noValidate>
        {error && <div className="notice danger" role="alert">{error}</div>}
        <Field label="Current password" error={errors.current}><input type="password" autoComplete="current-password" value={form.current} onChange={set('current')} /></Field>
        <Field label="New password" error={errors.next} help={errors.next ? null : 'At least 8 characters, with a letter and a number'}><input type="password" autoComplete="new-password" value={form.next} onChange={set('next')} /></Field>
        <Field label="Confirm new password" error={errors.confirm}><input type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} /></Field>
        <div><button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </div>
  );
}
