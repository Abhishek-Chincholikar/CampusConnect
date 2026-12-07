import { useState } from 'react';
import { API_BASE_URL } from '../config.js';
import { authFetch } from '../api/authFetch.js';

function FirstLoginPasswordPrompt({ session, onComplete }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (session?.user?.role !== 'Faculty' || !session?.user?.mustChangePassword) return null;
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await authFetch(`${API_BASE_URL}/auth/change-password`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ currentPassword, newPassword }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'Password change failed.');
      onComplete({ ...session.user, isFirstLogin: false, mustChangePassword: false });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"><form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"><h2 className="text-xl font-bold text-institute-ink">Change your temporary password</h2><p className="mt-2 text-sm text-slate-600">Set a personal password before continuing.</p><input required type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current temporary password" className="mt-5 w-full rounded-lg border border-slate-300 px-3 py-2.5" /><input required minLength={8} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (8+ characters)" className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2.5" />{error && <p className="mt-3 text-sm text-cardinal-700">{error}</p>}<div className="mt-5 flex gap-3"><button disabled={busy} className="flex-1 rounded-xl bg-institute-navy px-4 py-3 text-sm font-semibold text-white hover:bg-institute-blue disabled:opacity-60">{busy ? 'Updating' : 'Update Password'}</button><button type="button" onClick={() => { window.localStorage.removeItem('campusconnect_token'); window.localStorage.removeItem('campusconnect_session'); window.dispatchEvent(new Event('campusconnect:sign-out')); }} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-cardinal-200 hover:text-cardinal-700">Sign Out</button></div></form></div>;
}

export default FirstLoginPasswordPrompt;
