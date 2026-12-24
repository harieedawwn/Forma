import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { ArrowLeft, Camera, ChartColumn, FileText, Maximize, Minimize, Settings as Gear, Smartphone, SquareCheck, X } from 'lucide-preact'
import { dialog, exam, go, page, ready, settings, toasts, type Step } from '../store/state'
import { isApp } from '../core/platform'
import { t } from '../i18n'
import { Btn, Mark } from './kit'
import { Home } from './Home'
import { Bank } from './Bank'
import { MatrixBuilder } from './MatrixBuilder'
import { GradeHub } from './GradeHub'
import { TabDe } from './TabDe'
import { TabPhieu } from './TabPhieu'
import { review, Review, TabCham } from './TabCham'
import { TabDiem } from './TabDiem'
import { ReceiveDialog, SendDialog } from './Qr'
import { Settings, update } from './Settings'
import { Guard } from './Guard'

const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as any).standalone === true
export const canFull = !isApp && !!document.fullscreenEnabled
export const toggleFull = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}) }

const STEPS: [Step, any][] = [['de', FileText], ['phieu', SquareCheck], ['cham', Camera], ['diem', ChartColumn]]
export function App() {
  const p = page.value, e = exam.value, nav = useThumb()
  if (!ready.value) return <div class="loading"><span class="spin" /></div>
  if (p.at === 'exam' && !e) { go('/'); return null }
  const inExam = p.at === 'exam' && e
  const isGradeHub = p.at === 'grade' || p.at === 'classes' || p.at === 'sheets'
  const navKey = p.at === 'bank' ? 'bank' : isGradeHub ? 'grade' : 'build'
  const viewKey = p.at === 'exam' ? p.id + p.step : isGradeHub ? 'grade' : p.at
  return <><div id="app-in" class={inExam ? 'in-exam' : ''}>
    <header class="top"><div class="lead">{inExam ? <><Btn kind="quiet" icon={<ArrowLeft size={20} />} aria-label={t('back')} onClick={() => go('/')} /><b class="ename">{e.name}</b></> : <a href="#/" class="brand"><Mark size={18} /><b>Forma</b></a>}</div>
      <nav class="steps" aria-label={t('nav')} ref={nav}>{inExam ? STEPS.map(([s, I]) => <a key={s} href={`#/e/${e.id}/${s}`} aria-current={p.step === s ? 'page' : undefined}><I size={18} /><span>{t(`step.${s}`)}</span></a>) : ([['bank', '/kho', t('nav.bank')], ['build', '/', t('nav.build')], ['grade', '/cham', t('nav.grade')]] as const).map(([k, h, l]) => <a key={k} href={`#${h}`} aria-current={navKey === k ? 'page' : undefined}><span>{l}</span></a>)}</nav>
      <div class="tail">{inExam && <Btn kind="quiet" icon={<Smartphone size={19} />} aria-label={t('send.title')} title={t('send.title')} onClick={() => { dialog.value = 'send' }} />}<button type="button" class="school" title={settings.value.school || t('set.school')} onClick={() => { dialog.value = 'settings' }}>{settings.value.school || t('set.school')}</button><Full /><Btn kind="quiet" icon={<Gear size={20} />} aria-label={t('settings')} title={t('settings')} onClick={() => { dialog.value = 'settings' }} /></div></header>
    <div class="view" key={viewKey}><Guard at={viewKey}>{inExam ? p.step === 'de' ? <TabDe e={e} key={e.id} /> : p.step === 'phieu' ? <TabPhieu e={e} /> : p.step === 'cham' ? <TabCham e={e} /> : <TabDiem e={e} /> : p.at === 'bank' ? <Bank /> : p.at === 'matrix' ? <MatrixBuilder /> : isGradeHub ? <GradeHub tab={p.at} id={p.id} /> : <Home />}</Guard></div></div>
    {inExam && review.value && <Guard at={review.value}><Review e={e} /></Guard>}
    <Guard at={dialog.value ?? ''}>{dialog.value === 'settings' && <Settings />}{dialog.value === 'send' && e && <SendDialog e={e} />}{dialog.value === 'receive' && <ReceiveDialog />}</Guard>
    <div class="corner"><FullAsk />{update.value && <div class="pop"><b>{t('up.ready')}</b><Btn kind="main" onClick={() => update.value?.()}>{t('up.now')}</Btn></div>}</div>
    <div class="toasts" role="status" aria-live="polite">{toasts.value.map(x => <div class={`toast ${x.kind}`} key={x.id}>{x.text}</div>)}</div></>
}
/** Viên nền trượt theo mục đang chọn trên thanh điều hướng. */
function useThumb() {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const n = ref.current; if (!n) return
    const put = () => { const a = n.querySelector<HTMLElement>('[aria-current]'); if (!a) return; n.style.setProperty('--tx', a.offsetLeft + 'px'); n.style.setProperty('--ty', a.offsetTop + 'px'); n.style.setProperty('--tw', a.offsetWidth + 'px'); n.style.setProperty('--th', a.offsetHeight + 'px') }
    put(); const h = requestAnimationFrame(() => n.classList.add('ready')), o = new ResizeObserver(put); o.observe(n); n.querySelectorAll('a').forEach(a => o.observe(a))
    return () => { cancelAnimationFrame(h); o.disconnect() }
  })
  return ref
}
function Full() {
  const [on, set] = useState(!!document.fullscreenElement)
  useEffect(() => { const f = () => set(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  return canFull && !standalone ? <Btn kind="quiet" class="wide-only" icon={on ? <Minimize size={19} /> : <Maximize size={19} />} aria-label={on ? t('fullOff') : t('full')} title={on ? t('fullOff') : t('full')} onClick={toggleFull} /> : null
}
/** Hỏi toàn màn hình khi mới vào; 5 giây không trả lời thì tự đóng. */
function FullAsk() {
  const [on, set] = useState(canFull && !standalone && settings.value.fsAsk && !document.fullscreenElement)
  useEffect(() => { if (!on) return; const h = setTimeout(() => set(false), 5000); return () => clearTimeout(h) }, [])
  return on ? <div class="pop ask" role="dialog" aria-label={t('full')}><b>{t('full.ask')}</b><Btn kind="main" icon={<Maximize size={17} />} onClick={() => { toggleFull(); set(false) }}>{t('full.yes')}</Btn><Btn kind="quiet" icon={<X size={18} />} aria-label={t('close')} onClick={() => set(false)} /><i /></div> : null
}
