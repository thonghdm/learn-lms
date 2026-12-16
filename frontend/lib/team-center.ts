import { downloadBlob, extractFilename } from "./blob-utils";
import api from './api';
import type { TeamScopeSummary, TeamFilters, UnitReportResponse, RepeatViewsReportResponse, SatisfactionReportResponse, TeamCertificatesResponse, TeamCertificatePreview, TeamQuery, TeamReportName } from '@/types/team-center';

const config = (token: string, params?: TeamQuery) => ({ headers: { Authorization: `Bearer ${token}` }, params });
async function get<T>(path: string, token: string, query?: TeamQuery, signal?: AbortSignal) {
  return (await api.get<T>(`/team-center/${path}`, { ...config(token, query), signal })).data;
}
export const fetchTeamScope = (token: string, signal?: AbortSignal) => get<TeamScopeSummary>('scope', token, undefined, signal);
export const fetchTeamFilters = (token: string, signal?: AbortSignal) => get<TeamFilters>('filters', token, undefined, signal);
export const fetchTeamUnits = (token: string, q?: TeamQuery, signal?: AbortSignal) => get<UnitReportResponse>('reports/units', token, q, signal);
export const fetchTeamRepeatViews = (token: string, q?: TeamQuery, signal?: AbortSignal) => get<RepeatViewsReportResponse>('reports/repeat-views', token, q, signal);
export const fetchTeamSatisfaction = (token: string, q?: TeamQuery, signal?: AbortSignal) => get<SatisfactionReportResponse>('reports/satisfaction', token, q, signal);
export const fetchTeamCertificates = (token: string, q?: TeamQuery, signal?: AbortSignal) => get<TeamCertificatesResponse>('certificates', token, q, signal);
export const fetchTeamCertificatePreview = (token: string, id: string, signal?: AbortSignal) => get<TeamCertificatePreview>(`certificates/${encodeURIComponent(id)}/preview`, token, undefined, signal);
export async function reviewTeamCertificate(token: string, id: string, action: 'approve' | 'reject', reviewNote: string) {
  await api.post(`/team-center/certificates/${encodeURIComponent(id)}/${action}`, { reviewNote }, config(token));
}
export async function exportTeamReportCsv(token: string, report: TeamReportName, query?: TeamQuery, locale = 'vi', signal?: AbortSignal) {
  const params = { ...query, locale };
  delete params.page;
  delete params.pageSize;
  const response = await api.get<Blob>(`/team-center/reports/${report}/export.csv`, { ...config(token, params), responseType: 'blob', timeout: 60_000, signal });
  if (!/^text\/csv(?:;|$)/i.test(String(response.headers["content-type"] ?? ""))) throw new Error();
  downloadBlob(response.data, extractFilename(response.headers["content-disposition"], report + ".csv"));
}

// Short-lived, bounded cache for navigation mounts; never used to authorize a page/action.
let navScope: { userId: string; expires: number; request: Promise<TeamScopeSummary> } | undefined;
export function clearTeamNavScopeCache() {
  navScope = undefined;
}
export function fetchTeamNavScope(userId: string, token: string, signal?: AbortSignal) {
  if (signal) return fetchTeamScope(token, signal);
  if (navScope?.userId === userId && navScope.expires > Date.now()) return navScope.request;
  const entry = { userId, expires: Date.now() + 30_000, request: fetchTeamScope(token) };
  navScope = entry;
  entry.request.catch(() => { if (navScope === entry) navScope = undefined; });
  return entry.request;
}
