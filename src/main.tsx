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
import { boot, go as go2, inbox } from './store/state'
import { APK, setCheck, SITE, update } from './ui/Settings'
import { isApp, lite, openUrl } from './core/platform'

const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
if (isApp) {
  const check = async () => { const r = await fetch(`${SITE}version.json?${Date.now()}`, { cache: 'no-store' }), v = (await r.json()).version; const y = newer(v, __VERSION__); if (y) update.value = () => openUrl(APK); return y }
  setCheck(check); check().catch(() => {}); document.addEventListener('visibilitychange', () => { if (!document.hidden) check().catch(() => {}) })
} else {
  let reg: ServiceWorkerRegistration | undefined
  const go = registerSW({ immediate: true, onNeedRefresh: () => { update.value = () => { update.value = null; go(true) } }, onRegisteredSW: (_u, r) => { reg = r } })
  const check = async () => { if (!reg || !navigator.onLine) return false; await reg.update(); await new Promise(r => setTimeout(r, 1500)); return !!(reg.waiting || reg.installing || update.value) }
  setCheck(check); setInterval(() => { check().catch(() => {}) }, 30 * 60000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg?.update().catch(() => {}) })
}
// file cũ của bản trước đã bị thay sau khi cập nhật: tải lại đúng một lần
addEventListener('vite:preloadError', e => { try { if (Date.now() - +(sessionStorage.getItem('forma-rl') ?? 0) > 20000) { sessionStorage.setItem('forma-rl', String(Date.now())); e.preventDefault(); location.reload() } } catch { /* để lỗi hiện bình thường */ } })
// thả file trượt ra ngoài vùng nhận: mở luôn thay vì để trình duyệt rời khỏi app
const open = (fs: File[]) => { const f = fs.filter(x => /\.(docx?|pdf|forma)$/i.test(x.name)); if (f.length) { go2('/'); inbox.value = f } }
addEventListener('dragover', e => e.preventDefault())
addEventListener('drop', e => { if (e.defaultPrevented) return; e.preventDefault(); open(Array.from((e as DragEvent).dataTransfer?.files ?? [])) })
;(window as any).launchQueue?.setConsumer(async (p: any) => { if (p.files?.length) open(await Promise.all(p.files.map((h: any) => h.getFile()))) })
// iPhone đẩy cả trang lên khi mở bàn phím và hay quên hạ xuống
addEventListener('focusout', () => setTimeout(() => { if (!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) scrollTo(0, 0) }, 80))
if (lite) document.documentElement.dataset.lite = ''
render(<App />, document.getElementById('app')!); (window as any).__up = 1
boot()
