import { useEffect, useRef, useState } from 'preact/hooks'
import { Camera, ChevronLeft, ChevronRight, CircleAlert, Images, Trash2, X, Zap, ZapOff } from 'lucide-preact'
import { signal } from '@preact/signals'
import type { Exam, Paper, Template } from '../core/types'
import { cell, type ReadOut } from '../core/omr'
import { loadBitmap, openPdf, pdfPage, pixels, read, track } from '../core/scan'
import { findCode, findStudent, grade, sameNum } from '../core/score'
import { uid } from '../core/rng'
import { beep, lite } from '../core/platform'

/** Cạnh dài ảnh đưa vào bộ đọc. */
const SIZE = lite ? 1700 : 2200
import { cls, papers, removePaper, savePaper, setSettings, settings, sheetOf, toast } from '../store/state'
import { db } from '../store/db'
import { t, type TKey } from '../i18n'
import { Btn, Danger, fmt, pickFile, Text, useDrop } from './kit'
import { cameraError, keepCamera, openCamera } from './Qr'
import { useBack } from './back'

/** Bài cần xem lại: ô nghi ngờ, sai mã đề, không có trong lớp, trùng số báo danh. */
export function issues(p: Paper, e: Exam): string[] {
  const o: string[] = []
  if (!findCode(e.codes, p.code)) o.push(t('issue.code'))
  if (!/^\d+$/.test(p.sbd)) o.push(t('issue.sbd')); else if (cls.value && !findStudent(cls.value, p.sbd)) o.push(t('issue.student'))
  else if (papers.value.some(x => x.id !== p.id && x.sbd === p.sbd)) o.push(t('issue.dup'))
  const n = p.flags.filter(f => f.part[0] === 'p').length; if (n) o.push(t('issue.marks', { n }))
  return o
}
export const bad = (p: Paper, e: Exam) => !p.checked && issues(p, e).length > 0

function store(e: Exam, r: ReadOut, image: Blob): Paper {
  // cùng một tờ chụp lại thì thay bài cũ; trùng số báo danh mà bài khác hẳn thì giữ cả hai để giáo viên xem
  const same = (x: Paper) => { const a = [...x.p1, ...x.p2, ...x.p3], b = [...r.p1, ...r.p2, ...r.p3]; return a.length === b.length && a.filter((v, i) => v === b[i]).length >= a.length * 0.85 }
  const old = papers.value.find(x => x.sbd === r.sbd && x.code === r.code && !x.checked && same(x))
  const p: Paper = { id: old?.id ?? uid(), examId: e.id, at: Date.now(), sheet: e.sheet, sbd: r.sbd, code: r.code, p1: r.p1, p2: r.p2, p3: r.p3, flags: r.flags, hasImage: true }
  savePaper(p, image); return p
}
export const review = signal<string | null>(null)

