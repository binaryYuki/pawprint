import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { createColumnHelper } from '@tanstack/react-table'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BarChart, BarList, Sparkline, StatusStrip } from '@/components/charts'
import { CopyButton, CopyText } from '@/components/copy'
import { DataTable, type Features } from '@/components/data-table'
import { Page, Section, Skeleton } from '@/components/layout'
import { SelfReport } from '@/components/self-report'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle, Empty, Stat } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { Tooltip } from '@/components/ui/tooltip'
import {
  networkQuery,
  projectQuery,
  reportsQuery,
  vitalsQuery,
  type NetworkSummary,
  type ProjectInfo,
  type ReportToEntry,
  type Reports,
  type SecurityReport,
  type Vitals,
} from '@/lib/api'
import {
  formatCount,
  formatMs,
  formatPercent,
  formatTime,
  formatVital,
  lastDays,
  METRICS,
  nelLabel,
  phaseLabel,
  rateSuccess,
  rateVital,
  RATINGS,
  typeLabel,
  VITALS,
} from '@/lib/format'

const route = getRouteApi('/view/$service')

export function ProjectPage() {
  const { service } = route.useParams()
  const { error, flushed } = route.useSearch()
  const project = useQuery(projectQuery(service))
  const info = project.data
  const isSite = info?.kind !== 'api'

  const network = useQuery(networkQuery(service))
  const vitals = useQuery({ ...vitalsQuery(service), enabled: !!info && isSite })
  const reports = useQuery({ ...reportsQuery(service), enabled: !!info && isSite })

  // A project with no data yet most needs the setup instructions.
  const settled = !!info && !network.isPending && (!isSite || (!vitals.isPending && !reports.isPending))
  const hasData =
    hasNetwork(network.data) || !!vitals.data?.averages?.length || hasReports(reports.data)

  const showNetwork = !isSite || network.isError || hasNetwork(network.data)

  return (
    <Page
      user={info?.user}
      crumb={
        <>
          <span className="truncate font-medium">{service}</span>
        </>
      }
    >
      <SelfReport url={info?.self_report_url} />
      <header className="mb-6">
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
            ? '\u00a0'
            : info.kind === 'api'
              ? '浏览器对这个 API 的请求成功率，来自网络错误日志（NEL）。'
              : '真实用户的性能指标、浏览器报告和网络状况。'}
        </p>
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
            <Network kind={info.kind} query={network} />
            {isSite ? (
              <>
                <VitalsSection query={vitals} />
                <ReportsSection query={reports} />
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
  !!d && (!!d.counts?.length || !!d.recent_reports?.length || !!d.recent_report_to?.length)

type Query<T> = { data: T | undefined; isPending: boolean; isError: boolean }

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
      <span
        className="text-slate-11"
        title={c.getValue() + (c.row.original.server_ip ? ' → ' + c.row.original.server_ip : '')}
      >
        {c.getValue()}
      </span>
    ),
  }),
  failureColumn.accessor((r) => r.client_ip ?? '', {
    id: 'client_ip',
    header: '请求者 IP',
    cell: (c) =>
      c.getValue() ? (
        <CopyText text={c.getValue()} className="font-mono text-xs text-slate-11" />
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
const failureWidths = { created_at: 'w-36', error: 'w-52', client_ip: 'w-44', elapsed: 'w-24' }

function Network({ kind, query }: { kind: ProjectInfo['kind']; query: Query<NetworkSummary> }) {
  const data = query.data
  const failures = useMemo(() => data?.recent_failures ?? [], [data])

  // A website without NEL data does not need the panel at all.
  if (kind !== 'api' && !query.isError && !hasNetwork(data)) return null

  return (
    <Section id="network" title="网络" note="近 30 天，按浏览器采样率估算">
      {query.isError ? (
        <Alert tone="error">网络数据加载失败，请刷新重试。</Alert>
      ) : query.isPending ? (
        <Skeleton className="h-48" />
      ) : !data || !hasNetwork(data) ? (
        <Empty>
          还没有收到网络报告。按下面的接入方法给 API 的响应加上 NEL 头，之后浏览器对它的请求会被抽样上报。
        </Empty>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="成功率">
              <span style={{ color: rateSuccess(data.ok / data.requests).ink }}>
                {formatPercent(data.ok / data.requests)}
              </span>
            </Stat>
            <Stat
              label="估算请求数"
              hint={'收到 ' + formatCount((data.days ?? []).reduce((n, d) => n + d.reports, 0)) + ' 条报告'}
            >
              {formatCount(data.requests)}
            </Stat>
            <Stat label="成功请求平均耗时">
              {data.avg_elapsed_ok ? formatMs(data.avg_elapsed_ok) : '—'}
            </Stat>
            <Stat label="失败请求平均耗时">
              {data.avg_elapsed_failed ? formatMs(data.avg_elapsed_failed) : '—'}
            </Stat>
          </div>

          <Card className="p-4">
            <SuccessChart days={data.days ?? []} />
          </Card>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card className="p-4">
              <CardTitle className="mb-3">失败类型</CardTitle>
              <BarList
                color="bg-red-9"
                empty="没有失败"
                rows={(data.by_type ?? []).map((r) => ({ label: nelLabel(r.key), count: r.reports }))}
              />
            </Card>
            <Card className="p-4">
              <CardTitle className="mb-3">失败阶段</CardTitle>
              <BarList
                color="bg-red-9"
                empty="没有失败"
                rows={(data.by_phase ?? []).map((r) => ({ label: phaseLabel(r.key), count: r.reports }))}
              />
            </Card>
            <Card className="p-4">
              <CardTitle className="mb-3">失败最多的地址</CardTitle>
              <BarList
                color="bg-red-9"
                empty="没有失败"
                rows={(data.by_url ?? []).map((r) => ({ label: r.key || '—', count: r.reports }))}
              />
            </Card>
          </div>

          <Card className="overflow-hidden">
            <CardTitle className="px-4 py-3">最近的失败</CardTitle>
            {failures.length ? (
              <DataTable data={failures} columns={failureColumns} widths={failureWidths} className="min-w-[52rem]" />
            ) : (
              <p className="border-t border-slate-6 px-4 py-3 text-sm text-slate-10">没有失败。</p>
            )}
          </Card>
        </div>
      )}
    </Section>
  )
}

const SUCCESS_LEGEND = [
  { label: '≥ 99%', color: RATINGS.good.color },
  { label: '≥ 95%', color: RATINGS.okay.color },
  { label: '< 95%', color: RATINGS.poor.color },
  { label: '无数据', color: 'var(--mark-none)' },
]

/** One pill per day, coloured by that day's success rate. */
function SuccessChart({ days }: { days: NetworkSummary['days'] & object }) {
  const axis = lastDays(30)
  const byDay = new Map(days.map((d) => [d.day, d]))
  const pills = axis.map((day) => {
    const d = byDay.get(day)
    if (!d || !d.requests) return { tip: day + '：无数据' }
    const rate = d.ok / d.requests
    return {
      tip: day + '：成功率 ' + formatPercent(rate) + '，估算 ' + formatCount(d.requests) + ' 次请求',
      color: rateSuccess(rate).color,
    }
  })
  return (
    <StatusStrip days={pills} label="每日成功率" from={axis[0] ?? ''} legend={SUCCESS_LEGEND}>
      {(readout) => (
        <div className="flex items-baseline justify-between gap-3">
          <CardTitle>每日成功率</CardTitle>
          <span aria-hidden="true" className="truncate text-xs text-slate-11">
            {readout}
          </span>
        </div>
      )}
    </StatusStrip>
  )
}

// ---- Web Vitals -----------------------------------------------------------

function VitalsSection({ query }: { query: Query<Vitals> }) {
  const data = query.data
  const averages = new Map((data?.averages ?? []).map((a) => [a.name, a.value]))
  return (
    <Section id="vitals" title="性能指标" note="数值为近 28 天平均，曲线为近 90 天每日走势">
      {query.isError ? (
        <Alert tone="error">性能指标加载失败，请刷新重试。</Alert>
      ) : query.isPending ? (
        <Skeleton className="h-36" />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {METRICS.map((metric) => {
            const value = averages.get(metric)
            const rating = value === undefined ? null : rateVital(metric, value)
            const series = (data?.summaries ?? [])
              .filter((s) => s.name === metric)
              .sort((a, b) => a.day.localeCompare(b.day))
              .map((s) => s.value)
            return (
              <Card key={metric} className="p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{metric}</span>
                  <span className="truncate text-xs text-slate-10">{VITALS[metric].label}</span>
                </div>
                <div className={'mt-2 text-2xl font-semibold tracking-tight ' + (rating ? '' : 'text-slate-9')}>
                  {value === undefined ? '—' : formatVital(metric, value)}
                </div>
                {rating ? (
                  <Badge tone={rating.tone} className="mt-1">
                    {rating.text}
                  </Badge>
                ) : (
                  <span className="mt-1 inline-block text-xs text-slate-10">暂无数据</span>
                )}
                <p className="mt-2 text-xs text-slate-10">良好 ≤ {formatVital(metric, VITALS[metric].good)}</p>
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
  what: string
  where: string
}

function describe(r: ReportToEntry | SecurityReport, key: string): ReportRow {
  const directive = r.violated_directive || r.effective_directive
  let what = '—'
  if (directive) what = r.blocked_uri ? directive + ' 拦截了 ' + r.blocked_uri : directive
  else if ('message' in r && r.message) what = r.message
  else if (r.blocked_uri) what = r.blocked_uri
  else if ('nel_type' in r && r.nel_type) what = nelLabel(r.nel_type) + (r.status_code ? ' ' + r.status_code : '')
  else if (r.status_code) what = 'HTTP ' + r.status_code

  let where = r.document_uri || ('url' in r && r.url) || '—'
  if (r.source_file) where = r.source_file + (r.line_number ? ':' + r.line_number : '')
  return { key, created_at: r.created_at, type: typeLabel(r.report_type), what, where }
}

const reportColumn = createColumnHelper<Features, ReportRow>()
const reportColumns = reportColumn.columns([
  reportColumn.accessor('created_at', { header: '时间', cell: (c) => <Time iso={c.getValue()} /> }),
  reportColumn.accessor('type', { header: '类型' }),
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
const reportWidths = { created_at: 'w-36', type: 'w-28' }

function ReportsSection({ query }: { query: Query<Reports> }) {
  const data = query.data
  const recent = useMemo(
    () =>
      [
        ...(data?.recent_reports ?? []).map((r) => describe(r, 's' + r.id)),
        ...(data?.recent_report_to ?? []).map((r) => describe(r, 'r' + r.id)),
      ]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 20),
    [data],
  )

  const counts = data?.counts ?? []
  const total = counts.reduce((n, c) => n + c.count, 0)
  const perDay = new Map<string, number>()
  const perType = new Map<string, number>()
  for (const c of counts) {
    perDay.set(c.day, (perDay.get(c.day) ?? 0) + c.count)
    perType.set(c.report_type, (perType.get(c.report_type) ?? 0) + c.count)
  }
  // Empty days are kept so the time axis stays even.
  const axis = lastDays(90)
  const peak = Math.max(1, ...axis.map((d) => perDay.get(d) ?? 0))
  const directives = data?.top_directives ?? []

  return (
    <Section id="reports" title="浏览器报告" note="近 90 天">
      {query.isError ? (
        <Alert tone="error">浏览器报告加载失败，请刷新重试。</Alert>
      ) : query.isPending ? (
        <Skeleton className="h-48" />
      ) : !hasReports(data) ? (
        <Empty>还没有收到浏览器报告。</Empty>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2">
              <BarChart
                label="每日报告数量"
                from={axis[0] ?? ''}
                peak={'最高 ' + formatCount(peak) + ' 条/天'}
                columns={axis.map((day) => {
                  const n = perDay.get(day) ?? 0
                  return {
                    tip: day + '：' + formatCount(n) + ' 条',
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
                rows={[...perType]
                  .sort((a, b) => b[1] - a[1])
                  .map(([type, count]) => ({ label: typeLabel(type), count }))}
              />
            </Card>
          </div>

          {directives.length ? (
            <Card className="p-4">
              <CardTitle className="mb-3">最常被违反的 CSP 指令（近 30 天）</CardTitle>
              <BarList color="bg-amber-9" rows={directives.map((d) => ({ label: d.directive, count: d.count }))} />
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            <CardTitle className="px-4 py-3">最近的报告</CardTitle>
            <DataTable data={recent} columns={reportColumns} widths={reportWidths} className="min-w-[42rem]" />
          </Card>
        </div>
      )}
    </Section>
  )
}

function Time({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={new Date(iso).toISOString()} className="whitespace-nowrap text-slate-11">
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
Content-Security-Policy: ...; report-to default
Cross-Origin-Opener-Policy: same-origin; report-to="default"
Cross-Origin-Embedder-Policy: require-corp; report-to="default"
Permissions-Policy: camera=(), geolocation=(); report-to="default"`}
                />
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
