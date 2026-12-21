import { useCallback, useEffect, useState } from 'react';
import CentralLayout from '../components/central/CentralLayout';
import { centralApi } from '../services/centralApi';
import type { ApplicationListResponse, ApplicationStats, SchoolApplicationSummary } from '../domain/central';

const EMPTY_STATS: ApplicationStats = { total: 0, SUBMITTED: 0, UNDER_REVIEW: 0, CLARIFICATION_REQUESTED: 0, APPROVED: 0, REJECTED: 0 };
const STATUSES = [
  ['ALL', 'All applications'],
  ['SUBMITTED', 'Awaiting review'],
  ['UNDER_REVIEW', 'Under review'],
  ['CLARIFICATION_REQUESTED', 'Clarification requested'],
  ['APPROVED', 'Approved'],
  ['REJECTED', 'Rejected'],
];

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ApplicationQueue() {
  const [applications, setApplications] = useState<SchoolApplicationSummary[]>([]);
  const [stats, setStats] = useState<ApplicationStats>(EMPTY_STATS);
  const [status, setStatus] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    const query = new URLSearchParams({ status, search, page: String(page), pageSize: String(pageSize) });
    try {
      const result = await centralApi<ApplicationListResponse>(`/api/central/applications/list?${query.toString()}`);
      setApplications(result.items || []);
      setStats(result.stats || EMPTY_STATS);
      setTotal(result.total || 0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load school applications.');
    } finally {
      setBusy(false);
    }
  }, [status, search, page, pageSize]);

  useEffect(() => { void load(); }, [load]);

  const applySearch = () => { setPage(1); setSearch(searchInput.trim()); };
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <CentralLayout active="applications" title="School applications" subtitle="Review school registration applications in the private NiW queue.">
      <div className="application-stat-strip">
        <div><span>All visible</span><strong>{busy ? '—' : stats.total}</strong></div>
        <div><span>Awaiting review</span><strong>{busy ? '—' : stats.SUBMITTED}</strong></div>
        <div><span>Under review</span><strong>{busy ? '—' : stats.UNDER_REVIEW}</strong></div>
        <div><span>Clarification</span><strong>{busy ? '—' : stats.CLARIFICATION_REQUESTED}</strong></div>
      </div>

      <section className="central-panel application-queue-panel">
        <div className="central-panel-heading"><div><h2>Application queue</h2><p>Only applications within your central access permissions are shown.</p></div><span className="queue-count">{total} record{total === 1 ? '' : 's'}</span></div>
        <div className="application-filters">
          <div className="application-search"><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') applySearch(); }} placeholder="Search school, reference, district or region" aria-label="Search applications" /><button type="button" onClick={applySearch}>Search</button></div>
          <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} aria-label="Filter by application status">
            {STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {error && <div className="form-notice form-notice--error">{error}</div>}
        {busy ? <div className="central-empty">Loading the private application queue…</div> : applications.length === 0 ? (
          <div className="central-empty central-empty--large"><span>▤</span><strong>No applications found</strong><small>There are no applications matching the selected filters or within your assigned review scope.</small></div>
        ) : (
          <div className="central-table-wrap"><table className="central-table application-table">
            <thead><tr><th>School and reference</th><th>School location</th><th>Education levels</th><th>Submitted</th><th>Status</th><th /></tr></thead>
            <tbody>{applications.map((application) => (
              <tr key={application.applicationId}>
                <td><strong>{application.school.schoolFullName}</strong><small>{application.applicationReference}</small></td>
                <td>{application.school.community}, {application.school.district}<small>{application.school.region}</small></td>
                <td>{(application.school.educationLevels || []).join(', ') || '—'}</td>
                <td>{formatDate(application.submittedAt)}</td>
                <td><span className={`application-status status-${application.status.toLowerCase()}`}>{application.status.replaceAll('_', ' ')}</span></td>
                <td><a className="central-row-link" href={`/control-centre/applications/${encodeURIComponent(application.applicationId)}`}>Open →</a></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <div className="application-pagination"><span>Showing {applications.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)} of {total}</span><div><button type="button" className="button button--outline button--small" disabled={page <= 1 || busy} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><span>Page {page} of {pageCount}</span><button type="button" className="button button--outline button--small" disabled={page >= pageCount || busy} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
      </section>
    </CentralLayout>
  );
}
