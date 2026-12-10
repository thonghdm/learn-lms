import api from './api';
import type { TeamScopeSummary, TeamFilters, UnitReportResponse, RepeatViewsReportResponse, SatisfactionReportResponse, TeamCertificatesResponse, TeamCertificatePreview, TeamQuery, TeamReportName } from '@/types/team-center';

const config = (token: string, params?: TeamQuery) => ({ headers: { Authorization: `Bearer ${token}` }, params });
async function get<T>(path: string, token: string, query?: TeamQuery) {
  return (await api.get<T>(`/team-center/${path}`, config(token, query))).data;
}
export const fetchTeamScope = (token: string) => get<TeamScopeSummary>('scope', token);
export const fetchTeamFilters = (token: string) => get<TeamFilters>('filters', token);
export const fetchTeamUnits = (token: string, q?: TeamQuery) => get<UnitReportResponse>('reports/units', token, q);
export const fetchTeamRepeatViews = (token: string, q?: TeamQuery) => get<RepeatViewsReportResponse>('reports/repeat-views', token, q);
export const fetchTeamSatisfaction = (token: string, q?: TeamQuery) => get<SatisfactionReportResponse>('reports/satisfaction', token, q);
export const fetchTeamCertificates = (token: string, q?: TeamQuery) => get<TeamCertificatesResponse>('certificates', token, q);
export const fetchTeamCertificatePreview = (token: string, id: string) => get<TeamCertificatePreview>(`certificates/${encodeURIComponent(id)}/preview`, token);
export async function reviewTeamCertificate(token: string, id: string, action: 'approve' | 'reject', reviewNote: string) {
  await api.post(`/team-center/certificates/${encodeURIComponent(id)}/${action}`, { reviewNote }, config(token));
}
export async function exportTeamReportCsv(token: string, report: TeamReportName, query?: TeamQuery, locale = 'vi') {
  const params = { ...query, locale };
  const response = await api.get<Blob>(`/team-center/reports/${report}/export.csv`, { ...config(token, params), responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Short-lived, bounded cache for navigation mounts; never used to authorize a page/action.
let navScope: { userId: string; expires: number; request: Promise<TeamScopeSummary> } | undefined;
export function fetchTeamNavScope(userId: string, token: string) {
  if (navScope?.userId === userId && navScope.expires > Date.now()) return navScope.request;
  const entry = { userId, expires: Date.now() + 30_000, request: fetchTeamScope(token) };
  navScope = entry;
  entry.request.catch(() => { if (navScope === entry) navScope = undefined; });
  return entry.request;
}
