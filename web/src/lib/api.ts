import { queryOptions } from '@tanstack/react-query'

export type Kind = 'app' | 'api'

export interface Health {
  metric: string
  /** 28-day 75th percentile. */
  p75: number
}

/** 30-day estimated volume; `failed` leaves out 4xx responses. */
export interface NetworkRate {
  requests: number
  failed: number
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

/** The time ranges the panels offer; the short ones are cut into hours. */
export type Range = '24h' | '7d' | '30d' | '90d'

export interface NetworkBucket {
  /** UTC day "2006-01-02" or hour "2006-01-02T15:00:00Z". */
  bucket: string
  requests: number
  failed: number
  client_errors: number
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
  original_policy?: string
  source_file?: string
  line_number?: number
  column_number?: number
  status_code?: number
  nel_type?: string
  phase?: string
  elapsed_time?: number
  sampling_fraction?: number
  method?: string
  protocol?: string
  server_ip?: string
  client_ip?: string
  user_agent?: string
  browser?: string
  referrer?: string
  disposition?: string
  sample?: string
  /** JSON: {"request":{...},"response":{...}}. */
  headers?: string
  raw_json?: string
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
  column_number?: number
  message?: string
  status_code?: number
  user_agent?: string
  browser?: string
  referrer?: string
  disposition?: string
  sample?: string
  raw_json?: string
}

export interface NetworkSummary {
  hourly: boolean
  buckets: NetworkBucket[] | null
  requests: number
  /** 5xx and network-level failures. */
  failed: number
  /** 4xx responses, which do not count against the success rate. */
  client_errors: number
  /** Duration of successful requests in ms; null without any. */
  elapsed: { p50: number; p95: number; p99: number } | null
  by_type: Breakdown[] | null
  by_phase: Breakdown[] | null
  by_url: Breakdown[] | null
  by_status: Breakdown[] | null
  by_server_ip: Breakdown[] | null
  by_protocol: Breakdown[] | null
  by_browser: Breakdown[] | null
  by_referrer: Breakdown[] | null
  recent_failures: ReportToEntry[] | null
  recent_client_errors: ReportToEntry[] | null
}

export interface Vitals {
  hourly: boolean
  stats: { name: string; p75: number; p99: number; count: number }[] | null
  /** 75th percentile per bucket. */
  series: { bucket: string; name: string; value: number }[] | null
}

/** Every report of the same problem, counted. */
export interface ReportIssue {
  report_type: string
  directive: string
  blocked_uri: string
  source_file: string
  message: string
  disposition: string
  count: number
  first_seen: string
  last_seen: string
}

export interface Reports {
  hourly: boolean
  counts: { bucket: string; report_type: string; count: number }[] | null
  issues: ReportIssue[] | null
  recent_reports: SecurityReport[] | null
  recent_report_to: ReportToEntry[] | null
  top_directives: { directive: string; count: number }[] | null
  /** Reports browser extensions caused, hidden unless asked for. */
  extensions: number
  includes_extensions: boolean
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

export const networkQuery = (name: string, range: Range) =>
  queryOptions({
    queryKey: ['network', name, range],
    queryFn: () => getJSON<NetworkSummary>('/api/network/' + enc(name) + '?range=' + range),
  })

export const vitalsQuery = (name: string, range: Range) =>
  queryOptions({
    queryKey: ['vitals', name, range],
    queryFn: () => getJSON<Vitals>('/api/vitals/' + enc(name) + '?range=' + range),
  })

export const reportsQuery = (name: string, range: Range, extensions: boolean) =>
  queryOptions({
    queryKey: ['reports', name, range, extensions],
    queryFn: () =>
      getJSON<Reports>('/api/reports/' + enc(name) + '?range=' + range + (extensions ? '&extensions=1' : '')),
  })
