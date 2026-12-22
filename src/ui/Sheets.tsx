import { useEffect, useRef, useState } from 'preact/hooks'
import { FileUp, Plus, Save, Trash2, ScanSearch, FileJson, Undo2 } from 'lucide-preact'
import type { Template, Zone, ZoneType } from '../core/types'
import { cell, toGray } from '../core/omr'
import { detect, finish, fromPhieuJson, toPhieuJson } from '../core/detect'
import { loadBitmap, openPdf, pdfPage, pixels } from '../core/scan'
import { BUILTIN, customSheets, go, removeSheet, saveSheet, toast } from '../store/state'
import { saveFile } from '../core/platform'
import { uid } from '../core/rng'
import { t, type TKey } from '../i18n'
import { Btn, Danger, Field, pickFile, Seg, Stepper, Text, useDrop } from './kit'
import { Schematic } from './TabPhieu'

async function fromFile(f: File): Promise<Template> {
  if (/\.json$/i.test(f.name)) {
    const s = fromPhieuJson(JSON.parse(await f.text()), uid()); if (!s) throw new Error('json')
    if (!s.marks.length) { if (!s.image) s.marks = [[0.03, 0.02], [0.97, 0.02], [0.03, 0.98], [0.97, 0.98]]; else { const b = await loadBitmap(await (await fetch(s.image)).blob()), d = pixels(b.src, b.w, b.h, 1700), r = detect(toGray(d.data, d.width, d.height)); s.marks = r.marks; s.r = r.zones.length ? r.r : s.r; b.close() } }
    return s
  }
  let src: CanvasImageSource, w: number, h: number
  if (/\.pdf$/i.test(f.name)) { const c = await pdfPage(await openPdf(await f.arrayBuffer()), 1, 2400); src = c; w = c.width; h = c.height } else { const b = await loadBitmap(f); src = b.src; w = b.w; h = b.h }
  const c = document.createElement('canvas'), k = Math.min(1, 1500 / w); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)
  const d = pixels(c, c.width, c.height, 1200 * Math.max(1, h / w)), r = detect(toGray(d.data, d.width, d.height))
  return finish({ id: uid(), name: f.name.replace(/\.\w+$/, ''), ratio: h / w, marks: r.marks, r: r.r, zones: r.zones, struct: { n1: 0, n2: 0, n3: 0 }, sbdDigits: 0, codeDigits: 0, image: c.toDataURL('image/jpeg', 0.8) })
}
const KIND: [string, ZoneType, Zone['role'], number, number][] = [['sbd', 'digits', 'sbd', 10, 8], ['code', 'digits', 'code', 10, 4], ['p1', 'choices', 'p1', 10, 4], ['p2', 'yesno', 'p2', 4, 2], ['p3', 'decimal', 'p3', 12, 4]]

export function Sheets({ id }: { id: string }) {
  const all = [...customSheets.value, ...BUILTIN], cur = all.find(s => s.id === id) ?? all[0], mine = customSheets.value.some(s => s.id === cur?.id), [draft, setDraft] = useState<Template | null>(null), [busy, setBusy] = useState(false)
  const open = async (fs: File[]) => { setBusy(true); try { const s = await fromFile(fs[0]); setDraft(s); if (!/\.json$/i.test(fs[0].name)) toast(s.zones.length ? t('sheets.found', { n: s.zones.length }) : t('sheets.none'), s.zones.length ? 'ok' : 'bad') } catch (x) { console.error(x); toast(t('err.sheet'), 'bad') } finally { setBusy(false) } }
  const d = useDrop(open)
  if (draft) return <Editor init={draft} onClose={s => { setDraft(null); if (s) go(`/mau/${s.id}`) }} />
  return <div class="work" data-side="both" {...d.props}><aside class="pane slim"><div class="pane-body"><Btn kind="main" busy={busy} icon={<FileUp size={18} />} onClick={() => pickFile('.pdf,.json,image/*', false, open)}>{t('sheets.add')}</Btn><nav class="picks">{all.map(s => <a class="pick" href={`#/mau/${s.id}`} aria-current={s.id === cur.id ? 'page' : undefined}><span><b>{s.name}</b><small>{s.struct.n1} - {s.struct.n2} - {s.struct.n3}</small></span></a>)}</nav></div></aside>
    <main class={`stage${d.over ? ' over' : ''}`}><header class="bar"><h2>{cur.name}</h2><span class="sp" />{mine && <><Btn onClick={() => setDraft(cur)}>{t('edit')}</Btn><Danger icon={<Trash2 size={18} />} ask={t('sure')} label={t('delete')} onDo={() => { removeSheet(cur.id); go('/mau') }} /></>}<Btn icon={<FileJson size={18} />} onClick={() => saveFile(`${cur.name}.json`, new TextEncoder().encode(JSON.stringify(toPhieuJson(cur))), 'application/json')}>{t('sheets.export')}</Btn></header><div class="desk fit"><div class="sheetview"><Schematic s={cur} /></div></div></main></div>
}

