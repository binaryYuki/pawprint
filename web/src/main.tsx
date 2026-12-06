import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Page } from './components/layout'
import { Empty } from './components/ui/card'
import { TooltipProvider } from './components/ui/tooltip'
import { IndexPage } from './routes/index'
import { ProjectPage } from './routes/project'
import type { Range } from './lib/api'
import { isRange } from './lib/format'
import './lib/theme'
import './styles.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Reports trickle in; a minute-old dashboard is fresh enough.
      staleTime: 60_000,
      retry: 1,
    },
  },
})

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: () => (
    <Page>
      <Empty>
        没有这个页面。<Link to="/" className="text-blue-11 hover:underline">回到全部项目</Link>
      </Empty>
    </Page>
  ),
})

const str = (v: unknown) => (typeof v === 'string' ? v : undefined)

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  // The server redirects here with ?error=<code> when a form is refused.
  validateSearch: (s: Record<string, unknown>): { error?: string } => ({ error: str(s.error) }),
  component: IndexPage,
})

const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/view/$service',
  validateSearch: (s: Record<string, unknown>): { error?: string; flushed?: boolean; range?: Range } => ({
    error: str(s.error),
    range: isRange(s.range) ? s.range : undefined,
    // ?flushed=1 follows a flush.
    flushed: s.flushed === undefined ? undefined : true,
  }),
  component: ProjectPage,
})

const router = createRouter({
  routeTree: rootRoute.addChildren([indexRoute, projectRoute]),
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
