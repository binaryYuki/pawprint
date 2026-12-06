import { useEffect } from 'react'
import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from 'web-vitals'

let started = false

/**
 * Reports the dashboard's own Web Vitals to `url`, once per page load. The
 * server leaves the URL empty until the project that receives them exists.
 */
export function SelfReport({ url }: { url: string | undefined }) {
  useEffect(() => {
    if (!url || started) return
    started = true
    const send = (metric: Metric) => {
      const body = JSON.stringify(metric)
      if (!navigator.sendBeacon?.(url, body)) {
        void fetch(url, { body, method: 'POST', keepalive: true })
      }
    }
    onCLS(send)
    onFCP(send)
    onINP(send)
    onLCP(send)
    onTTFB(send)
  }, [url])
  return null
}
