import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, GraduationCap, LogOut, LockKeyhole } from 'lucide-react';
import { API_BASE_URL } from '../config.js';
import { authFetch } from '../api/authFetch.js';
import InstitutionalFooter from './InstitutionalFooter.jsx';
import ProfilePhotoUpload from './ProfilePhotoUpload.jsx';

function FacultyDashboard({ session, onLogout, onSessionUpdate }) {
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [notice, setNotice] = useState('');
  const user = session?.user;

  const load = useCallback(async () => {
    try {
      const response = await authFetch(`${API_BASE_URL}/organizations/faculty/overview`, { headers: { Authorization: `Bearer ${session?.token}` } });
      const body = await response.json(); if (!response.ok) throw new Error(body.message || 'Could not load faculty overview.');
      setOrganizations(body.data || []);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  }, [session?.token]);
  useEffect(() => { load(); }, [load]);

  const changePassword = async (event) => {
    event.preventDefault(); setError(''); setNotice('');
    try {
      const response = await authFetch(`${API_BASE_URL}/auth/change-password`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.token}` }, body: JSON.stringify({ currentPassword, newPassword }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.message || 'Password update failed.');
      const updatedUser = { ...user, isFirstLogin: false, mustChangePassword: false }; onSessionUpdate(updatedUser); setNewPassword(''); setCurrentPassword(''); setNotice(body.message);
    } catch (err) { setError(err.message); }
  };

  return <main className="min-h-screen bg-institute-mist p-5 font-sans sm:p-8"><div className="mx-auto max-w-7xl">
    <header className="mb-7 flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center"><div className="flex items-center gap-4">{user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-14 w-14 rounded-full object-cover" /> : <span className="rounded-xl bg-institute-navy p-3 text-white"><GraduationCap size={26} /></span>}<div><h1 className="text-2xl font-bold text-institute-ink">{user?.full_name || 'Faculty Overview'}</h1><p className="mt-1 text-xs font-bold uppercase tracking-wider text-institute-blue">Read-only Faculty Oversight</p></div></div><div className="flex flex-wrap items-center gap-3"><ProfilePhotoUpload session={session} onUploaded={onSessionUpdate} /><Link to="/events" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-institute-blue hover:text-institute-blue"><CalendarDays size={17} />Events Hub</Link><button onClick={onLogout} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:border-cardinal-200 hover:text-cardinal-700"><LogOut size={17} /><span>Logout</span></button></div></header>
    {error && <p className="mb-5 rounded-xl border border-cardinal-200 bg-cardinal-50 p-4 text-sm text-cardinal-700">{error}</p>}{notice && <p className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    {user?.mustChangePassword && <form onSubmit={changePassword} className="mb-7 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-end"><div className="flex-1"><h2 className="mb-3 flex items-center gap-2 font-bold text-institute-ink"><LockKeyhole size={18} />Set your password</h2><input required type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current temporary password" className="mb-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5" /><input required minLength={8} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (8+ characters)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5" /></div><button className="rounded-lg bg-institute-navy px-4 py-2.5 text-sm font-semibold text-white">Change Password</button></form>}
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{loading ? <p className="text-slate-500">Loading assigned Committees & Clubs…</p> : organizations.length ? organizations.map((organization) => <article key={organization._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-2"><div><span className="text-xs font-bold uppercase text-institute-blue">{organization.type}</span><h2 className="mt-1 text-lg font-bold text-institute-ink">{organization.name}</h2></div><span className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-bold text-institute-blue">{organization.memberCount} members</span></div><p className="mt-3 text-sm leading-6 text-slate-600">{organization.description}</p><h3 className="mt-5 border-t border-slate-100 pt-4 text-sm font-bold text-slate-700">Approved roster</h3>{organization.members.length ? <ul className="mt-2 divide-y divide-slate-100">{organization.members.map((member) => <li key={member._id} className="flex justify-between gap-2 py-2 text-sm"><span className="flex items-center gap-2 font-medium text-slate-700">{member.avatarUrl ? <img src={member.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">{member.full_name?.charAt(0)}</span>}{member.full_name}</span><span className="font-mono text-xs text-slate-500">{member.Roll_Number}</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No approved members yet.</p>}</article>) : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-7 text-sm text-slate-500">No Committees or Clubs are currently assigned to your faculty account.</p>}</div>
    <InstitutionalFooter role={user?.role} className="-mx-5 mt-10 sm:-mx-8" />
  </div></main>;
}

export default FacultyDashboard;