type Drag = { i: number; mode: string; x: number; y: number; z: Zone; m?: [number, number] }
function Editor({ init, onClose }: { init: Template; onClose: (s?: Template) => void }) {
  const [s, setS] = useState(init), [sel, setSel] = useState(-1), svg = useRef<SVGSVGElement>(null), drag = useRef<Drag | null>(null), past = useRef<Template[]>([]), H = 1000 * s.ratio, z = s.zones[sel]
  const push = (n: Template) => { past.current = [...past.current.slice(-40), s]; setS(n) }, undo = () => { const p = past.current.pop(); if (p) setS(p) }
  const setZ = (i: number, o: Partial<Zone>, save = true) => { const n = { ...s, zones: s.zones.map((q, j) => j === i ? { ...q, ...o } : q) }; save ? push(n) : setS(n) }
  const at = (e: PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
  const down = (e: PointerEvent, i: number, mode: string) => { e.stopPropagation(); e.preventDefault(); const [x, y] = at(e); past.current = [...past.current.slice(-40), s]; drag.current = { i, mode, x, y, z: s.zones[i], m: mode === 'mark' ? s.marks[i] : undefined }; if (mode !== 'mark') setSel(i); svg.current!.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; const [x, y] = at(e), dx = x - d.x, dy = y - d.y; if (d.mode === 'mark') return setS({ ...s, marks: s.marks.map((m, j) => j === d.i ? [d.m![0] + dx, d.m![1] + dy] : m) }); const q = d.z; setZ(d.i, d.mode === 'move' ? { x: q.x + dx, y: q.y + dy } : { ...(d.mode.includes('l') ? { x: q.x + dx, w: Math.max(0.01, q.w - dx) } : {}), ...(d.mode.includes('r') ? { w: Math.max(0.01, q.w + dx) } : {}), ...(d.mode.includes('t') ? { y: q.y + dy, h: Math.max(0.01, q.h - dy) } : {}), ...(d.mode.includes('b') ? { h: Math.max(0.01, q.h + dy) } : {}) }, false) }
  const add = (k: typeof KIND[0]) => { const [, type, role, rows, cols] = k, same = s.zones.filter(q => q.role === role), l = same[same.length - 1], from = role === 'p1' && l ? l.from + l.rows : role[0] === 'p' ? same.length : 0; push({ ...s, zones: [...s.zones, { name: `${t(`kind.${role}` as TKey)}${role[0] === 'p' ? ` ${from + 1}` : ''}`, type, role, from, x: l ? Math.min(0.95 - l.w, l.x + l.w * 1.35) : 0.3, y: l?.y ?? 0.4, w: l?.w ?? cols * 0.03, h: l?.h ?? rows * 0.02, rows: l?.rows ?? rows, cols }] }); setSel(s.zones.length) }
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as Element).tagName === 'INPUT') return; if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo() } if (sel < 0) return; const st = (e.shiftKey ? 8 : 1) / 1500, d: Record<string, Partial<Zone>> = { ArrowLeft: { x: z.x - st }, ArrowRight: { x: z.x + st }, ArrowUp: { y: z.y - st }, ArrowDown: { y: z.y + st } }; if (d[e.key]) { e.preventDefault(); setZ(sel, d[e.key]) } if (e.key === 'Delete') { push({ ...s, zones: s.zones.filter((_, j) => j !== sel) }); setSel(-1) } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) })
  const save = () => { const n = finish(s); if (!n.zones.some(q => q.role[0] === 'p')) return toast(t('sheets.noPart'), 'bad'); if (!n.codeDigits) toast(t('sheets.noCode'), 'info'); saveSheet(n); onClose(n) }
  return <div class="work" data-side="both"><aside class="pane"><div class="pane-body"><Field label={t('sheets.name')}><Text value={s.name} onSave={name => name.trim() && push({ ...s, name: name.trim() })} /></Field>
    <div class="adders">{KIND.map(k => <Btn icon={<Plus size={16} />} onClick={() => add(k)}>{t(`kind.${k[0]}` as TKey)}</Btn>)}</div>
    {z && <div class="qedit"><Seg label={t('sheets.kind')} value={z.role} onChange={r => { const k = KIND.find(q => q[2] === r)!; setZ(sel, { role: k[2], type: k[1], name: t(`kind.${r}` as TKey) }) }} options={KIND.map(k => [k[2], t(`short.${k[0]}` as TKey)])} /><div class="pair"><Field label={t('sheets.rows')}><Stepper label={t('sheets.rows')} value={z.rows} min={1} max={60} onChange={rows => setZ(sel, { rows, h: z.h / z.rows * rows })} /></Field><Field label={t('sheets.cols')}><Stepper label={t('sheets.cols')} value={z.cols} min={1} max={12} onChange={cols => setZ(sel, { cols, w: z.w / z.cols * cols })} /></Field></div>{z.role[0] === 'p' && <Field label={t('sheets.from')}><Stepper label={t('sheets.from')} value={z.from + 1} min={1} max={60} onChange={n => setZ(sel, { from: n - 1 })} /></Field>}<Btn kind="quiet" icon={<Trash2 size={16} />} onClick={() => { push({ ...s, zones: s.zones.filter((_, j) => j !== sel) }); setSel(-1) }}>{t('delete')}</Btn></div>}
    <Field label={t('sheets.bubble')}><input type="range" min="50" max="140" value={s.r * 10000} onInput={e => setS({ ...s, r: +e.currentTarget.value / 10000 })} /></Field></div>
    <footer class="pane-foot"><Btn kind="main" icon={<Save size={18} />} onClick={save}>{t('save')}</Btn><Btn icon={<Undo2 size={18} />} aria-label={t('undo')} onClick={undo} />{s.image && <Btn icon={<ScanSearch size={18} />} aria-label={t('sheets.detect')} title={t('sheets.detect')} onClick={async () => { const b = await loadBitmap(await (await fetch(s.image!)).blob()), d = pixels(b.src, b.w, b.h, 1200 * Math.max(1, s.ratio)), r = detect(toGray(d.data, d.width, d.height)); b.close(); push({ ...s, zones: r.zones, r: r.r, marks: r.marks }); setSel(-1) }} />}<Btn onClick={() => onClose()}>{t('cancel')}</Btn></footer></aside>
    <main class="stage"><div class="desk"><svg ref={svg} class="editor" viewBox={`0 0 1000 ${H}`} onPointerDown={() => setSel(-1)} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>{s.image && <image href={s.image} width="1000" height={H} />}
      {s.marks.map(([x, y], i) => <rect key={i} class="mk" x={x * 1000 - 15} y={y * H - 15} width="30" height="30" onPointerDown={e => down(e, i, 'mark')} />)}
      {s.zones.map((q, i) => <g key={i} class={i === sel ? 'sel' : ''}><rect class="z" x={q.x * 1000} y={q.y * H} width={q.w * 1000} height={q.h * H} onPointerDown={e => down(e, i, 'move')} />{Array.from({ length: q.rows * q.cols }, (_, k) => { const a = Math.floor(k / q.cols), b = k % q.cols; if (q.type === 'decimal' && ((a === 0 && b > 0) || (a === 1 && (b === 0 || b === q.cols - 1)))) return null; const [x, y] = cell(q, a, b); return <circle cx={x * 1000} cy={y * H} r={s.r * 1000} /> })}<text x={q.x * 1000 + 2} y={q.y * H - 4}>{q.name}</text>
        {i === sel && ['lt', 't', 'rt', 'r', 'rb', 'b', 'lb', 'l'].map(m => <rect key={m} class={`hd ${m}`} x={(q.x + (m.includes('l') ? 0 : m.includes('r') ? q.w : q.w / 2)) * 1000 - 7} y={(q.y + (m.includes('t') ? 0 : m.includes('b') ? q.h : q.h / 2)) * H - 7} width="14" height="14" onPointerDown={e => down(e, i, m)} />)}</g>)}</svg></div></main></div>
}
