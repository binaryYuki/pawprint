import { queryOptions } from '@tanstack/react-query'

export type Kind = 'app' | 'api'

export interface Health {
  metric: string
  average: number
}

export interface NetworkRate {
  requests: number
  ok: number
}

export interface Overview {
  /** Signed-in email; empty when sign-in is off. */
  user: string
  projects: { name: string; kind: Kind; health: Health[]; network: NetworkRate | null }[]
  counts: { vitals: number; reports: number }
  /** Start of the counted period; null when the counts cover everything. */
  since: string | null
  can_manage: boolean
  self_report_url: string
}

export interface ProjectInfo {
  name: string
  user: string
  kind: Kind
  /** Opaque ingestion token; empty when the server has no project store. */
  token: string
  /** Whether /<kind>/<name> ingestion URLs still work. */
  name_urls: boolean
  can_manage: boolean
  flushing: boolean
  self_report_url: string
}

export interface NetworkDay {
  day: string
  requests: number
  ok: number
  reports: number
}

export interface Breakdown {
  key: string
  reports: number
  estimated: number
}

/** A Report-To entry. Its contents come from untrusted browsers. */
export interface ReportToEntry {
  id: number
  created_at: string
  report_type: string
  document_uri?: string
  blocked_uri?: string
  violated_directive?: string
  effective_directive?: string
  source_file?: string
  line_number?: number
  status_code?: number
  nel_type?: string
  phase?: string
  elapsed_time?: number
  method?: string
  server_ip?: string
  client_ip?: string
}

/** A Reporting API entry. Its contents come from untrusted browsers. */
export interface SecurityReport {
  id: number
  created_at: string
  report_type: string
  url?: string
  document_uri?: string
  blocked_uri?: string
  violated_directive?: string
  effective_directive?: string
  source_file?: string
  line_number?: number
  message?: string
  status_code?: number
}

export interface NetworkSummary {
  days: NetworkDay[] | null
  requests: number
  ok: number
  avg_elapsed_ok: number
  avg_elapsed_failed: number
  by_type: Breakdown[] | null
  by_phase: Breakdown[] | null
  by_url: Breakdown[] | null
  recent_failures: ReportToEntry[] | null
}

export interface Vitals {
  averages: { name: string; value: number }[] | null
  summaries: { day: string; name: string; value: number }[] | null
}

export interface Reports {
  counts: { day: string; report_type: string; count: number }[] | null
  recent_reports: SecurityReport[] | null
  recent_report_to: ReportToEntry[] | null
  top_directives: { directive: string; count: number }[] | null
}

export class HTTPError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(path + ' answered ' + status)
  }
}

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { Accept: 'application/json' } })
  if (res.status === 401) {
    // The session ended; reloading sends the user through sign-in.
    location.reload()
  }
  if (!res.ok) throw new HTTPError(res.status, path)
  return res.json() as Promise<T>
}

const enc = encodeURIComponent

export const overviewQuery = queryOptions({
  queryKey: ['overview'],
  queryFn: () => getJSON<Overview>('/api/overview'),
})

export const projectQuery = (name: string) =>
  queryOptions({
    queryKey: ['project', name],
    queryFn: () => getJSON<ProjectInfo>('/api/projects/' + enc(name)),
    // While data is being cleared, keep asking until it is done.
    refetchInterval: (query) => (query.state.data?.flushing ? 3000 : false),
  })

export const networkQuery = (name: string) =>
  queryOptions({
    queryKey: ['network', name],
    queryFn: () => getJSON<NetworkSummary>('/api/network/' + enc(name)),
  })

export const vitalsQuery = (name: string) =>
  queryOptions({
    queryKey: ['vitals', name],
    queryFn: () => getJSON<Vitals>('/api/vitals/' + enc(name)),
  })

export const reportsQuery = (name: string) =>
  queryOptions({
    queryKey: ['reports', name],
    queryFn: () => getJSON<Reports>('/api/reports/' + enc(name)),
  })
