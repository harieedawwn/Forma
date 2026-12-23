import '@fontsource/be-vietnam-pro/vietnamese-400.css'
import '@fontsource/be-vietnam-pro/latin-400.css'
import '@fontsource/be-vietnam-pro/vietnamese-500.css'
import '@fontsource/be-vietnam-pro/latin-500.css'
import '@fontsource/be-vietnam-pro/vietnamese-600.css'
import '@fontsource/be-vietnam-pro/latin-600.css'
import '@fontsource/be-vietnam-pro/vietnamese-700.css'
import '@fontsource/be-vietnam-pro/latin-700.css'
import './style.css'
import './silk.css'
import { render } from 'preact'
import { registerSW } from 'virtual:pwa-register'
import { App } from './ui/Shell'
import { boot } from './store/state'
import { APK, setCheck, SITE, update } from './ui/Settings'
import { isApp, openUrl } from './core/platform'

const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
if (isApp) {
  const check = async () => { const r = await fetch(`${SITE}version.json?${Date.now()}`, { cache: 'no-store' }), v = (await r.json()).version; const y = newer(v, __VERSION__); if (y) update.value = () => openUrl(APK); return y }
  setCheck(check); check().catch(() => {})
} else {
  let reg: ServiceWorkerRegistration | undefined
  const go = registerSW({ immediate: true, onNeedRefresh: () => { update.value = () => { update.value = null; go(true) } }, onRegisteredSW: (_u, r) => { reg = r } })
  const check = async () => { if (!reg || !navigator.onLine) return false; await reg.update(); await new Promise(r => setTimeout(r, 1500)); return !!(reg.waiting || reg.installing || update.value) }
  setCheck(check); setInterval(() => { check().catch(() => {}) }, 30 * 60000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg?.update().catch(() => {}) })
}
render(<App />, document.getElementById('app')!)
boot()
