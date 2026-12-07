import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE_URL } from '../config.js';
import { authFetch } from '../api/authFetch.js';

function AdminUsers({ session }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ full_name: '', email: '', Roll_Number: '' });
  const [passwords, setPasswords] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const request = useCallback(async (path, options = {}) => {
    const response = await authFetch(`${API_BASE_URL}${path}`, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.token}`, ...options.headers } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || 'Request failed.');
    return body;
  }, [session?.token]);

  const loadUsers = useCallback(async () => {
    try { const body = await request('/admin/users'); setUsers(body.data || []); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [request]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  const createFaculty = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const body = await request('/admin/users/faculty', { method: 'POST', body: JSON.stringify(form) }); setNotice(body.message); setForm({ full_name: '', email: '', Roll_Number: '' }); await loadUsers(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const resetPassword = async (userId) => {
    const password = passwords[userId] || '';
    if (password.length < 8) { setError('Enter a temporary password with at least 8 characters.'); return; }
    setBusy(true); setError(''); setNotice('');
    try { const body = await request(`/admin/users/${userId}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) }); setNotice(body.message); setPasswords((current) => ({ ...current, [userId]: '' })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return <main className="min-h-screen bg-institute-mist p-5 font-sans sm:p-8">
    <div className="mx-auto max-w-6xl">
      <Link to="/" className="font-semibold text-institute-blue hover:underline">← Back to Admin Dashboard</Link>
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-institute-ink">Manage Users</h1>
        <p className="mt-1 text-sm text-slate-500">Provision faculty accounts and help users reclaim accounts with an admin-issued temporary password.</p>
        {error && <p className="mt-4 rounded-lg bg-cardinal-50 p-3 text-sm text-cardinal-700">{error}</p>}
        {notice && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <form onSubmit={createFaculty} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-4">
          <input required placeholder="Faculty name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
          <input required type="email" pattern=".+@sies\.edu\.in" placeholder="name@sies.edu.in" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
          <input placeholder="Faculty ID (optional)" value={form.Roll_Number} onChange={(e) => setForm({ ...form, Roll_Number: e.target.value.toUpperCase() })} className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
          <button disabled={busy} className="rounded-lg bg-institute-navy px-4 py-2 text-sm font-semibold text-white hover:bg-institute-blue disabled:opacity-60">Create Faculty Account</button>
          <p className="text-xs text-slate-500 md:col-span-4">Initial password: 12345678. Faculty are prompted to change it after signing in.</p>
        </form>
        {loading ? <p className="py-8 text-center text-slate-500">Loading users…</p> : <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Roll / ID</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Reset password</th></tr></thead><tbody className="divide-y divide-slate-100">{users.map((user) => <tr key={user._id}><td className="px-4 py-3 font-semibold text-slate-800">{user.full_name}</td><td className="px-4 py-3 font-mono text-xs">{user.Roll_Number}</td><td className="px-4 py-3">{user.email}</td><td className="px-4 py-3">{user.role}</td><td className="px-4 py-3"><div className="flex gap-2"><input type="password" autoComplete="new-password" minLength={8} placeholder="Temporary password" value={passwords[user._id] || ''} onChange={(e) => setPasswords({ ...passwords, [user._id]: e.target.value })} className="w-44 rounded-md border border-slate-300 px-2 py-1.5" /><button disabled={busy} onClick={() => resetPassword(user._id)} className="rounded-md border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:border-institute-blue hover:text-institute-blue disabled:opacity-60">Reset</button></div></td></tr>)}</tbody></table></div>}
      </div>
    </div>
  </main>;
}

export default AdminUsers;
