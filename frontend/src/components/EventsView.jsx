import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ImagePlus, Loader2, MapPin, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { API_BASE_URL } from '../config.js';
import { authFetch } from '../api/authFetch.js';
import InstitutionalFooter from './InstitutionalFooter.jsx';

function EventsView({ session, showFooter = true, onBack }) {
  const [events, setEvents] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [form, setForm] = useState({ organizationId: '', title: '', description: '', eventDate: '', venue: '', status: 'Upcoming', capacity: '' });
  const [mediaOrgId, setMediaOrgId] = useState('');
  const [mediaKind, setMediaKind] = useState('gallery');
  const [image, setImage] = useState(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const token = session?.token;
  const user = session?.user;
  const dashboardPath = user?.role === 'Admin' ? '/admin' : user?.role === 'Faculty' ? '/faculty' : '/';

  const request = useCallback(async (path, options = {}) => {
    const response = await authFetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || 'Request failed.');
    return body;
  }, [token]);

  const load = useCallback(async () => {
    const [eventData, orgData] = await Promise.all([request('/events'), request('/organizations')]);
    setEvents(eventData.data || []);
    setOrganizations(orgData.data || []);
  }, [request]);

  useEffect(() => { load().catch((err) => setError(err.message)); }, [load]);

  const manageableOrganizations = useMemo(() => {
    if (user?.role === 'Admin') return organizations;
    const ids = (user?.organizationMemberships || []).filter((m) => m.canModerate).map((m) => String(m.organization?._id || m.organization));
    return organizations.filter((org) => ids.includes(String(org._id)) || (user?.role === 'Head' && String(org.student_head?._id || org.student_head) === String(user.id || user._id)));
  }, [organizations, user]);
  const canManageAny = user?.role === 'Admin' || manageableOrganizations.length > 0;
  const upcoming = events.filter((event) => event.status === 'Upcoming');
  const past = events.filter((event) => event.status === 'Completed');

  const submitEvent = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try { await request('/events', { method: 'POST', body: JSON.stringify({ ...form, capacity: form.capacity ? Number(form.capacity) : null }) }); setForm({ organizationId: '', title: '', description: '', eventDate: '', venue: '', status: 'Upcoming', capacity: '' }); setMessage('Event saved.'); await load(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const rsvp = async (eventId) => {
    setBusy(true); setError(''); setMessage('');
    try { await request(`/events/${eventId}/rsvp`, { method: 'POST', body: JSON.stringify({}) }); setMessage('Your RSVP is confirmed.'); await load(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const markAttendance = async (eventId, userId, attended) => {
    try { await request(`/events/${eventId}/attendance/${userId}`, { method: 'PUT', body: JSON.stringify({ attended }) }); await load(); }
    catch (err) { setError(err.message); }
  };

  const uploadMedia = async (event) => {
    event.preventDefault(); if (!image || !mediaOrgId) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const data = new FormData(); data.append('image', image); data.append('caption', caption);
      await request(`/organizations/${mediaOrgId}/media/${mediaKind === 'cover' ? 'cover' : 'gallery'}`, { method: 'POST', body: data });
      setImage(null); setCaption(''); setMessage('Photo added to the organization gallery.'); await load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const uploadEventPhoto = async (eventId, file, kind) => {
    if (!file) return;
    setBusy(true); setError(''); setMessage('');
    try { const data = new FormData(); data.append('image', file); await request(`/events/${eventId}/${kind}`, { method: 'POST', body: data }); setMessage(kind === 'banner' ? 'Event banner updated.' : 'Event photo added.'); await load(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const EventCard = ({ event, completed = false }) => {
    const orgId = String(event.organization?._id || event.organization);
    const canManage = user?.role === 'Admin' || manageableOrganizations.some((org) => String(org._id) === orgId);
    const rsvp = event.rsvps || [];
    const rsvpCount = event.rsvpCount ?? rsvp.length;
    const hasRsvped = Boolean(event.myRsvp) || rsvp.some((entry) => String(entry.user?._id || entry.user) === String(user?.id || user?._id));
    return <article key={event._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {event.banner?.url && <img src={event.banner.url} alt="" className="h-48 w-full object-cover" />}
      <div className="p-5">
        <div className="flex items-start justify-between gap-3"><div><span className="text-xs font-bold uppercase text-institute-blue">{event.organization?.name}</span><h3 className="mt-1 text-lg font-bold text-institute-ink">{event.title}</h3></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${completed ? 'bg-slate-100 text-slate-600' : 'bg-blue-50 text-institute-blue'}`}>{completed ? 'Past Event' : 'Upcoming'}</span></div>
        {event.description && <p className="mt-3 text-sm leading-6 text-slate-600">{event.description}</p>}
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-500">{event.eventDate && <span className="inline-flex items-center gap-1.5"><CalendarDays size={15} />{new Date(event.eventDate).toLocaleDateString()}</span>}{event.venue && <span className="inline-flex items-center gap-1.5"><MapPin size={15} />{event.venue}</span>}<span className="inline-flex items-center gap-1.5"><Users size={15} />{rsvpCount}{event.capacity ? ` / ${event.capacity}` : ''} {completed ? 'attendees' : 'RSVPs'}</span></div>
        {event.gallery?.length > 0 && <div className="mt-4 grid grid-cols-3 gap-2">{event.gallery.map((photo) => <img key={photo.publicId} src={photo.url} alt={photo.caption || event.title} className="h-20 w-full rounded-lg object-cover" />)}</div>}
        {!completed && <button disabled={busy || hasRsvped || (event.capacity && rsvpCount >= event.capacity)} onClick={() => rsvp(event._id)} className="mt-4 rounded-xl bg-institute-navy px-4 py-2 text-sm font-semibold text-white hover:bg-institute-blue disabled:bg-slate-300">{hasRsvped ? 'RSVP Confirmed' : 'RSVP'}</button>}
        {canManage && <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3"><label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-institute-blue">Upload banner<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(e) => uploadEventPhoto(event._id, e.target.files?.[0], 'banner')} /></label><label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-institute-blue">Add gallery photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(e) => uploadEventPhoto(event._id, e.target.files?.[0], 'gallery')} /></label></div>}
        {canManage && rsvp.length > 0 && <details className="mt-4 rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-semibold text-institute-blue">Attendance roster ({rsvp.length})</summary><ul className="mt-3 space-y-2">{rsvp.map((entry) => <li key={entry.user?._id || entry.user} className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2">{entry.user?.avatarUrl ? <img src={entry.user.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{entry.user?.full_name?.charAt(0)}</span>}<span>{entry.user?.full_name} <span className="text-slate-500">{entry.user?.Roll_Number}</span></span></span><label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(entry.attended)} onChange={(e) => markAttendance(event._id, entry.user?._id || entry.user, e.target.checked)} />Attended</label></li>)}</ul></details>}
      </div>
    </article>;
  };

  return <section className="space-y-8">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="text-2xl font-bold text-institute-ink">Events Hub</h2><p className="mt-1 text-sm text-slate-500">Upcoming campus events and memories from Committees & Clubs.</p></div><Link to={dashboardPath} onClick={onBack} className="inline-flex w-fit items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-institute-blue hover:border-institute-blue">← Back to Dashboard</Link></div>
    {(message || error) && <div className={`rounded-xl border px-4 py-3 text-sm ${error ? 'border-cardinal-200 bg-cardinal-50 text-cardinal-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{error || message}</div>}
    {canManageAny && <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={submitEvent} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-bold text-institute-ink">Create or log an event</h3><select required value={form.organizationId} onChange={(e) => setForm({ ...form, organizationId: e.target.value })} className="w-full rounded-lg border border-slate-300 p-2.5"><option value="">Choose Committee / Club</option>{manageableOrganizations.map((org) => <option key={org._id} value={org._id}>{org.name}</option>)}</select><input required placeholder="Event title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border border-slate-300 p-2.5" /><textarea placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-300 p-2.5" rows={3} /><div className="grid gap-3 sm:grid-cols-2"><input type="datetime-local" value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} className="w-full rounded-lg border border-slate-300 p-2.5" /><input placeholder="Venue" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} className="w-full rounded-lg border border-slate-300 p-2.5" /></div><div className="grid gap-3 sm:grid-cols-2"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="rounded-lg border border-slate-300 p-2.5"><option>Upcoming</option><option>Completed</option></select><input type="number" min="1" placeholder="Seat capacity (optional)" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} className="rounded-lg border border-slate-300 p-2.5" /></div><button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-institute-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-institute-blue disabled:opacity-60">{busy && <Loader2 className="animate-spin" size={16} />}Save Event</button></form>
      <form onSubmit={uploadMedia} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-bold text-institute-ink">Committee & Club media</h3><select required value={mediaOrgId} onChange={(e) => setMediaOrgId(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2.5"><option value="">Choose Committee / Club</option>{manageableOrganizations.map((org) => <option key={org._id} value={org._id}>{org.name}</option>)}</select><select value={mediaKind} onChange={(e) => setMediaKind(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2.5"><option value="gallery">Gallery photo</option><option value="cover">Profile cover image</option></select><label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600"><ImagePlus size={18} />Choose a JPG, PNG, WEBP, or GIF (8 MB max)<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setImage(e.target.files?.[0] || null)} className="sr-only" /></label>{image && <p className="text-xs text-slate-500">{image.name}</p>}{mediaKind === 'gallery' && <input placeholder="Photo caption" value={caption} onChange={(e) => setCaption(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2.5" />}<button disabled={busy || !image} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-institute-blue hover:text-institute-blue disabled:opacity-60">Upload Media</button></form>
    </div>}
    <div><h3 className="mb-4 text-xl font-bold text-institute-ink">Upcoming Events</h3>{upcoming.length ? <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{upcoming.map((event) => <EventCard key={event._id} event={event} />)}</div> : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No upcoming events have been published.</p>}</div>
    <div><h3 className="mb-4 text-xl font-bold text-institute-ink">Past Events</h3>{past.length ? <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{past.map((event) => <EventCard key={event._id} event={event} completed />)}</div> : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Past event showcases will appear here.</p>}</div>
    {organizations.some((org) => org.coverImage?.url || org.gallery?.length) && <div><h3 className="mb-4 text-xl font-bold text-institute-ink">Committee & Club Galleries</h3><div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{organizations.filter((org) => org.coverImage?.url || org.gallery?.length).map((org) => <article key={org._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><h4 className="p-4 pb-3 font-bold text-institute-ink">{org.name}</h4>{org.coverImage?.url && <img src={org.coverImage.url} alt={`${org.name} cover`} className="h-36 w-full object-cover" />}<div className="grid grid-cols-3 gap-2 p-3">{org.gallery?.map((photo) => <img key={photo.publicId} src={photo.url} alt={photo.caption || org.name} title={photo.caption} className="h-24 w-full rounded-lg object-cover" />)}</div></article>)}</div></div>}
    {showFooter && <InstitutionalFooter role={user?.role} className="-mx-5 mt-10 sm:-mx-8" />}
  </section>;
}

export default EventsView;