export function TabCham({ e }: { e: Exam }) {
  const [live, setLive] = useState(false), [job, setJob] = useState<[number, number] | null>(null), stop = useRef(false), s = sheetOf(e), noKey = !Object.keys(e.codes).length
  // rời màn hình giữa chừng thì dừng hẳn, không chấm tiếp trong nền
  useEffect(() => () => { stop.current = true }, [])
  useEffect(() => { if (!job) return; const f = (x: BeforeUnloadEvent) => x.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [!job])
  const files = async (fs: File[]) => {
    if (job) return
    stop.current = false; let done = 0, all = fs.length, miss = 0, ok = 0; setJob([0, all])
    const one = async (src: CanvasImageSource, w: number, h: number) => { const r = await read(pixels(src, w, h, SIZE), s, settings.value.strict); if (r) { store(e, r.r, r.image); ok++ } else miss++ }
    for (const f of fs) {
      if (stop.current) break
      try {
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { const pdf = await openPdf(await f.arrayBuffer()); all += pdf.numPages - 1; for (let i = 1; i <= pdf.numPages && !stop.current; i++) { const c = await pdfPage(pdf, i, 2100); await one(c, c.width, c.height); c.width = 0; setJob([++done, all]) } pdf.loadingTask.destroy(); continue }
        const b = await loadBitmap(f); await one(b.src, b.w, b.h); b.close()
      } catch (x) { console.error(x); miss++ }
      setJob([++done, all])
    }
    setJob(null); toast(miss ? t('scan.someMiss', { ok, miss }) : t('scan.done', { n: ok }), miss ? 'bad' : 'ok')
  }
  const d = useDrop(files), ps = papers.value, todo = ps.filter(p => bad(p, e))
  if (noKey) return <div class="blank"><p>{t('scan.noKey')}</p><Btn kind="main" onClick={() => { location.hash = `/e/${e.id}/de` }}>{t('scan.addKey')}</Btn></div>
  return <div class="scan" {...d.props}>
    <section class={`shoot${d.over ? ' over' : ''}`}>
      {job ? <div class="job"><b class="big">{job[0]}/{job[1]}</b><div class="prog"><i style={{ transform: `scaleX(${job[0] / job[1]})` }} /></div><Btn onClick={() => { stop.current = true }}>{t('stop')}</Btn></div>
        : <><Btn kind="main" class="hero" icon={<Camera size={26} />} onClick={() => setLive(true)}>{t('scan.camera')}</Btn><Btn icon={<Images size={18} />} onClick={() => pickFile('image/*,.pdf', true, files)}>{t('scan.files')}</Btn></>}
    </section>
    <section class="papers"><header><h2>{t('scan.papers', { n: ps.length })}</h2>{todo.length > 0 && <Btn class="todo" icon={<CircleAlert size={16} />} onClick={() => { review.value = todo[todo.length - 1].id }}>{t('scan.todo', { n: todo.length })}</Btn>}</header>
      <ul>{ps.map(p => <Row key={p.id} p={p} e={e} />)}</ul></section>
    {live && <Live e={e} s={s} onClose={() => setLive(false)} onFiles={f => { setLive(false); files(f) }} />}
  </div>
}
const Row = ({ p, e }: { p: Paper; e: Exam }) => { const g = grade(p, e.codes, e.struct, e.score), st = findStudent(cls.value, p.sbd), b = bad(p, e); return <li><button type="button" class={b ? 'bad' : ''} onClick={() => { review.value = p.id }}><span class="who"><b>{st?.name ?? (p.sbd || t('noSbd'))}</b><small>{b ? issues(p, e)[0] : `${st ? p.sbd + '  ' : ''}${t('code')} ${p.code}`}</small></span><strong>{g.ok ? fmt(g.total) : '–'}</strong></button></li> }

/* ---------- camera ---------- */
function Live({ e, s, onClose, onFiles }: { e: Exam; s: Template; onClose: () => void; onFiles: (f: File[]) => void }) {
  const vid = useRef<HTMLVideoElement>(null), poly = useRef<SVGPolygonElement>(null), box = useRef<SVGSVGElement>(null), [err, setErr] = useState<TKey | null>(null), [last, setLast] = useState<Paper | null>(null), [busy, setBusy] = useState(false), [torch, setTorch] = useState<boolean | null>(null), [n, setN] = useState(0)
  useBack(onClose)
  const shot = useRef<() => void>(() => {}), stream = useRef<MediaStream | null>(null), auto = settings.value.auto
  useEffect(() => {
    let stop = false, wake: any = null, prev: [number, number][] | null = null, steady = 0, away = 0, armed = true, lock = false, lastSig = ''
    const grab = async (manual: boolean) => {
      const v = vid.current; if (!v?.videoWidth || lock) return
      lock = true; setBusy(true)
      try {
        const r = await read(pixels(v, v.videoWidth, v.videoHeight, SIZE), s, settings.value.strict)
        if (stop) return
        const sig = r ? r.r.sbd + '|' + r.r.code + '|' + r.r.p1.join() : ''
        if (!r) { if (manual) toast(t('scan.noCorners'), 'bad') }
        else if (manual || sig !== lastSig) { const blank = r.r.p1.every(x => !x) && r.r.p2.every(x => x === '----') && r.r.p3.every(x => !x); if (manual || !blank) { const p = store(e, r.r, r.image); lastSig = sig; setLast(p); setN(k => k + 1); if (settings.value.sound) beep(!bad(p, e)); armed = false; away = 0 } }
        else { armed = false; away = 0 }
      } catch (x) { console.error(x) } finally { lock = false; if (!stop) setBusy(false) }
    }
    shot.current = () => grab(true)
    const off = keepCamera(() => vid.current, () => stream.current, s => { stream.current = s; setTorch(x => x === null ? null : false) }, true, () => stop)
    const screen = async () => { if (stop || document.hidden) return; try { wake = await (navigator as any).wakeLock?.request('screen') } catch { /* không bắt buộc */ } }
    document.addEventListener('visibilitychange', screen)
    ;(async () => {
      try { stream.current = await openCamera(vid.current!, true) } catch (x) { if (!stop) setErr(cameraError(x)); return }
      if (stop) { stream.current.getTracks().forEach(x => x.stop()); return }
      const caps: any = stream.current.getVideoTracks()[0].getCapabilities?.() ?? {}; if (caps.torch) setTorch(false)
      await screen()
      while (!stop) {
        const v = vid.current
        if (!v?.videoWidth || lock || document.hidden) { await new Promise(r => setTimeout(r, 120)); continue }
        const d = pixels(v, v.videoWidth, v.videoHeight, 720), k = v.videoWidth / d.width, r = await track(d, s); if (stop) break
        box.current?.setAttribute('viewBox', `0 0 ${v.videoWidth} ${v.videoHeight}`)
        const c = r.corners?.map(([x, y]) => [x * k, y * k] as [number, number]) ?? null
        if (poly.current) { poly.current.setAttribute('points', c ? [0, 1, 3, 2].map(i => c[i].join()).join(' ') : ''); poly.current.dataset.on = String(steady > 0) }
        if (c) {
          const move = prev ? Math.max(...c.map((p, i) => Math.hypot(p[0] - prev![i][0], p[1] - prev![i][1]))) / v.videoWidth : 1
          steady = move < 0.012 && r.sharp > 25 ? steady + 1 : 0; if (move > 0.12) armed = true
          prev = c; away = 0; if (settings.value.auto && armed && steady >= 2) { steady = 0; await grab(false) }
        } else { prev = null; steady = 0; if (++away > 2) armed = true }
        await new Promise(r => setTimeout(r, 30))
      }
    })()
    const key = (x: KeyboardEvent) => { if (x.key === 'Escape') onClose(); if (x.key === ' ' || x.key === 'Enter') { x.preventDefault(); shot.current() } }
    addEventListener('keydown', key)
    return () => { stop = true; off(); document.removeEventListener('visibilitychange', screen); removeEventListener('keydown', key); stream.current?.getTracks().forEach(x => x.stop()); wake?.release?.() }
  }, [])
  const light = () => { const v = !torch; stream.current?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: v } as any] }).then(() => setTorch(v)).catch(() => {}) }
  const g = last && grade(last, e.codes, e.struct, e.score), st = last && findStudent(cls.value, last.sbd), b = last && bad(last, e)
  return <div class="live" role="dialog" aria-label={t('scan.camera')}>
    <video ref={vid} playsInline muted /><svg ref={box} preserveAspectRatio="xMidYMid meet"><polygon ref={poly} /></svg>
    <header><Btn kind="quiet" icon={<X size={24} />} aria-label={t('close')} onClick={onClose} /><b>{t('scan.count', { n })}</b>{torch !== null ? <Btn kind="quiet" icon={torch ? <ZapOff size={22} /> : <Zap size={22} />} aria-label={t('scan.torch')} onClick={light} /> : <span class="ghost" />}</header>
    {err && <div class="blank"><p>{t(err)}</p><Btn kind="main" onClick={() => pickFile('image/*', false, onFiles, true)}>{t('scan.native')}</Btn></div>}
    {!err && <footer>{last && g && <button type="button" key={last.id + last.at} class={`result${b ? ' bad' : ''}`} onClick={() => { review.value = last.id; onClose() }}><strong>{g.ok ? fmt(g.total) : '–'}</strong><span><b>{st?.name ?? (last.sbd || t('noSbd'))}</b><small>{b ? issues(last, e)[0] : `${t('code')} ${last.code}`}</small></span></button>}
      <div class="ctl"><button type="button" class="autobtn" aria-pressed={auto} onClick={() => setSettings({ auto: !auto })}>{t('scan.auto')}</button><button type="button" class="shutter" aria-label={t('scan.shoot')} aria-busy={busy} onClick={() => shot.current()} /><span class="ghost" /></div></footer>}
  </div>
}

