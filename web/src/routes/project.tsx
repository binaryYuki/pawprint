import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { createColumnHelper } from '@tanstack/react-table'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BarChart, BarList, Sparkline, StatusStrip } from '@/components/charts'
import { CopyButton, CopyText } from '@/components/copy'
import { DataTable, type Features } from '@/components/data-table'
import { Detail } from '@/components/detail'
import { Page, Section, Skeleton } from '@/components/layout'
import { SelfReport } from '@/components/self-report'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle, Empty, Stat } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { Segmented } from '@/components/ui/segmented'
import { Tooltip } from '@/components/ui/tooltip'
import {
  networkQuery,
  projectQuery,
  reportsQuery,
  vitalsQuery,
  type Breakdown,
  type NetworkSummary,
  type ProjectInfo,
  type Range,
  type ReportIssue,
  type ReportToEntry,
  type Reports,
  type SecurityReport,
  type Vitals,
} from '@/lib/api'
import {
  bucketAxis,
  bucketLabel,
  dispositionLabel,
  formatCount,
  formatMs,
  formatPercent,
  formatTime,
  formatVital,
  maskIP,
  METRICS,
  nelLabel,
  phaseLabel,
  RANGES,
  rateSuccess,
  rateVital,
  RATINGS,
  typeLabel,
  VITALS,
} from '@/lib/format'

const route = getRouteApi('/view/$service')

const RANGE_OPTIONS = (Object.keys(RANGES) as Range[]).map((value) => ({ value, label: RANGES[value].label }))

