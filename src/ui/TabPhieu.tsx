import { useEffect, useRef, useState } from 'preact/hooks'
import { CircleAlert, Download, Printer } from 'lucide-preact'
import type { Exam, Template } from '../core/types'
import { A4, drawSheet, grayPdf, type SheetLabels } from '../core/sheet'
import { cell } from '../core/omr'
import { BUILTIN, customSheets, go, patchExam, settings, sheetOf, toast } from '../store/state'
import { printPage, saveFile } from '../core/platform'
import { t } from '../i18n'
import { Btn, Field, Stepper, Switch } from './kit'
import { printHtml } from './print'

const labels = (): SheetLabels => ({ name: t('sheet.name'), cls: t('sheet.class'), date: t('sheet.date'), sbd: t('sbd'), code: t('code'), part1: t('part1').toUpperCase(), part2: t('part2').toUpperCase(), part3: t('part3').toUpperCase(), q: t('question'), yes: t('yes'), no: t('no'), how: t('sheet.how') })
async function render(e: Exam, width: number, pre?: string) {
  await Promise.all([400, 500, 600, 700].map(w => document.fonts.load(`${w} 20px "Be Vietnam Pro"`, 'Ầđ')))
  const c = document.createElement('canvas'), k = width / A4.w; c.width = width; c.height = Math.round(A4.h * k)
  drawSheet(c.getContext('2d', { willReadFrequently: true })!, k, e.struct, e.sbdDigits, e.codeDigits, { title: t('sheet.title'), school: settings.value.school, exam: [e.name, e.subject].filter(Boolean).join(' - '), labels: labels() }, pre)
  return c
}
/** Phiếu Forma dạng PDF, mỗi mã đề in sẵn một trang; undefined = để trống mã đề. */
export async function sheetPdf(e: Exam, codes: (string | undefined)[]): Promise<Uint8Array | null> {
  if (e.sheet !== 'auto') return null
  const ps: { d: Uint8ClampedArray; w: number; h: number }[] = []
  for (const x of codes.slice(0, 40)) { const c = await render(e, 1654, x), d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height); ps.push({ d: d.data, w: c.width, h: c.height }); c.width = 0 }
  return grayPdf(ps)
}

export function Schematic({ s }: { s: Template }) {
  const H = 1000 * s.ratio, r = s.r * 1000
  return <svg class="schema" viewBox={`0 0 1000 ${H}`} role="img" aria-label={s.name}>{s.image && <image href={s.image} width="1000" height={H} />}
    {!s.image && s.marks.map(([x, y]) => <rect x={x * 1000 - 13} y={y * H - 13} width="26" height="26" />)}
    {!s.image && s.zones.map(z => <g key={z.name}><rect class="z" x={z.x * 1000 - 4} y={z.y * H - 4} width={z.w * 1000 + 8} height={z.h * H + 8} />{Array.from({ length: z.rows * z.cols }, (_, i) => { const a = Math.floor(i / z.cols), b = i % z.cols; if (z.type === 'decimal' && ((a === 0 && b > 0) || (a === 1 && (b === 0 || b === z.cols - 1)))) return null; const [x, y] = cell(z, a, b); return <circle cx={x * 1000} cy={y * H} r={r} /> })}</g>)}</svg>
}

export function TabPhieu({ e }: { e: Exam }) {
  const ref = useRef<HTMLDivElement>(null), [pre, setPre] = useState(false), [busy, setBusy] = useState(false), s = sheetOf(e), auto = e.sheet === 'auto', codes = Object.keys(e.codes)
  useEffect(() => { if (!auto) return; let live = true; render(e, 1240, pre ? codes[0] : undefined).then(c => { if (live && ref.current) { c.setAttribute('role', 'img'); c.setAttribute('aria-label', t('step.phieu')); ref.current.replaceChildren(c) } }); return () => { live = false } }, [e, pre, auto, settings.value.school])
  const full = auto ? undefined : [...BUILTIN, ...customSheets.value].find(x => x.id === e.sheet), small = full && (full.struct.n1 < e.struct.n1 || full.struct.n2 < e.struct.n2 || full.struct.n3 < e.struct.n3), big = auto && (e.struct.n1 > 40 || e.struct.n2 > 8 || e.struct.n3 > 6), wrong = codes.length > 0 && codes.some(c => c.length > s.codeDigits)
  const pick = (id: string) => { const b = [...BUILTIN, ...customSheets.value].find(x => x.id === id); patchExam({ sheet: id, codeDigits: b ? b.codeDigits : Math.max(2, codes[0]?.length ?? 4), sbdDigits: b ? e.sbdDigits : Math.min(8, e.sbdDigits) }) }
  const pages = () => pre ? codes : [undefined]
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); if (pre) patchExam({ locked: true }) } catch (x) { console.error(x); toast(t('err.any'), 'bad') } finally { setBusy(false) } }
  const dl = () => run(async () => { const p = await sheetPdf(e, pages()); if (p) await saveFile(`${t('step.phieu')} ${e.name}.pdf`, p, 'application/pdf') })
  const print = () => run(async () => { const im: string[] = []; for (const c of pages()) im.push((await render(e, 1654, c)).toDataURL('image/png')); await printHtml(im.map(u => `<img class="full" src="${u}" alt="">`).join(''), () => printPage(e.name), true) })
  const row = (id: string, name: string, sub: string) => <button type="button" role="radio" aria-checked={e.sheet === id} class="pick" onClick={() => pick(id)}><i /><span><b>{name}</b><small>{sub}</small></span></button>
  const size = (x: Template) => `${x.struct.n1} - ${x.struct.n2} - ${x.struct.n3}`
  return <div class="work" data-side="both"><aside class="pane"><div class="pane-body">
    <div role="radiogroup" aria-label={t('step.phieu')} class="picks">{row('auto', t('sheet.auto'), t('sheet.autoSub', { a: e.struct.n1, b: e.struct.n2, c: e.struct.n3 }))}{BUILTIN.map(b => row(b.id, b.name, size(b)))}{customSheets.value.map(b => row(b.id, b.name, size(b)))}</div>
    {auto && <div class="group"><Field label={t('sheet.sbdDigits')}><Stepper label={t('sheet.sbdDigits')} value={e.sbdDigits} min={2} max={8} onChange={sbdDigits => patchExam({ sbdDigits })} /></Field>{codes.length > 0 && <Switch on={pre} onChange={setPre}>{t('sheet.preCode')}</Switch>}</div>}
    {(small || big) && <div class="note bad"><CircleAlert size={16} /><span>{t('sheet.small')}</span></div>}{wrong && <div class="note bad"><CircleAlert size={16} /><span>{t('sheet.codeLong', { n: s.codeDigits })}</span></div>}
    <Btn kind="quiet" onClick={() => go('/mau')}>{t('sheet.manage')}</Btn>
  </div>{auto && <footer class="pane-foot"><Btn kind="main" busy={busy} icon={<Download size={18} />} onClick={dl}>{t('sheet.download')}</Btn><Btn icon={<Printer size={18} />} aria-label={t('print')} title={t('print')} onClick={print} /></footer>}</aside>
    <main class="stage"><div class="desk fit">{auto ? <div class="sheetview" ref={ref} /> : <div class="sheetview"><Schematic s={full ?? s} /></div>}</div></main></div>
}
