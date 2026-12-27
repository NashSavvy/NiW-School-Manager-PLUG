import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import '../styles/school-workspace.css';

type SchoolProfile = {
  School_ID: string;
  School_Code: string;
  School_Name: string;
  School_Motto: string;
  Region: string;
  District: string;
  Community: string;
  Street_Address: string;
  GhanaPostGPS: string;
  School_Phone: string;
  Alternate_Phone: string;
  Official_Email: string;
  Headteacher_Name: string;
  Headteacher_Position: string;
  Headteacher_Phone: string;
  Crest_Updated_At: string;
  Updated_At: string;
};

type SchoolProfileForm = {
  schoolMotto: string;
  district: string;
  streetAddress: string;
  schoolPhone: string;
  alternatePhone: string;
  officialEmail: string;
  headteacherName: string;
  headteacherPosition: string;
  headteacherPhone: string;
};

type CrestResponse = { hasCrest: boolean; dataUrl?: string; fileName?: string; updatedAt?: string };
type Feedback = { kind: 'success' | 'error' | 'processing'; message: string };

const EMPTY_FORM: SchoolProfileForm = {
  schoolMotto: '',
  district: '',
  streetAddress: '',
  schoolPhone: '',
  alternatePhone: '',
  officialEmail: '',
  headteacherName: '',
  headteacherPosition: '',
  headteacherPhone: ''
};

function csrfToken() {
  const item = document.cookie.split('; ').find((part) => part.startsWith('niw_school_csrf='));
  return item ? decodeURIComponent(item.split('=').slice(1).join('=')) : '';
}

async function schoolProfileRequest(url: string, method = 'GET', body?: Record<string, unknown>) {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-Niw-Csrf-Token': csrfToken() } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok !== true) {
    if (response.status === 401 || response.status === 403) window.location.assign('/login');
    throw new Error(payload.message || 'The school profile request could not be completed.');
  }
  return payload.data;
}

function formFromProfile(profile: SchoolProfile): SchoolProfileForm {
  return {
    schoolMotto: profile.School_Motto || '',
    district: profile.District || '',
    streetAddress: profile.Street_Address || '',
    schoolPhone: profile.School_Phone || '',
    alternatePhone: profile.Alternate_Phone || '',
    officialEmail: profile.Official_Email || '',
    headteacherName: profile.Headteacher_Name || '',
    headteacherPosition: profile.Headteacher_Position || '',
    headteacherPhone: profile.Headteacher_Phone || ''
  };
}

