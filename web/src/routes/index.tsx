import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { Page, Section, Skeleton, UserMenu } from '@/components/layout'
import { SelfReport } from '@/components/self-report'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, Empty, Stat } from '@/components/ui/card'
import { Input, Select } from '@/components/ui/field'
import { Tooltip } from '@/components/ui/tooltip'
import { overviewQuery, type Overview } from '@/lib/api'
import { formatCount, formatPercent, formatVital, isMetric, rateSuccess, rateVital, VITALS } from '@/lib/format'

const route = getRouteApi('/')

/** Why the server refused the last form, by the code it redirected with. */
const ERRORS: Record<string, string> = {
  name: '项目名只能包含字母、数字、“-” 和 “_”，最长 32 个字符。',
  kind: '请选择项目类型。',
}

export function IndexPage() {
  const { error } = route.useSearch()
  const { data, isPending, isError } = useQuery(overviewQuery)

  return (
    <Page>
      <SelfReport url={data?.self_report_url} />
      <header className="mb-10 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">ReportD</h1>
        <UserMenu user={data?.user} />
      </header>

      <main className="space-y-10">
        {error ? <Alert tone="error">{ERRORS[error] ?? '操作没有成功，请稍后再试。'}</Alert> : null}

        {isPending ? (
          <div className="space-y-3">
            <Skeleton />
            <Skeleton className="h-40" />
          </div>
        ) : isError ? (
          <Alert tone="error">数据加载失败，请刷新重试。</Alert>
        ) : (
          <>
            <Counts data={data} />
            <Projects data={data} />
            {data.can_manage ? <NewProject /> : null}
          </>
        )}
      </main>
    </Page>
  )
}

/** What arrived: since the last sign-in, or ever on the first. */
function Counts({ data }: { data: Overview }) {
  const { vitals, reports } = data.counts
  const tiles = [
    { label: '总数', dot: 'bg-blue-9', value: vitals + reports },
    { label: '性能指标', dot: 'bg-green-9', value: vitals, hint: 'Web Vitals' },
    { label: '浏览器报告', dot: 'bg-red-9', value: reports, hint: 'CSP 违规、崩溃、网络错误等' },
  ]
  return (
    <Section
      title={data.since ? '自上次登录以来' : '全部数据'}
      note={data.since ? '上次登录：' + new Date(data.since).toLocaleString('zh-CN') : undefined}
    >
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <Stat
            key={t.label}
            hint={t.hint}
            label={
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={'size-2 rounded-full ' + t.dot} />
                {t.label}
              </span>
            }
          >
            {formatCount(t.value)}
          </Stat>
        ))}
      </dl>
    </Section>
  )
}

function Projects({ data }: { data: Overview }) {
  return (
    <Section title="项目" note={data.projects.length + ' 个'}>
      {data.projects.length ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.projects.map((p) => (
            <li key={p.name}>
              <Link
                to="/view/$service"
                params={{ service: p.name }}
                className="group block rounded-xl border border-slate-6 bg-slate-2 p-4 transition-colors hover:border-slate-8 hover:bg-slate-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {p.kind === 'api' ? <Badge tone="violet">API</Badge> : null}
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 text-slate-9 transition group-hover:translate-x-0.5 group-hover:text-slate-12"
                    />
                  </span>
                </div>
                <div className="mt-3 flex min-h-6 flex-wrap gap-1.5">
                  <HealthChips project={p} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>
          还没有项目。{data.can_manage ? '在下面新建一个，然后按项目页里的接入方法把上报地址配到你的网站上。' : null}
        </Empty>
      )}
    </Section>
  )
}

/** A project's state at a glance: the three Core Web Vitals for a website,
 *  the request success rate for an API. */
function HealthChips({ project }: { project: Overview['projects'][number] }) {
  if (project.kind === 'api') {
    const net = project.network
    if (!net || net.requests <= 0) return <span className="text-xs text-slate-10">暂无网络数据</span>
    const rate = net.ok / net.requests
    return (
      <Tooltip content="近 30 天估算请求成功率（按采样率加权）">
        <Badge tone={rateSuccess(rate).tone}>成功率 {formatPercent(rate)}</Badge>
      </Tooltip>
    )
  }

  const core = project.health.filter((h) => ['LCP', 'INP', 'CLS'].includes(h.metric))
  if (!core.length) return <span className="text-xs text-slate-10">暂无性能数据</span>
  return core.map((h) => {
    if (!isMetric(h.metric)) return null
    const rating = rateVital(h.metric, h.average)
    return (
      <Tooltip key={h.metric} content={VITALS[h.metric].label + '，近 28 天平均：' + rating.text}>
        <Badge tone={rating.tone}>
          {h.metric} {formatVital(h.metric, h.average)}
        </Badge>
      </Tooltip>
    )
  })
}

/** Posts to the server, which answers with a redirect to the new project. */
function NewProject() {
  return (
    <Card className="p-5">
      <h2 className="font-semibold">新建项目</h2>
      <p className="mt-1 text-sm text-slate-11">
        网站接收性能指标、浏览器报告和网络错误；纯 API 只接收网络错误（NEL），用来看成功率。类型创建后不能修改。
      </p>
      <form method="post" action="/projects" className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grow sm:max-w-xs">
          <span className="mb-1.5 block text-sm text-slate-11">项目名</span>
          <Input
            name="name"
            required
            maxLength={32}
            pattern="[A-Za-z0-9_\-]+"
            autoComplete="off"
            spellCheck={false}
            placeholder="例如 blog"
            className="w-full"
          />
        </label>
        <div>
          <span className="mb-1.5 block text-sm text-slate-11">类型</span>
          <Select
            name="kind"
            aria-label="类型"
            defaultValue="app"
            className="w-36"
            options={[
              { value: 'app', label: '网站（App）' },
              { value: 'api', label: '纯 API' },
            ]}
          />
        </div>
        <Button type="submit" variant="primary" size="lg">
          创建
        </Button>
      </form>
    </Card>
  )
}
