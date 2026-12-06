/** Google's Core Web Vitals thresholds: at or below `good` is good, above
 *  `poor` is poor, in between needs improvement. */
export const VITALS = {
  LCP: { label: '最大内容绘制', good: 2500, poor: 4000, unit: 'ms' },
  INP: { label: '交互响应', good: 200, poor: 500, unit: 'ms' },
  CLS: { label: '布局偏移', good: 0.1, poor: 0.25, unit: '' },
  FCP: { label: '首次内容绘制', good: 1800, poor: 3000, unit: 'ms' },
  TTFB: { label: '首字节时间', good: 800, poor: 1800, unit: 'ms' },
} as const

export type Metric = keyof typeof VITALS
export const METRICS = Object.keys(VITALS) as Metric[]
export const isMetric = (name: string): name is Metric => name in VITALS

export type Tone = 'green' | 'amber' | 'red'

export interface Rating {
  text: string
  tone: Tone
  /** A CSS colour for chart marks. */
  color: string
  /** A CSS colour for text, readable on any surface. */
  ink: string
}

export const RATINGS = {
  good: { text: '良好', tone: 'green', color: 'var(--mark-good)', ink: 'var(--green-11)' },
  okay: { text: '待改进', tone: 'amber', color: 'var(--mark-okay)', ink: 'var(--amber-11)' },
  poor: { text: '较差', tone: 'red', color: 'var(--mark-poor)', ink: 'var(--red-11)' },
} as const satisfies Record<string, Rating>

export function rateVital(metric: Metric, value: number): Rating {
  const t = VITALS[metric]
  if (value <= t.good) return RATINGS.good
  if (value <= t.poor) return RATINGS.okay
  return RATINGS.poor
}

/** Success rates: two nines is good, below 95% is poor. */
export function rateSuccess(rate: number): Rating {
  if (rate >= 0.99) return RATINGS.good
  if (rate >= 0.95) return RATINGS.okay
  return RATINGS.poor
}

export const formatMs = (ms: number) =>
  ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms'

export function formatVital(metric: Metric, value: number) {
  return VITALS[metric].unit === 'ms' ? formatMs(value) : value.toFixed(3)
}

/** 0.98765 -> "98.8%"; keeps two decimals near the ends, where they matter. */
export function formatPercent(fraction: number) {
  const pct = fraction * 100
  return (pct >= 99 || pct <= 1 ? pct.toFixed(2) : pct.toFixed(1)) + '%'
}

export const formatCount = (n: number) => Math.round(n).toLocaleString('zh-CN')

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

/** The ranges the panels offer. Short ones are cut into hours, long ones
 *  into days; `count` is how many of those make up the range. */
export const RANGES = {
  '24h': { label: '24 小时', hourly: true, count: 24 },
  '7d': { label: '7 天', hourly: true, count: 7 * 24 },
  '30d': { label: '30 天', hourly: false, count: 30 },
  '90d': { label: '90 天', hourly: false, count: 90 },
} as const

export const isRange = (v: unknown): v is keyof typeof RANGES => typeof v === 'string' && v in RANGES

/**
 * The buckets of a range, oldest first, keyed the way the server keys them:
 * a UTC day "2006-01-02" or hour "2006-01-02T15:00:00Z". Empty buckets get a
 * place on the axis too.
 */
export function bucketAxis(range: keyof typeof RANGES) {
  const { hourly, count } = RANGES[range]
  const now = new Date()
  return Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i
    if (hourly) {
      const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours() - back))
      return t.toISOString().slice(0, 13) + ':00:00Z'
    }
    const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back))
    return t.toISOString().slice(0, 10)
  })
}

/** A bucket key for people: an hour in local time, a day as it is. */
export function bucketLabel(key: string) {
  if (key.length <= 10) return key
  return new Date(key).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/**
 * An address with its host part starred out, for showing on screen:
 * 203.0.113.87 -> 203.0.*.*, 2001:db8:85a3::7348 -> 2001:db8:*.
 */
export function maskIP(ip: string) {
  if (ip.includes(':')) return ip.split(':').slice(0, 2).join(':') + ':*'
  const parts = ip.split('.')
  return parts.length === 4 ? parts[0] + '.' + parts[1] + '.*.*' : ip
}

/** "enforce" -> 已拦截, "report"/"reporting" -> 仅报告. */
export function dispositionLabel(d: string | undefined) {
  if (!d) return null
  return d.startsWith('report') ? '仅报告' : d === 'enforce' ? '已拦截' : d
}

const TYPE_LABELS: Record<string, string> = {
  csp: 'CSP 违规',
  'csp-violation': 'CSP 违规',
  deprecation: '弃用 API',
  intervention: '浏览器干预',
  crash: '页面崩溃',
  coep: 'COEP 违规',
  coop: 'COOP 违规',
  'permissions-policy-violation': '权限策略',
  'document-policy-violation': '文档策略',
  'network-error': '网络错误',
  'integrity-violation': '完整性违规',
  'expect-ct': 'Expect-CT',
}
export const typeLabel = (t: string) => TYPE_LABELS[t] || t || '未知'

const NEL_TYPES: Record<string, string> = {
  ok: '成功',
  'dns.unreachable': 'DNS 服务器不可达',
  'dns.name_not_resolved': '域名解析失败',
  'dns.failed': 'DNS 失败',
  'dns.address_changed': 'DNS 地址变化',
  'tcp.timed_out': '连接超时',
  'tcp.closed': '连接被关闭',
  'tcp.reset': '连接被重置',
  'tcp.refused': '连接被拒绝',
  'tcp.aborted': '连接中止',
  'tcp.address_invalid': '地址无效',
  'tcp.address_unreachable': '地址不可达',
  'tcp.failed': 'TCP 失败',
  'tls.version_or_cipher_mismatch': 'TLS 版本或加密套件不匹配',
  'tls.bad_client_auth_cert': 'TLS 客户端证书错误',
  'tls.cert.name_invalid': '证书域名不匹配',
  'tls.cert.date_invalid': '证书过期或未生效',
  'tls.cert.authority_invalid': '证书颁发机构不受信任',
  'tls.cert.invalid': '证书无效',
  'tls.cert.revoked': '证书已吊销',
  'tls.cert.pinned_key_not_in_cert_chain': '证书固定不匹配',
  'tls.protocol.error': 'TLS 协议错误',
  'tls.failed': 'TLS 失败',
  'http.error': 'HTTP 错误',
  'http.protocol.error': 'HTTP 协议错误',
  'http.response.invalid': '响应无效',
  'http.response.redirect_loop': '重定向循环',
  'http.failed': 'HTTP 失败',
  abandoned: '用户中止',
  unknown: '未知',
}
export const nelLabel = (t: string | undefined) => (t && NEL_TYPES[t]) || t || '未知'

const PHASES: Record<string, string> = { dns: 'DNS 解析', connection: '建立连接', application: '应用层' }
export const phaseLabel = (p: string) => PHASES[p] || p || '未知'