export default function SchoolProfilePanel() {
  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [form, setForm] = useState<SchoolProfileForm>(EMPTY_FORM);
  const [crest, setCrest] = useState('');
  const [crestUpdatedAt, setCrestUpdatedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  async function loadProfile() {
    setLoading(true);
    try {
      const [profileData, crestData] = await Promise.all([
        schoolProfileRequest('/api/school-admin/school-profile'),
        schoolProfileRequest('/api/school-admin/school-logo')
      ]) as [{ profile: SchoolProfile }, CrestResponse];
      setProfile(profileData.profile);
      setForm(formFromProfile(profileData.profile));
      setCrest(crestData.hasCrest ? String(crestData.dataUrl || '') : '');
      setCrestUpdatedAt(String(crestData.updatedAt || ''));
      setFeedback(null);
    } catch (error) {
      setFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'The school profile could not be loaded.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProfile();
  }, []);

  function updateField<K extends keyof SchoolProfileForm>(key: K, value: SchoolProfileForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFeedback({ kind: 'processing', message: 'Saving and verifying school profile changes…' });
    try {
      const result = await schoolProfileRequest('/api/school-admin/school-profile', 'PATCH', { profile: form }) as { profile: SchoolProfile };
      setProfile(result.profile);
      setForm(formFromProfile(result.profile));
      setFeedback({ kind: 'success', message: 'School profile saved and verified.' });
    } catch (error) {
      setFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'The school profile could not be saved.' });
    } finally {
      setSaving(false);
    }
  }

  async function uploadCrest(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFeedback({ kind: 'error', message: 'Choose a PNG, JPEG or WebP image.' });
      input.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({ kind: 'error', message: 'The school logo must not exceed 2 MB.' });
      input.value = '';
      return;
    }

    setUploading(true);
    setFeedback({ kind: 'processing', message: 'Uploading the school logo to this school’s private Crest folder…' });
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('The selected image could not be read.'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
      await schoolProfileRequest('/api/school-admin/school-logo', 'POST', {
        fileName: file.name,
        mimeType: file.type,
        base64
      });
      const refreshed = await schoolProfileRequest('/api/school-admin/school-logo') as CrestResponse;
      setCrest(refreshed.hasCrest ? String(refreshed.dataUrl || '') : '');
      setCrestUpdatedAt(String(refreshed.updatedAt || ''));
      setFeedback({ kind: 'success', message: 'School logo uploaded and verified.' });
    } catch (error) {
      setFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'The school logo could not be uploaded.' });
    } finally {
      setUploading(false);
      input.value = '';
    }
  }

  if (loading) return <section className="school-panel"><p className="learner-loading">Loading school identity and profile…</p></section>;
  if (!profile) {
    return (
      <section className="school-panel school-profile-panel">
        <div className="school-module-empty">
          <strong>School profile unavailable</strong>
          <p>{feedback?.message || 'The school profile could not be loaded.'}</p>
          <button type="button" className="button button--outline button--small" onClick={() => void loadProfile()}>Retry</button>
        </div>
      </section>
    );
  }

  return (
    <section className="school-panel school-profile-panel">
      <div className="school-panel-heading">
        <div>
          <h2>School Identity and Profile</h2>
          <p>Registration details are prefilled. Complete missing information and keep the school’s official profile current.</p>
        </div>
        <span className="school-module-count">{profile.School_Code}</span>
      </div>

      <form className="school-profile-form" onSubmit={saveProfile}>
        <div className="school-profile-section-grid">
          <section className="school-profile-section">
            <div className="academic-calendar-section-heading">
              <div><h3>School Identity</h3><p>Official identity details used on school documents.</p></div>
            </div>
            <label>Official school name<input value={profile.School_Name} readOnly /></label>
            <label>School code<input value={profile.School_Code} readOnly /></label>
            <label>School motto<input maxLength={200} value={form.schoolMotto} onChange={(event) => updateField('schoolMotto', event.target.value)} placeholder="Enter the school motto" /></label>
            <div className="school-profile-logo-row">
              <div className="school-profile-crest-frame">
                {crest ? <img src={crest} alt="Current school logo" /> : <span>No logo uploaded</span>}
              </div>
              <div className="school-profile-logo-copy">
                <strong>School logo</strong>
                <small>PNG, JPEG or WebP · Maximum 2 MB. The logo is stored privately in this school’s Crest folder.</small>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadCrest} disabled={uploading} aria-label="Upload school logo" />
                {uploading && <small>Uploading logo…</small>}
                {crestUpdatedAt && <small>Last updated: {crestUpdatedAt}</small>}
              </div>
            </div>
            <p className="school-profile-readonly-note">The official school name and School Code are anchored to the approved registration record. A legal-name change requires NiW review.</p>
          </section>

          <section className="school-profile-section">
            <div className="academic-calendar-section-heading">
              <div><h3>School Contact and Address</h3><p>Details used for school correspondence and official reports.</p></div>
            </div>
            <label>Operational district<input required maxLength={120} value={form.district} onChange={(event) => updateField('district', event.target.value)} /></label>
            <label>Physical address<textarea required maxLength={500} rows={3} value={form.streetAddress} onChange={(event) => updateField('streetAddress', event.target.value)} /></label>
            <label>Official email<input required type="email" maxLength={180} value={form.officialEmail} onChange={(event) => updateField('officialEmail', event.target.value)} /></label>
            <label>School contact number<input required type="tel" maxLength={40} value={form.schoolPhone} onChange={(event) => updateField('schoolPhone', event.target.value)} /></label>
            <label>Alternate contact number<input type="tel" maxLength={40} value={form.alternatePhone} onChange={(event) => updateField('alternatePhone', event.target.value)} /></label>
            <div className="school-profile-registration-details">
              <span><strong>Region:</strong> {profile.Region || '—'}</span>
              <span><strong>Community:</strong> {profile.Community || '—'}</span>
              <span><strong>GhanaPostGPS:</strong> {profile.GhanaPostGPS || '—'}</span>
            </div>
          </section>

          <section className="school-profile-section">
            <div className="academic-calendar-section-heading">
              <div><h3>School Administration</h3><p>Head of School details shown on official school documents.</p></div>
            </div>
            <label>Head of School name<input required maxLength={180} value={form.headteacherName} onChange={(event) => updateField('headteacherName', event.target.value)} /></label>
            <label>Head of School position<input required maxLength={120} value={form.headteacherPosition} onChange={(event) => updateField('headteacherPosition', event.target.value)} placeholder="e.g. Headteacher / Head of School" /></label>
            <label>Head of School contact number<input type="tel" maxLength={40} value={form.headteacherPhone} onChange={(event) => updateField('headteacherPhone', event.target.value)} /></label>
          </section>
        </div>

        <div className="school-profile-form-actions">
          <button type="submit" className="button button--primary" disabled={saving || uploading}>{saving ? 'Saving profile…' : 'Save school profile'}</button>
          {feedback && <p className={'staff-action-feedback is-' + feedback.kind} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.kind === 'processing' ? '◌ ' : feedback.kind === 'success' ? '✓ ' : '! '}{feedback.message}</p>}
        </div>
      </form>
    </section>
  );
}