export function ProjectPage() {
  const { service } = route.useParams()
  const { error, flushed, range = '30d' } = route.useSearch()
  const navigate = route.useNavigate()
  const [extensions, setExtensions] = useState(false)

  const project = useQuery(projectQuery(service))
  const info = project.data
  const isSite = info?.kind !== 'api'

  // Changing the range keeps the previous numbers on screen until the new
  // ones arrive, instead of collapsing the page to placeholders.
  const keep = <T,>(previous: T | undefined) => previous
  const network = useQuery({ ...networkQuery(service, range), placeholderData: keep })
  const vitals = useQuery({ ...vitalsQuery(service, range), enabled: !!info && isSite, placeholderData: keep })
  const reports = useQuery({
    ...reportsQuery(service, range, extensions),
    enabled: !!info && isSite,
    placeholderData: keep,
  })

  // A project with no data yet most needs the setup instructions.
  const settled = !!info && !network.isPending && (!isSite || (!vitals.isPending && !reports.isPending))
  const hasData = hasNetwork(network.data) || !!vitals.data?.stats?.length || hasReports(reports.data)
  const showNetwork = !isSite || network.isError || hasNetwork(network.data)

  return (
    <Page user={info?.user} crumb={<span className="truncate font-medium">{service}</span>}>
      <SelfReport url={info?.self_report_url} />
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{service}</h1>
            {!info ? null : info.kind === 'api' ? (
              <Tooltip content="只接收网络错误（NEL）报告">
                <Badge tone="violet">纯 API</Badge>
              </Tooltip>
            ) : (
              <Badge>网站</Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-11">
            {!info
              ? ' '
              : info.kind === 'api'
                ? '浏览器对这个 API 的请求成功率，来自网络错误日志（NEL）。'
                : '真实用户的性能指标、浏览器报告和网络状况。'}
          </p>
        </div>
        <Segmented
          label="时间范围"
          value={range}
          options={RANGE_OPTIONS}
          onChange={(next) => void navigate({ search: (prev) => ({ ...prev, range: next }), replace: true })}
        />
      </header>

      {info ? (
        <nav
          aria-label="本页内容"
          className="sticky top-14 z-20 -mx-5 mb-8 flex gap-1 overflow-x-auto border-b border-slate-6 bg-canvas/80 px-5 backdrop-blur-md"
        >
          {[
            showNetwork && { id: 'network', label: '网络' },
            isSite && { id: 'vitals', label: '性能指标' },
            isSite && { id: 'reports', label: '浏览器报告' },
            { id: 'setup', label: '接入方法' },
            info.can_manage && { id: 'danger', label: '危险操作' },
          ]
            .filter((x) => !!x)
            .map((x) => (
              <a
                key={x.id}
                href={'#' + x.id}
                className="-mb-px border-b-2 border-transparent px-2.5 py-2.5 text-sm whitespace-nowrap text-slate-11 transition-colors hover:border-slate-8 hover:text-slate-12"
              >
                {x.label}
              </a>
            ))}
        </nav>
      ) : null}

      <main className="space-y-12">
        {error ? <Alert tone="error">操作没有成功，请稍后再试。</Alert> : null}
        {info?.flushing ? (
          <Alert>正在后台清空数据，完成后这里会自动更新。期间收到的新上报会保留。</Alert>
        ) : flushed ? (
          <Alert>数据已清空。</Alert>
        ) : null}

        {project.isError ? (
          <Alert tone="error">项目信息加载失败，请刷新重试。</Alert>
        ) : !info ? (
          <div className="space-y-3">
            <Skeleton />
            <Skeleton className="h-48" />
          </div>
        ) : (
          <>
            <Network kind={info.kind} range={range} query={network} />
            {isSite ? (
              <>
                <VitalsSection range={range} query={vitals} />
                <ReportsSection
                  range={range}
                  query={reports}
                  extensions={extensions}
                  onExtensions={setExtensions}
                />
              </>
            ) : null}
            <Setup info={info} openWhenEmpty={settled && !hasData} />
            {info.can_manage ? <DangerZone info={info} /> : null}
          </>
        )}
      </main>
    </Page>
  )
}

const hasNetwork = (d: NetworkSummary | undefined) => !!d && d.requests > 0
const hasReports = (d: Reports | undefined) =>
  !!d && (!!d.counts?.length || !!d.recent_reports?.length || !!d.recent_report_to?.length || d.extensions > 0)

type Query<T> = { data: T | undefined; isPending: boolean; isError: boolean; isPlaceholderData: boolean }

const rangeNote = (range: Range) => '近 ' + RANGES[range].label

/** Dims a section while a newly picked range is still loading. */
const stale = (q: { isPlaceholderData: boolean }) => (q.isPlaceholderData ? 'opacity-60 transition-opacity' : '')

// ---- Network (NEL) --------------------------------------------------------

const failureColumn = createColumnHelper<Features, ReportToEntry>()
const failureColumns = failureColumn.columns([
  failureColumn.accessor('created_at', {
    header: '时间',
    cell: (c) => <Time iso={c.getValue()} />,
  }),
  failureColumn.accessor((r) => nelLabel(r.nel_type), {
    id: 'error',
    header: '错误',
    cell: (c) => (
      <span title={c.row.original.nel_type}>
        {c.getValue()}
        {c.row.original.status_code ? <Badge className="ml-2">{c.row.original.status_code}</Badge> : null}
      </span>
    ),
  }),
  failureColumn.accessor((r) => (r.method ? r.method + ' ' : '') + (r.document_uri || '—'), {
    id: 'where',
    header: '地址',
    cell: (c) => (
      <span className="text-slate-11" title={c.getValue()}>
        {c.getValue()}
      </span>
    ),
  }),
  failureColumn.accessor((r) => r.client_ip ?? '', {
    id: 'client_ip',
    header: '请求者 IP',
    cell: (c) =>
      c.getValue() ? (
        <CopyText text={c.getValue()} display={maskIP(c.getValue())} className="font-mono text-xs text-slate-11" />
      ) : (
        <span className="text-slate-10">—</span>
      ),
  }),
  failureColumn.accessor((r) => r.elapsed_time ?? 0, {
    id: 'elapsed',
    header: '耗时',
    cell: (c) => <span className="text-slate-11">{c.getValue() ? formatMs(c.getValue()) : '—'}</span>,
  }),
])
const failureWidths = { created_at: 'w-36', error: 'w-52', client_ip: 'w-36', elapsed: 'w-24' }

/** The other ways to slice failures, one at a time. */
const DIMENSIONS = [
  { key: 'by_status', label: '状态码', show: (k: string) => 'HTTP ' + k },
  { key: 'by_server_ip', label: '服务器 IP', show: (k: string) => k },
  { key: 'by_protocol', label: '协议', show: (k: string) => k },
  { key: 'by_browser', label: '浏览器', show: (k: string) => k },
  { key: 'by_referrer', label: '来源页面', show: (k: string) => k },
] as const satisfies { key: keyof NetworkSummary; label: string; show: (k: string) => string }[]

function Network({ kind, range, query }: { kind: ProjectInfo['kind']; range: Range; query: Query<NetworkSummary> }) {
  const data = query.data
  const [list, setList] = useState<'failed' | 'client'>('failed')
  const [dimension, setDimension] = useState<(typeof DIMENSIONS)[number]['key']>('by_status')
  const [open, setOpen] = useState<ReportToEntry | null>(null)
  const failures = useMemo(() => data?.recent_failures ?? [], [data])
  const clientErrors = useMemo(() => data?.recent_client_errors ?? [], [data])

  // A website without NEL data does not need the panel at all.
  if (kind !== 'api' && !query.isError && !hasNetwork(data)) return null

  const rows = list === 'failed' ? failures : clientErrors
  const active = DIMENSIONS.find((d) => d.key === dimension) ?? DIMENSIONS[0]
  const bars = (items: Breakdown[] | null, show: (k: string) => string) =>
    (items ?? []).map((r) => ({ label: show(r.key) || '—', count: r.reports }))

  return (
    <Section id="network" title="网络" note={rangeNote(range) + '，按浏览器采样率估算'}>
      {query.isError ? (
        <Alert tone="error">网络数据加载失败，请刷新重试。</Alert>
      ) : query.isPending ? (
        <Skeleton className="h-48" />
      ) : !data || !hasNetwork(data) ? (
        <Empty>
          这段时间没有收到网络报告。按下面的接入方法给响应加上 NEL 头，之后浏览器对它的请求会被抽样上报。
        </Empty>
      ) : (
        <div className={'space-y-3 ' + stale(query)}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="成功率" hint="4xx 不计入失败">
              <span style={{ color: rateSuccess(1 - data.failed / data.requests).ink }}>
                {formatPercent(1 - data.failed / data.requests)}
              </span>
            </Stat>
            <Stat
              label="估算请求数"
              hint={'收到 ' + formatCount((data.buckets ?? []).reduce((n, b) => n + b.reports, 0)) + ' 条报告'}
            >
              {formatCount(data.requests)}
            </Stat>
            <Stat
              label="失败请求"
              hint={'另有 ' + formatCount(data.client_errors) + ' 次 4xx 客户端错误'}
            >
              {formatCount(data.failed)}
            </Stat>
            <Stat
              label="成功请求耗时 P50"
              hint={data.elapsed ? 'P95 ' + formatMs(data.elapsed.p95) + ' · P99 ' + formatMs(data.elapsed.p99) : undefined}
            >
              {data.elapsed ? formatMs(data.elapsed.p50) : '—'}
            </Stat>
          </div>

          <Card className="p-4">
            <SuccessChart range={range} buckets={data.buckets ?? []} />
          </Card>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card className="p-4">
              <CardTitle className="mb-3">失败类型</CardTitle>
              <BarList color="bg-red-9" empty="没有失败" rows={bars(data.by_type, nelLabel)} />
            </Card>
            <Card className="p-4">
              <CardTitle className="mb-3">失败阶段</CardTitle>
              <BarList color="bg-red-9" empty="没有失败" rows={bars(data.by_phase, phaseLabel)} />
            </Card>
            <Card className="p-4">
              <CardTitle className="mb-3">失败最多的地址</CardTitle>
              <BarList color="bg-red-9" empty="没有失败" rows={bars(data.by_url, (k) => k)} />
            </Card>
          </div>

          <Card className="p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <CardTitle>
                {dimension === 'by_status' ? '失败与 4xx，按' : '失败，按'}
                {active.label}
              </CardTitle>
              <Segmented
                label="分组维度"
                value={dimension}
                onChange={setDimension}
                options={DIMENSIONS.map((d) => ({ value: d.key, label: d.label }))}
              />
            </div>
            <BarList
              color={dimension === 'by_status' ? 'bg-amber-9' : 'bg-red-9'}
              empty="没有数据。浏览器、来源页面只有新收到的报告才有。"
              rows={bars(data[active.key], active.show)}
            />
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <CardTitle>最近的报告</CardTitle>
              <Segmented
                label="报告类别"
                value={list}
                onChange={setList}
                options={[
                  { value: 'failed', label: '失败 ' + failures.length },
                  { value: 'client', label: '4xx 客户端错误 ' + clientErrors.length },
                ]}
              />
            </div>
            {rows.length ? (
              <DataTable
                data={rows}
                columns={failureColumns}
                widths={failureWidths}
                onRowClick={setOpen}
                className="min-w-[52rem]"
              />
            ) : (
              <p className="border-t border-slate-6 px-4 py-3 text-sm text-slate-10">
                {list === 'failed' ? '没有失败。' : '没有 4xx 客户端错误。'}
              </p>
            )}
          </Card>
        </div>
      )}
      {open ? <NetworkDetail entry={open} onClose={() => setOpen(null)} /> : null}
    </Section>
  )
}

function NetworkDetail({ entry: e, onClose }: { entry: ReportToEntry; onClose: () => void }) {
  return (
    <Detail
      title={nelLabel(e.nel_type) + (e.status_code ? ' ' + e.status_code : '')}
      onClose={onClose}
      fields={[
        ['时间', new Date(e.created_at).toLocaleString('zh-CN')],
        ['类型', e.nel_type],
        ['阶段', e.phase ? phaseLabel(e.phase) : ''],
        ['状态码', e.status_code],
        ['请求', (e.method ? e.method + ' ' : '') + (e.document_uri ?? '')],
        ['来源页面', e.referrer],
        ['协议', e.protocol],
        ['耗时', e.elapsed_time ? formatMs(e.elapsed_time) : ''],
        ['采样率', e.sampling_fraction],
        ['服务器 IP', e.server_ip],
        [
          '请求者 IP',
          e.client_ip ? <CopyText text={e.client_ip} display={maskIP(e.client_ip)} className="font-mono" /> : '',
        ],
        ['浏览器', e.browser],
        ['User-Agent', e.user_agent],
      ]}
      blocks={[
        ['请求与响应头', e.headers],
        ['原始报告', e.raw_json],
      ]}
    />
  )
}

const SUCCESS_LEGEND = [
  { label: '≥ 99%', color: RATINGS.good.color },
  { label: '≥ 95%', color: RATINGS.okay.color },
  { label: '< 95%', color: RATINGS.poor.color },
  { label: '无数据', color: 'var(--mark-none)' },
]

/** One pill per hour or day, coloured by its success rate. */
function SuccessChart({ range, buckets }: { range: Range; buckets: NonNullable<NetworkSummary['buckets']> }) {
  const axis = bucketAxis(range)
  const byBucket = new Map(buckets.map((b) => [b.bucket, b]))
  const pills = axis.map((key) => {
    const b = byBucket.get(key)
    if (!b || !b.requests) return { tip: bucketLabel(key) + '：无数据' }
    const rate = 1 - b.failed / b.requests
    return {
      tip:
        bucketLabel(key) +
        '：成功率 ' +
        formatPercent(rate) +
        '，估算 ' +
        formatCount(b.requests) +
        ' 次请求' +
        (b.client_errors ? '，4xx ' + formatCount(b.client_errors) + ' 次' : ''),
      color: rateSuccess(rate).color,
    }
  })
  const title = RANGES[range].hourly ? '每小时成功率' : '每日成功率'
  return (
    <StatusStrip days={pills} label={title} from={bucketLabel(axis[0] ?? '')} legend={SUCCESS_LEGEND}>
      {(readout) => (
        <div className="flex items-baseline justify-between gap-3">
          <CardTitle>{title}</CardTitle>
          <span aria-hidden="true" className="truncate text-xs text-slate-11">
            {readout}
          </span>
        </div>
      )}
    </StatusStrip>
  )
}

// ---- Web Vitals -----------------------------------------------------------

function VitalsSection({ range, query }: { range: Range; query: Query<Vitals> }) {
  const data = query.data
  const stats = new Map((data?.stats ?? []).map((s) => [s.name, s]))
  return (
    <Section
      id="vitals"
      title="性能指标"
      note={rangeNote(range) + '的第 75 百分位（P75），曲线为每' + (RANGES[range].hourly ? '小时' : '日') + ' P75'}
    >
      {query.isError ? (
        <Alert tone="error">性能指标加载失败，请刷新重试。</Alert>
      ) : query.isPending ? (
        <Skeleton className="h-36" />
      ) : (
        <div className={'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 ' + stale(query)}>
          {METRICS.map((metric) => {
            const stat = stats.get(metric)
            const rating = stat ? rateVital(metric, stat.p75) : null
            const series = (data?.series ?? []).filter((s) => s.name === metric).map((s) => s.value)
            return (
              <Card key={metric} className="p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{metric}</span>
                  <span className="truncate text-xs text-slate-10">{VITALS[metric].label}</span>
                </div>
                <div className={'mt-2 text-2xl font-semibold tracking-tight ' + (rating ? '' : 'text-slate-9')}>
                  {stat ? formatVital(metric, stat.p75) : '—'}
                </div>
                {rating ? (
                  <Badge tone={rating.tone} className="mt-1">
                    {rating.text}
                  </Badge>
                ) : (
                  <span className="mt-1 inline-block text-xs text-slate-10">暂无数据</span>
                )}
                <dl className="mt-2 space-y-0.5 text-xs text-slate-10">
                  <div className="flex justify-between gap-2">
                    <dt>P99</dt>
                    <dd className={stat ? 'text-slate-11' : ''}>{stat ? formatVital(metric, stat.p99) : '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>良好</dt>
                    <dd>≤ {formatVital(metric, VITALS[metric].good)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>样本</dt>
                    <dd>{stat ? formatCount(stat.count) : '—'}</dd>
                  </div>
                </dl>
                <Sparkline values={series} color={rating ? rating.color : 'var(--slate-8)'} />
              </Card>
            )
          })}
        </div>
      )}
    </Section>
  )
}

// ---- Browser reports ------------------------------------------------------

/** One row of the recent-reports table, from either ingestion table. */
interface ReportRow {
  key: string
  created_at: string
  type: string
  disposition: string | null
  what: string
  where: string
  source: ReportToEntry | SecurityReport
}

/** What happened, in a line: the directive and what it blocked, or the
 *  browser's own message. */
function summarize(r: {
  violated_directive?: string
  effective_directive?: string
  directive?: string
  blocked_uri?: string
  message?: string
  nel_type?: string
  status_code?: number
}) {
  const directive = r.directive || r.violated_directive || r.effective_directive
  if (directive) return r.blocked_uri ? directive + ' 拦截了 ' + r.blocked_uri : directive
  if (r.message) return r.message
  if (r.blocked_uri) return r.blocked_uri
  if (r.nel_type) return nelLabel(r.nel_type) + (r.status_code ? ' ' + r.status_code : '')
  if (r.status_code) return 'HTTP ' + r.status_code
  return '—'
}

function describe(r: ReportToEntry | SecurityReport, key: string): ReportRow {
  let where = r.document_uri || ('url' in r && r.url) || '—'
  if (r.source_file) where = r.source_file + (r.line_number ? ':' + r.line_number : '')
  return {
    key,
    created_at: r.created_at,
    type: typeLabel(r.report_type),
    disposition: dispositionLabel(r.disposition),
    what: summarize(r),
    where,
    source: r,
  }
}

const TypeCell = ({ type, disposition }: { type: string; disposition: string | null }) => (
  <span className="flex items-center gap-2">
    <span className="truncate">{type}</span>
    {disposition ? <Badge tone={disposition === '仅报告' ? 'neutral' : 'red'}>{disposition}</Badge> : null}
  </span>
)

const reportColumn = createColumnHelper<Features, ReportRow>()
const reportColumns = reportColumn.columns([
  reportColumn.accessor('created_at', { header: '时间', cell: (c) => <Time iso={c.getValue()} /> }),
  reportColumn.accessor('type', {
    header: '类型',
    cell: (c) => <TypeCell type={c.getValue()} disposition={c.row.original.disposition} />,
  }),
  reportColumn.accessor('what', {
    header: '内容',
    cell: (c) => <span title={c.getValue()}>{c.getValue()}</span>,
  }),
  reportColumn.accessor('where', {
    header: '位置',
    cell: (c) => (
      <span className="text-slate-11" title={c.getValue()}>
        {c.getValue()}
      </span>
    ),
  }),
])
const reportWidths = { created_at: 'w-36', type: 'w-44' }

const issueColumn = createColumnHelper<Features, ReportIssue>()
const issueColumns = issueColumn.columns([
  issueColumn.accessor((r) => typeLabel(r.report_type), {
    id: 'type',
    header: '类型',
    cell: (c) => <TypeCell type={c.getValue()} disposition={dispositionLabel(c.row.original.disposition)} />,
  }),
  issueColumn.accessor((r) => summarize(r), {
    id: 'what',
    header: '问题',
    cell: (c) => <span title={c.getValue()}>{c.getValue()}</span>,
  }),
  issueColumn.accessor((r) => r.source_file || '—', {
    id: 'where',
    header: '来源文件',
    cell: (c) => (
      <span className="text-slate-11" title={c.getValue()}>
        {c.getValue()}
      </span>
    ),
  }),
  issueColumn.accessor('count', {
    header: '次数',
    cell: (c) => <span className="font-medium">{formatCount(c.getValue())}</span>,
  }),
  issueColumn.accessor('last_seen', { header: '最近出现', cell: (c) => <Time iso={c.getValue()} /> }),
])
const issueWidths = { type: 'w-44', count: 'w-20', last_seen: 'w-36' }

function ReportsSection({
  range,
  query,
  extensions,
  onExtensions,
}: {
  range: Range
  query: Query<Reports>
  extensions: boolean
  onExtensions: (show: boolean) => void
}) {
  const data = query.data
  const [open, setOpen] = useState<ReportRow | null>(null)
  const issues = useMemo(() => data?.issues ?? [], [data])
  const recent = useMemo(
    () =>
      [
        ...(data?.recent_reports ?? []).map((r) => describe(r, 's' + r.id)),
        ...(data?.recent_report_to ?? []).map((r) => describe(r, 'r' + r.id)),
      ]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 50),
    [data],
  )

  const counts = data?.counts ?? []
  const total = counts.reduce((n, c) => n + c.count, 0)
  const perBucket = new Map<string, number>()
  const perType = new Map<string, number>()
  for (const c of counts) {
    perBucket.set(c.bucket, (perBucket.get(c.bucket) ?? 0) + c.count)
    // The legacy and current CSP formats are the same thing to a reader.
    const type = typeLabel(c.report_type)
    perType.set(type, (perType.get(type) ?? 0) + c.count)
  }
  // Empty buckets are kept so the time axis stays even.
  const axis = bucketAxis(range)
  const peak = Math.max(1, ...axis.map((b) => perBucket.get(b) ?? 0))
  const directives = data?.top_directives ?? []
  const unit = RANGES[range].hourly ? '小时' : '天'

  return (
    <Section id="reports" title="浏览器报告" note={rangeNote(range)}>
      {query.isError ? (
        <Alert tone="error">浏览器报告加载失败，请刷新重试。</Alert>
      ) : query.isPending ? (
        <Skeleton className="h-48" />
      ) : !data || !hasReports(data) ? (
        <Empty>这段时间没有收到浏览器报告。</Empty>
      ) : (
        <div className={'space-y-3 ' + stale(query)}>
          {data.extensions > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-6 bg-slate-3 px-3 py-2 text-sm">
              <span>
                {extensions
                  ? '正在显示全部报告，其中 ' + formatCount(data.extensions) + ' 条由浏览器扩展引起。'
                  : '已隐藏 ' + formatCount(data.extensions) + ' 条由浏览器扩展引起的报告，它们与网站本身的策略无关。'}
              </span>
              <Button size="sm" onClick={() => onExtensions(!extensions)}>
                {extensions ? '隐藏扩展报告' : '显示'}
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2">
              <BarChart
                label={'每' + unit + '报告数量'}
                from={bucketLabel(axis[0] ?? '')}
                peak={'最高 ' + formatCount(peak) + ' 条/' + unit}
                columns={axis.map((key) => {
                  const n = perBucket.get(key) ?? 0
                  return {
                    tip: bucketLabel(key) + '：' + formatCount(n) + ' 条',
                    height: n ? Math.max(4, (n / peak) * 100) : 2,
                    color: n ? 'var(--red-9)' : undefined,
                  }
                })}
              >
                {(readout) => (
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-semibold tracking-tight">{formatCount(total)}</span>
                    <span className="text-sm text-slate-10">条报告</span>
                    <span aria-hidden="true" className="ml-auto truncate text-xs text-slate-11">
                      {readout}
                    </span>
                  </div>
                )}
              </BarChart>
            </Card>
            <Card className="p-4">
              <CardTitle className="mb-3">按类型</CardTitle>
              <BarList
                color="bg-red-9"
                rows={[...perType].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count }))}
              />
            </Card>
          </div>

          {directives.length ? (
            <Card className="p-4">
              <CardTitle className="mb-3">最常被违反的 CSP 指令</CardTitle>
              <BarList color="bg-amber-9" rows={directives.map((d) => ({ label: d.directive, count: d.count }))} />
            </Card>
          ) : null}

          {issues.length ? (
            <Card className="overflow-hidden">
              <div className="px-4 py-3">
                <CardTitle>问题汇总</CardTitle>
                <p className="mt-0.5 text-xs text-slate-10">
                  同一条指令、同一个被拦截的资源、同一个来源文件的报告合并成一条，按次数排序。
                </p>
              </div>
              <DataTable data={issues} columns={issueColumns} widths={issueWidths} className="min-w-[48rem]" />
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            <CardTitle className="px-4 py-3">最近的报告</CardTitle>
            {recent.length ? (
              <DataTable
                data={recent}
                columns={reportColumns}
                widths={reportWidths}
                onRowClick={setOpen}
                className="min-w-[48rem]"
              />
            ) : (
              <p className="border-t border-slate-6 px-4 py-3 text-sm text-slate-10">没有报告。</p>
            )}
          </Card>
        </div>
      )}
      {open ? <ReportDetail row={open} onClose={() => setOpen(null)} /> : null}
    </Section>
  )
}

function ReportDetail({ row, onClose }: { row: ReportRow; onClose: () => void }) {
  const r = row.source
  return (
    <Detail
      title={row.type}
      onClose={onClose}
      fields={[
        ['时间', new Date(r.created_at).toLocaleString('zh-CN')],
        ['处置', row.disposition],
        ['指令', r.violated_directive || r.effective_directive],
        ['被拦截的资源', r.blocked_uri],
        ['说明', 'message' in r ? r.message : ''],
        ['页面', r.document_uri || ('url' in r ? r.url : '')],
        ['来源文件', r.source_file ? r.source_file + (r.line_number ? ':' + r.line_number : '') : ''],
        [
          '代码片段',
          r.sample ? <code className="rounded bg-slate-3 px-1 py-0.5 font-mono text-xs">{r.sample}</code> : '',
        ],
        ['Referrer', r.referrer],
        ['浏览器', r.browser],
        ['User-Agent', r.user_agent],
      ]}
      blocks={[['原始报告', r.raw_json]]}
    />
  )
}

function Time({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString('zh-CN')} className="whitespace-nowrap text-slate-11">
      {formatTime(iso)}
    </time>
  )
}

// ---- Setup snippets -------------------------------------------------------

/** Ingestion URL for one endpoint: the opaque token form when there is a
 *  token, the project-name form otherwise. */
function endpoint(info: ProjectInfo, kind: 'analytics' | 'report' | 'reporting') {
  return (
    location.origin + (info.token ? '/' + kind + '?s=' + encodeURIComponent(info.token) : '/' + kind + '/' + info.name)
  )
}

function Setup({ info, openWhenEmpty }: { info: ProjectInfo; openWhenEmpty: boolean }) {
  // The server sends the user to #setup after rotating the token.
  const [open, setOpen] = useState(location.hash === '#setup')
  useEffect(() => {
    if (openWhenEmpty) setOpen(true)
  }, [openWhenEmpty])

  const reportTo = JSON.stringify({ group: 'nel', max_age: 604800, endpoints: [{ url: endpoint(info, 'report') }] })
  const rotate = useRef<HTMLFormElement>(null)

  return (
    <section aria-label="接入方法" id="setup" className="scroll-mt-32">
      <Collapsible.Root open={open} onOpenChange={setOpen} asChild>
        <Card>
          <Collapsible.Trigger className="group flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left font-semibold hover:bg-slate-3">
            接入方法
            <ChevronDown
              aria-hidden="true"
              className="size-4 text-slate-11 transition-transform group-data-[state=open]:rotate-180"
            />
          </Collapsible.Trigger>
          <Collapsible.Content className="space-y-5 border-t border-slate-6 px-4 py-4 text-sm">
            {info.kind !== 'api' ? (
              <>
                <Snippet
                  intro="性能指标：把这段脚本放进网页。"
                  code={`<script type="module">
  import { onCLS, onINP, onLCP, onFCP, onTTFB } from 'https://unpkg.com/web-vitals@5?module';

  function send(metric) {
    const body = JSON.stringify(metric);
    const url = '${endpoint(info, 'analytics')}';
    (navigator.sendBeacon && navigator.sendBeacon(url, body)) ||
      fetch(url, { body, method: 'POST', keepalive: true });
  }

  onCLS(send); onFCP(send); onINP(send); onLCP(send); onTTFB(send);
</script>`}
                />
                <Snippet
                  intro="浏览器报告：在网站的响应头里加上这些（按需保留）。"
                  code={`Reporting-Endpoints: default="${endpoint(info, 'reporting')}"
Content-Security-Policy: ...; script-src 'self' 'report-sample'; report-to default
Cross-Origin-Opener-Policy: same-origin; report-to="default"
Cross-Origin-Embedder-Policy: require-corp; report-to="default"
Permissions-Policy: camera=(), geolocation=(); report-to="default"`}
                />
                <p className="text-slate-11">
                  在 CSP 的 <Code>script-src</Code> / <Code>style-src</Code> 里加上 <Code>'report-sample'</Code>
                  ，违规报告会带上出问题的代码开头 40 个字符，在报告详情里能看到。先用{' '}
                  <Code>Content-Security-Policy-Report-Only</Code> 试运行的策略会标成“仅报告”。
                </p>
                <Snippet
                  intro="网络错误（NEL，仅 Chromium 系浏览器）：需要旧版的 Report-To 头。"
                  code={`Report-To: ${reportTo}\nNEL: {"report_to":"nel","max_age":604800,"failure_fraction":1}`}
                />
              </>
            ) : (
              <>
                <Snippet
                  intro={
                    <>
                      在 API 的每个响应里加上这两个头。浏览器会记住 7 天，之后对这个域名的请求失败全部上报、成功按{' '}
                      <Code>success_fraction</Code> 抽样上报。
                    </>
                  }
                  code={`Report-To: ${reportTo}\nNEL: {"report_to":"nel","max_age":604800,"success_fraction":0.05,"failure_fraction":1}`}
                />
                <ul className="list-disc space-y-1 pl-5 text-slate-11">
                  <li>只有网页（浏览器里的 fetch / XHR）发起的请求会上报；服务端、移动 App 和脚本调用不会。</li>
                  <li>只有 Chromium 系浏览器支持 NEL，Firefox 和 Safari 不上报。</li>
                  <li>
                    流量大时调低 <Code>success_fraction</Code>，成功率按采样率加权估算，不受影响。
                  </li>
                  <li>如果站点在 Cloudflare 后面，先在 Cloudflare 关闭它自带的 NEL，避免两组头冲突。</li>
                </ul>
              </>
            )}

            <div>
              <p className="mb-2">NEL 策略里还可以加这些可选项：</p>
              <ul className="list-disc space-y-1 pl-5 text-slate-11">
                <li>
                  <Code>"include_subdomains": true</Code>：同时覆盖子域名（Report-To 里也要加同名字段）。子域名只会上报
                  DNS 阶段的失败。
                </li>
                <li>
                  <Code>{'"response_headers": ["CF-Ray", "X-Request-Id"]'}</Code>、
                  <Code>{'"request_headers": ["If-None-Match"]'}</Code>
                  ：让浏览器把这些头的值写进报告，在报告详情里可以看到，用来和服务端日志对上号。
                </li>
              </ul>
            </div>

            {info.token ? (
              <div className="border-t border-slate-6 pt-4">
                <p className="text-slate-11">
                  上面的地址用的是不透明令牌，不会暴露项目名。令牌泄露或被滥用时可以重新生成，旧地址会立即失效。
                  {info.name_urls ? (
                    <>
                      按项目名的旧地址（<Code>/report/{info.name}</Code> 等）目前也仍然有效。
                    </>
                  ) : null}
                </p>
                {info.can_manage ? (
                  <form ref={rotate} method="post" action={'/projects/' + info.name + '/token'} className="mt-3">
                    <Confirm
                      title="重新生成令牌？"
                      body="使用旧令牌的上报地址会立即失效，需要更新所有站点的配置。"
                      action="重新生成"
                      onConfirm={() => rotate.current?.submit()}
                    >
                      <Button type="button">重新生成令牌</Button>
                    </Confirm>
                  </form>
                ) : null}
              </div>
            ) : null}
          </Collapsible.Content>
        </Card>
      </Collapsible.Root>
    </section>
  )
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-slate-3 px-1 py-0.5 font-mono text-[0.9em] text-slate-12">{children}</code>
}

function Snippet({ intro, code }: { intro: React.ReactNode; code: string }) {
  return (
    <div>
      <p className="mb-2">{intro}</p>
      <div className="relative">
        <pre className="overflow-x-auto rounded-md border border-slate-6 bg-canvas p-3 pr-20 font-mono text-xs leading-relaxed">
          {code}
        </pre>
        <CopyButton text={code} className="absolute top-2 right-2" />
      </div>
    </div>
  )
}

// ---- Flush and delete -----------------------------------------------------

/** Both actions post to the server, which answers with a redirect. */
function DangerZone({ info }: { info: ProjectInfo }) {
  const flush = useRef<HTMLFormElement>(null)
  const remove = useRef<HTMLFormElement>(null)
  return (
    <Section id="danger" title="危险操作">
      <Card className="divide-y divide-slate-6">
        <form
          ref={flush}
          method="post"
          action={'/projects/' + info.name + '/flush'}
          className="flex flex-wrap items-center justify-between gap-3 p-4"
        >
          <div>
            <p className="font-medium">清空数据</p>
            <p className="mt-0.5 text-sm text-slate-11">永久删除目前已收到的全部上报，项目和上报地址保留不变。</p>
          </div>
          <Confirm
            title={'清空项目“' + info.name + '”的数据？'}
            body="目前已收到的全部上报会被永久删除，无法恢复。项目和上报地址保留不变。"
            action="清空数据"
            tone="danger"
            onConfirm={() => flush.current?.submit()}
          >
            <Button type="button" variant="warn" disabled={info.flushing}>
              {info.flushing ? '正在清空…' : '清空数据'}
            </Button>
          </Confirm>
        </form>
        <form
          ref={remove}
          method="post"
          action={'/projects/' + info.name + '/delete'}
          className="flex flex-wrap items-center justify-between gap-3 p-4"
        >
          <div>
            <p className="font-medium">删除项目</p>
            <p className="mt-0.5 text-sm text-slate-11">停止接收它的上报，并永久删除它的全部数据。</p>
          </div>
          <Confirm
            title={'删除项目“' + info.name + '”？'}
            body="项目会停止接收上报，它的全部数据会被永久删除，无法恢复。"
            action="删除项目"
            tone="danger"
            onConfirm={() => remove.current?.submit()}
          >
            <Button type="button" variant="danger">
              删除项目
            </Button>
          </Confirm>
        </form>
      </Card>
    </Section>
  )
}
