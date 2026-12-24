import type { SchoolApplicationDraft } from '../domain/school';

export interface SchoolApplicationSubmissionResult {
  ok: true;
  applicationReference: string;
  statusAccessCode: string;
  status: 'SUBMITTED';
  submittedAt: string;
}

export async function submitSchoolApplication(
  application: SchoolApplicationDraft,
): Promise<SchoolApplicationSubmissionResult> {
  const response = await fetch('/api/registration/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(application),
  });

  const result = (await response.json().catch(() => ({}))) as
    | SchoolApplicationSubmissionResult
    | { ok: false; message?: string };

  if (!response.ok || !result.ok) {
    throw new Error('message' in result && result.message
      ? result.message
      : 'Your application could not be submitted. Please try again.');
  }

  return result;
}