/* ---------- xem và sửa một bài ---------- */
export function Review({ e }: { e: Exam }) {
  useBack(() => { review.value = null })
  const p = papers.value.find(x => x.id === review.value)
  const [url, setUrl] = useState('')
  useEffect(() => { let u = ''; setUrl(''); if (p?.hasImage) db.get<Blob>('images', p.id).then(b => { if (b) setUrl(u = URL.createObjectURL(b)) }); return () => { if (u) URL.revokeObjectURL(u) } }, [p?.id, p?.at])
  const list = papers.value, i = list.findIndex(x => x.id === p?.id)
  useEffect(() => { const k = (x: KeyboardEvent) => { if ((x.target as Element).tagName === 'INPUT') return; if (x.key === 'Escape') review.value = null; if (x.key === 'ArrowLeft' && i > 0) review.value = list[i - 1].id; if (x.key === 'ArrowRight' && i < list.length - 1) review.value = list[i + 1].id }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [i, list])
  if (!p) return null
  const s = sheetOf(e, p.sheet), key = findCode(e.codes, p.code), g = grade(p, e.codes, e.struct, e.score), st = findStudent(cls.value, p.sbd), H = 1000 * s.ratio, R = s.r * 1000
  const edit = (o: Partial<Paper>, part?: string, idx?: number) => savePaper({ ...p, ...o, flags: part ? p.flags.filter(f => !(f.part === part && (idx === undefined || f.i === idx))) : p.flags })
  const next = () => { const rest = list.filter(x => x.id !== p.id && bad(x, e)); savePaper({ ...p, checked: true }); review.value = rest.length ? rest[rest.length - 1].id : null }
  const flagged = (part: string, idx: number) => !p.checked && p.flags.some(f => f.part === part && f.i === idx)
  const flagCells = p.flags.filter(f => f.part[0] === 'p')
  return <div class="review" role="dialog" aria-label={t('review')}>
    <header><Btn kind="quiet" icon={<X size={22} />} aria-label={t('close')} onClick={() => { review.value = null }} /><b>{st?.name ?? (p.sbd || t('noSbd'))}</b><span class="nav"><Btn kind="quiet" icon={<ChevronLeft size={22} />} aria-label={t('prev')} disabled={i <= 0} onClick={() => { review.value = list[i - 1].id }} /><Btn kind="quiet" icon={<ChevronRight size={22} />} aria-label={t('next')} disabled={i >= list.length - 1} onClick={() => { review.value = list[i + 1].id }} /></span></header>
    <div class="sheet-img"><svg viewBox={`0 0 1000 ${H}`} class={url ? '' : 'noimg'}>{url && <image href={url} width="1000" height={H} />}
      {s.zones.map((z, zi) => z.role[0] === 'p' && Array.from({ length: z.rows * z.cols }, (_, k) => {
        const r = Math.floor(k / z.cols), c = k % z.cols, [x, y] = cell(z, r, c); let on = false, right = false, q = z.from, act = () => {}
        if (z.role === 'p1') { q = z.from + r; if (q >= s.struct.n1) return null; const l = 'ABCD'[c]; on = p.p1[q]?.includes(l); right = key?.p1[q] === l; act = () => { const v = p.p1.slice(); v[q] = v[q] === l ? '' : l; edit({ p1: v }, 'p1', q) } }
        else if (z.role === 'p2') { if (q >= s.struct.n2) return null; const l = 'ĐS'[c], a = p.p2[q] ?? '----'; on = a[r] === l || a[r] === '*'; right = key?.p2[q]?.[r] === l; act = () => { const v = p.p2.slice(); v[q] = [...a].map((h, j) => j === r ? (h === l ? '-' : l) : h).join(''); edit({ p2: v }, 'p2', q) } }
        else return null
        return <g key={`${zi}-${k}`} class={`${on ? (right ? 'ok' : key ? 'no' : 'unk') : right ? 'want' : 'off'}`} onClick={act}><circle cx={x * 1000} cy={y * H} r={R * 1.75} class="hit" /><circle cx={x * 1000} cy={y * H} r={R * 1.12} /></g>
      }))}
      {s.zones.map(z => { const m = (qi: number, y: number, h: number) => <rect class="flag" x={z.x * 1000 - 6} y={y * H - 2} width={z.w * 1000 + 12} height={h * H + 4} rx="6" key={z.name + qi} />; if (z.role === 'p1') return Array.from({ length: z.rows }, (_, r) => flagged('p1', z.from + r) && m(z.from + r, z.y + z.h * r / z.rows, z.h / z.rows)); return (z.role === 'p2' || z.role === 'p3') && flagged(z.role, z.from) && m(z.from, z.y, z.h) })}
      {s.zones.filter(z => z.role === 'p3' && z.from < s.struct.n3).map(z => { const v = p.p3[z.from] ?? '', ok = sameNum(v, key?.p3[z.from] ?? ''); return <text key={z.name} class={ok ? 'ok' : 'no'} x={(z.x + z.w / 2) * 1000} y={(z.y + z.h) * H + 17}>{v || '–'}{!ok && key ? ` (${key.p3[z.from] ?? ''})` : ''}</text> })}
    </svg></div>
    <aside><div class="score"><strong>{g.ok ? fmt(g.total) : '–'}</strong>{g.ok && <small>{[e.struct.n1 && `I ${fmt(g.s1)}`, e.struct.n2 && `II ${fmt(g.s2)}`, e.struct.n3 && `III ${fmt(g.s3)}`].filter(Boolean).join('   ')}</small>}</div>
      <div class="pair"><label class="field"><span>{t('sbd')}</span><Text inputMode="numeric" value={p.sbd} list="sbds" class={p.sbd && /^\d+$/.test(p.sbd) && (!cls.value || st) ? '' : 'invalid'} onSave={v => edit({ sbd: v.trim() }, 'sbd')} /></label><label class="field"><span>{t('code')}</span><select value={key ? Object.keys(e.codes).find(c => e.codes[c] === key) : ''} class={key ? '' : 'invalid'} onChange={x => edit({ code: x.currentTarget.value }, 'code')}>{!key && <option value="">{p.code || '–'}</option>}{Object.keys(e.codes).map(c => <option>{c}</option>)}</select></label></div>
      <datalist id="sbds">{cls.value?.students.filter(x => !papers.value.some(y => y.sbd === x.sbd)).map(x => <option value={x.sbd}>{x.name}</option>)}</datalist>
      {e.struct.n3 > 0 && <div class="p3s">{Array.from({ length: s.struct.n3 }, (_, k) => <label class={`field${flagged('p3', k) ? ' flagged' : ''}`} key={k}><span>III.{k + 1}</span><Text value={p.p3[k] ?? ''} class={sameNum(p.p3[k] ?? '', key?.p3[k] ?? '') ? 'right' : 'wrong'} onSave={v => { const a = p.p3.slice(); a[k] = v.trim().replace('.', ','); edit({ p3: a }, 'p3', k) }} /></label>)}</div>}
      {!p.checked && flagCells.length > 0 && <ul class="flags">{flagCells.map(f => <li>{t(`part${f.part[1]}` as TKey)} {t('question').toLowerCase()} {f.i + 1}: {t(`flag.${f.why}` as TKey)}</li>)}</ul>}
      <div class="acts"><Danger icon={<Trash2 size={18} />} label={t('delete')} ask={t('sure')} onDo={() => { removePaper(p.id); review.value = null }} />{!p.checked && issues(p, e).length > 0 ? <Btn kind="main" onClick={next}>{t('review.ok')}</Btn> : <Btn kind="main" onClick={() => { review.value = null }}>{t('done')}</Btn>}</div></aside>
  </div>
}
