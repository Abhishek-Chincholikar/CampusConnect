import { useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { API_BASE_URL } from '../config.js';
import { authFetch } from '../api/authFetch.js';

function ProfilePhotoUpload({ session, onUploaded }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const response = await authFetch(`${API_BASE_URL}/auth/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.token}` },
        body: formData,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'Profile photo upload failed.');
      onUploaded({ ...session.user, avatarUrl: body.data.avatarUrl, avatarPublicId: body.data.avatarPublicId });
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  return <div>
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-institute-blue hover:text-institute-blue">
      <ImagePlus size={15} />{busy ? 'Uploading…' : 'Update photo'}
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={upload} disabled={busy} className="sr-only" />
    </label>
    {error && <p className="mt-2 text-xs text-cardinal-700">{error}</p>}
  </div>;
}

export default ProfilePhotoUpload;
