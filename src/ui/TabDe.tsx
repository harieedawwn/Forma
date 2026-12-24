import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { BookOpen, ChevronDown, CircleAlert, Download, FileDown, FileUp, Lock, LockOpen, Pin, Printer, RotateCcw, Shuffle, Sheet, ScanQrCode } from 'lucide-preact'
import type { Exam, Key } from '../core/types'
import type { Question, Warn } from '../core/docx'
import { cleanNum } from '../core/docx'
import { keyOf, resolveCodes } from '../core/shuffle'
import { parseAnswerTable, typeP1, typeP2, typeP3, type Bundle } from '../core/answers'
import { parseCsv, readXlsx } from '../core/xlsx'
import { autoScore } from '../core/score'
import { matchPreset, PRESETS } from '../core/presets'
import { docBusy, docState, examHtml, exportOrigin, importDoc, loadDoc, packZip, reshuffle } from '../store/doc'
import { applyExamPreset, go, papers, patchExam, saveExam, settings, toast } from '../store/state'
import { printPage, saveFile } from '../core/platform'
import { t, type TKey } from '../i18n'
import { Btn, Field, Num, pickFile, Seg, Stepper, Switch, Text, useDrop } from './kit'
import { sheetPdf } from './TabPhieu'
import { QrScan, saveError } from './Qr'
import { printHtml } from './print'

export const docError = (e: unknown) => { const m = (e as Error).message; toast(t((['oldDoc', 'notDocx', 'noQuestions', 'scannedPdf', 'empty', 'tooBig'].includes(m) ? `err.${m}` : 'err.any') as TKey), 'bad') }

export function TabDe({ e }: { e: Exam }) {
  useEffect(() => { loadDoc(e).catch(docError) }, [e.id])
  const s = docState.value?.id === e.id ? docState.value : null
  if (e.docName && docBusy.value && !s) return <div class="loading"><span class="spin" />{t('loading')}</div>
  return s ? <WithDoc e={e} /> : <KeyOnly e={e} />
}

const PART = { mc: 'part1', tf: 'part2', sa: 'part3', essay: 'part4' } as const
function WithDoc({ e }: { e: Exam }) {
  const s = docState.value!, p = s.parsed, [code, setCode] = useState(''), [sel, setSel] = useState<string | null>(null), [side, setSide] = useState<'set' | 'view'>('set')
  const view = useRef<HTMLDivElement>(null), [zip, setZip] = useState<number | null>(null), [origBusy, setOrigBusy] = useState(false)
  const [editCodes, setEditCodes] = useState(false)
  const set = (o: Partial<Exam['opts']>) => saveExam(reshuffle({ ...e, opts: { ...e.opts, ...o } }, p))
  const cur = e.codes[code] ? code : ''
  const activeCodes = resolveCodes(e.opts)
  const html = useMemo(() => examHtml(e, s, cur), [s, cur, e.plans, e.keyFix, e.opts.header, e.name, e.subject, e.minutes, e.department, e.org, e.schoolYear, e.examType, settings.value.school])
  const warns = p.questions.filter(q => q.warn.length && !e.keyFix?.[q.id]), noKey = p.questions.filter(q => q.type !== 'essay' && !keyOf(q, e.keyFix))
  const over = e.struct.n1 > 40 || e.struct.n2 > 8 || e.struct.n3 > 6
  const open = (id: string) => { setSel(sel === id ? null : id); setCode(''); requestAnimationFrame(() => document.getElementById('q-' + id)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })) }
  const lock = () => { if (!e.locked) patchExam({ locked: true }) }
  const downloadOrigin = async () => {
    setOrigBusy(true)
    try { const d = await exportOrigin(e, s); await saveFile(`${e.name} (${t('de.originFile')}).docx`, d, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') } catch (x) { saveError(x) } finally { setOrigBusy(false) }
  }
  const downloadMix = async () => {
    setZip(0)
    try { const z = await packZip(e, s, await sheetPdf(e, [undefined]).catch(() => null), (a, b) => setZip(a / b)); await saveFile(`${e.name}.zip`, z, 'application/zip'); lock() } catch (x) { saveError(x) } finally { setZip(null) }
  }
  const print = async () => { try { await printHtml((cur ? [cur] : Object.keys(e.codes)).map(c => `<article class="paper">${examHtml(e, s, c)}</article>`).join(''), () => printPage(e.name)); lock() } catch (x) { saveError(x) } }
  const updateCustomCode = (idx: number, raw: string) => {
    const val = raw.trim()
    if (!/^\d{2,6}$/.test(val)) return toast(t('err.code'), 'bad')
    if (activeCodes.some((c, j) => j !== idx && c === val)) return toast(t('err.codeDup'), 'bad')
    set({ customCodes: activeCodes.map((c, j) => (j === idx ? val : c)) })
  }
  const q = p.questions.find(x => x.id === sel)
  return <div class="work" data-side={side}>
    <div class="side-pick"><Seg value={side} onChange={setSide} options={[['set', t('de.setup')], ['view', t('de.view')]]} /></div>
    <aside class="pane">
      <div class="pane-body">
        <Info e={e} full />
        <PresetPicker e={e} />
        <fieldset class="group" disabled={e.locked}>
          <div class="pair"><Field label={t('de.count')}><Stepper label={t('de.count')} value={e.opts.count} min={1} max={200} onChange={count => set({ count, customCodes: e.opts.customCodes?.slice(0, count) })} /></Field>
            <Field label={t('de.start')}><Text inputMode="numeric" maxLength={6} value={e.opts.start} onSave={v => /^\d{2,6}$/.test(v) ? set({ start: v, customCodes: undefined }) : toast(t('err.code'), 'bad')} /></Field></div>
          <div class="chips">{([['questions', 'de.mixQ'], ['options', 'de.mixO'], ['header', 'de.header']] as const).map(([k, l]) => <button type="button" key={k} aria-pressed={e.opts[k]} onClick={() => set({ [k]: !e.opts[k] })}>{t(l)}</button>)}</div>
          <div class="code-edit-wrap">
            <button type="button" class={`code-edit-toggle${editCodes ? ' open' : ''}`} aria-expanded={editCodes} onClick={() => setEditCodes(v => !v)}>
              <span>{t('de.editCodes')}</span>
              <ChevronDown size={16} />
            </button>
            {editCodes && <div class="code-edit-body">
              <div class="code-edit-grid">
                {activeCodes.map((c, idx) => <label class="code-edit-item" key={idx}>
                  <small>{idx + 1}.</small>
                  <Text inputMode="numeric" maxLength={6} aria-label={`${t('code')} ${idx + 1}`} value={c} onSave={v => updateCustomCode(idx, v)} />
                </label>)}
              </div>
              {e.opts.customCodes?.length && <Btn kind="quiet" icon={<RotateCcw size={15} />} onClick={() => set({ customCodes: undefined })}>{t('de.resetCodes')}</Btn>}
            </div>}
          </div>
        </fieldset>
        {e.locked && <div class="note"><Lock size={16} /><span>{t('de.locked')}</span><Btn kind="quiet" icon={<LockOpen size={16} />} onClick={() => patchExam({ locked: false })}>{t('de.unlock')}</Btn></div>}
        {e.locked && papers.value.length > 0 && <p class="small">{t('de.lockedPapers', { n: papers.value.length })}</p>}
        {over && <div class="note bad"><CircleAlert size={16} /><span>{t('de.over')}</span></div>}
        {(['mc', 'tf', 'sa', 'essay'] as const).map(ty => { const qs = p.questions.filter(x => x.type === ty); return qs.length > 0 && <section class="qs" key={ty}><h3>{t(PART[ty])}<small>{t('n.questions', { n: qs.length })}</small></h3>
          <div class={`qgrid ${ty}`}>{qs.map(x => <button type="button" key={x.id} aria-pressed={sel === x.id} class={`${x.warn.length && !e.keyFix?.[x.id] ? 'warn' : ''}${ty !== 'essay' && !keyOf(x, e.keyFix) ? ' miss' : ''}`} onClick={() => open(x.id)}><b>{x.num}</b><span>{ty === 'essay' ? '' : keyOf(x, e.keyFix) || '?'}</span>{(e.opts.lockQ.includes(x.id) || e.opts.lockO.includes(x.id) || (x.autoLock && ty !== 'essay')) && <Pin size={11} />}</button>)}</div>
          {q && q.type === ty && <QEdit q={q} e={e} set={set} fix={v => saveExam(reshuffle({ ...e, keyFix: { ...e.keyFix, [q.id]: v } }, p))} />}</section> })}
        {warns.length > 0 && !sel && <button type="button" class="note warn" onClick={() => open(warns[0].id)}><CircleAlert size={16} /><span>{t('de.warns', { n: warns.length })}</span></button>}
      </div>
      <footer class="pane-foot stack">
        <div class="foot-row">
          <Btn class="grow" icon={<FileDown size={18} />} busy={origBusy} onClick={downloadOrigin}>{t('de.downloadOrigin')}</Btn>
          <Btn icon={<Printer size={18} />} aria-label={t('print')} title={t('print')} onClick={print} />
          <Btn icon={<Shuffle size={18} />} aria-label={t('de.again')} title={t('de.again')} disabled={e.locked} onClick={() => { set({ seed: e.id + Date.now().toString(36) }); toast(t('de.againDone'), 'ok') }} />
        </div>
        <div class="foot-row">
          <Btn kind="main" class="grow" icon={<Download size={18} />} busy={zip !== null} disabled={!Object.keys(e.codes).length} onClick={downloadMix}>{zip === null ? t('de.downloadMix') : t('de.packing', { n: Math.round(zip * 100) })}</Btn>
        </div>
      </footer>
    </aside>
    <main class="stage">
      <div class="codes"><div class="codetabs" role="tablist" aria-label={t('code')}><button role="tab" aria-selected={!cur} onClick={() => setCode('')}>{t('de.origin')}</button>{Object.keys(e.codes).map(c => <button role="tab" key={c} aria-selected={cur === c} onClick={() => setCode(c)}>{c}</button>)}</div>
        <Btn kind="quiet" icon={<FileUp size={16} />} onClick={() => e.locked ? toast(t('err.locked'), 'bad') : pickFile('.docx,.pdf', false, f => importDoc(f[0], e).catch(docError))}>{t('de.replace')}</Btn></div>
      <div class="desk" ref={view} tabIndex={0} aria-label={t('de.view')} role="region"><article class="paper" key={cur} dangerouslySetInnerHTML={{ __html: html }} /></div>
      {noKey.length > 0 && !sel && <p class="stage-note">{t('de.noKey', { n: noKey.length })}</p>}
    </main>
  </div>
}

const Info = ({ e, full }: { e: Exam; full?: boolean }) => <div class="group">
  {full && <div class="pair">
    <Field label={t('de.department')}><Text value={e.department ?? ''} placeholder={t('de.departmentPh')} onSave={v => patchExam({ department: v.trim() || undefined })} /></Field>
    <Field label={t('de.org')}><Text value={e.org ?? ''} placeholder={settings.value.school} onSave={v => patchExam({ org: v.trim() || undefined })} /></Field>
  </div>}
  <Field label={t('exam.name')}><Text value={e.name} onSave={v => v.trim() && patchExam({ name: v.trim() })} /></Field>
  {full && <div class="pair">
    <Field label={t('exam.schoolYear')}><Text value={e.schoolYear ?? ''} placeholder={t('exam.schoolYearPh')} onSave={v => patchExam({ schoolYear: v.trim() || undefined })} /></Field>
    <Field label={t('de.examType')}><Text value={e.examType ?? ''} placeholder={t('de.examTypeDef')} onSave={v => patchExam({ examType: v.trim() || undefined })} /></Field>
  </div>}
  <div class="pair">
    <Field label={t('exam.subject')}><Text value={e.subject} placeholder={t('exam.subjectPh')} onSave={subject => patchExam({ subject })} /></Field>
    <Field label={t('exam.minutes')}><Num value={e.minutes} min={1} max={300} onSave={minutes => patchExam({ minutes: Math.round(minutes) })} /></Field>
  </div>
</div>

const PresetPicker = ({ e }: { e: Exam }) => {
  const cur = matchPreset(e)?.id ?? ''
  return <Field label={t('de.preset')}>
    <select aria-label={t('de.preset')} value={cur} onChange={ev => { const id = ev.currentTarget.value; if (!id) return; applyExamPreset(id); const p = PRESETS.find(x => x.id === id)!; if (e.docName && (p.struct.n1 !== e.struct.n1 || p.struct.n2 !== e.struct.n2 || p.struct.n3 !== e.struct.n3)) { ev.currentTarget.value = cur; toast(t('de.presetKeep', { a: e.struct.n1, b: e.struct.n2, c: e.struct.n3 }), 'info') } }}>
      <option value="">{t('de.presetCustom')}</option>
      {PRESETS.map(p => <option key={p.id} value={p.id}>{t(p.label)} ({t('de.presetMeta', { a: p.struct.n1, b: p.struct.n2, c: p.struct.n3, m: p.minutes })})</option>)}
    </select>
  </Field>
}

function QEdit({ q, e, set, fix }: { q: Question; e: Exam; set: (o: Partial<Exam['opts']>) => void; fix: (v: string) => void }) {
  const a = keyOf(q, e.keyFix), tog = (k: 'lockQ' | 'lockO') => set({ [k]: e.opts[k].includes(q.id) ? e.opts[k].filter(x => x !== q.id) : [...e.opts[k], q.id] })
  return <div class="qedit">
    {q.warn.length > 0 && !e.keyFix?.[q.id] && <p class="warn-text">{q.warn.map((w: Warn) => t(`warn.${w}` as TKey)).join(' ')}</p>}
    {q.type === 'mc' && <div class="abcd" role="radiogroup" aria-label={t('answer')}>{'ABCD'.split('').map(l => <button type="button" role="radio" aria-checked={a === l} onClick={() => fix(l)}>{l}</button>)}</div>}
    {q.type === 'tf' && <div class="abcd">{[0, 1, 2, 3].map(i => <button type="button" aria-pressed={a[i] === 'Đ'} onClick={() => fix([...a.padEnd(4, 'S')].map((c, j) => j === i ? (c === 'Đ' ? 'S' : 'Đ') : c).join(''))}><small>{'abcd'[i]}</small>{a[i] === 'Đ' ? 'Đ' : 'S'}</button>)}</div>}
    {q.type === 'sa' && <Field label={t('answer')}><Text value={a} inputMode="text" onSave={v => fix(cleanNum(v))} /></Field>}
    <fieldset disabled={e.locked}><Switch on={e.opts.lockQ.includes(q.id)} onChange={() => tog('lockQ')}>{t('de.keepPlace')}</Switch>
      {(q.type === 'mc' || q.type === 'tf') && <Switch on={q.autoLock || e.opts.lockO.includes(q.id)} disabled={q.autoLock} onChange={() => tog('lockO')}>{t('de.keepOptions')}</Switch>}</fieldset>
  </div>
}

/* ---------- bài không có file Word: chỉ nhập đáp án ---------- */
function KeyOnly({ e }: { e: Exam }) {
  const [scan, setScan] = useState(false), codes = Object.keys(e.codes), [add, setAdd] = useState('')
  const merge = (b: Bundle | null) => {
    if (!b || !Object.keys(b.codes).length) return toast(t('err.noKey'), 'bad')
    const all = { ...e.codes, ...b.codes }, ks = Object.values(all), n = (p: keyof Key) => Math.max(0, ...ks.map(k => k[p].length)), struct = { n1: n('p1'), n2: n('p2'), n3: n('p3') }
    saveExam({ ...e, codes: all, maps: b.maps ? { ...e.maps, ...b.maps } : e.maps, origin: b.origin ?? e.origin, struct, score: autoScore(struct), codeDigits: Math.max(...Object.keys(all).map(c => c.length)) }); toast(t('key.got', { n: Object.keys(b.codes).length }), 'ok')
  }
  const files = async (fs: File[]) => {
    const f = fs[0]
    try {
      if (/\.(?:docx?|pdf)$/i.test(f.name)) await importDoc(f, e).catch(docError)
      else if (/\.csv$/i.test(f.name)) merge(parseAnswerTable([{ name: '', rows: parseCsv(await f.text()) }]))
      else merge(parseAnswerTable(await readXlsx(await f.arrayBuffer())))
    } catch { toast(t('err.xlsx'), 'bad') }
  }
  const d = useDrop(files), set = (c: string, p: keyof Key, v: string[]) => saveExam({ ...e, codes: { ...e.codes, [c]: { ...e.codes[c], [p]: v } } })
  const struct = (o: Partial<Exam['struct']>) => { const s = { ...e.struct, ...o }; saveExam({ ...e, struct: s, score: autoScore(s) }) }
  const addCode = () => { const c = add.trim(); if (!/^\d{2,6}$/.test(c)) return toast(t('err.code'), 'bad'); if (!e.codes[c]) saveExam({ ...e, codes: { ...e.codes, [c]: { p1: [], p2: [], p3: [] } }, codeDigits: Math.max(c.length, codes.length ? e.codeDigits : 0) }); setAdd('') }
  return <div class="work" data-side="both" {...d.props}>
    <aside class="pane"><div class="pane-body"><Info e={e} />
      <PresetPicker e={e} />
      <div class="group three"><Field label={t('part1')}><Num value={e.struct.n1} max={40} onSave={n => struct({ n1: Math.min(40, Math.round(n)) })} /></Field><Field label={t('part2')}><Num value={e.struct.n2} max={16} onSave={n => struct({ n2: Math.min(16, Math.round(n)) })} /></Field><Field label={t('part3')}><Num value={e.struct.n3} max={12} onSave={n => struct({ n3: Math.min(12, Math.round(n)) })} /></Field></div>
      <div class="group"><Btn icon={<ScanQrCode size={18} />} onClick={() => setScan(true)}>{t('key.scan')}</Btn><Btn icon={<Sheet size={18} />} onClick={() => pickFile('.xlsx,.csv', false, files)}>{t('key.excel')}</Btn><Btn icon={<FileUp size={18} />} onClick={() => pickFile('.docx,.pdf', false, files)}>{t('key.word')}</Btn><Btn icon={<BookOpen size={18} />} onClick={() => go('/tao-de')}>{t('bank.fromBank')}</Btn></div>
    </div></aside>
    <main class={`stage${d.over ? ' over' : ''}`}><div class="keys">
      {codes.map(c => { const k = e.codes[c]; return <section class="keycard" key={c}><header><h3>{t('code')} {c}</h3><Btn kind="quiet" onClick={() => { const x = { ...e.codes }; delete x[c]; patchExam({ codes: x }) }}>{t('delete')}</Btn></header>
        {e.struct.n1 > 0 && <KeyLine label={t('part1')} n={k.p1.filter(Boolean).length} of={e.struct.n1} value={(k.p1.join('').match(/.{1,5}/g) ?? []).join(' ')} ph="ABCDA BCDAB" save={v => set(c, 'p1', typeP1(v))} />}
        {e.struct.n2 > 0 && <KeyLine label={t('part2')} n={k.p2.filter(x => x.length === 4).length} of={e.struct.n2} value={k.p2.join(' ')} ph="ĐSĐS SSĐĐ" save={v => set(c, 'p2', typeP2(v))} />}
        {e.struct.n3 > 0 && <KeyLine label={t('part3')} n={k.p3.filter(Boolean).length} of={e.struct.n3} value={k.p3.join('; ')} ph="3,5; -2; 10" save={v => set(c, 'p3', typeP3(v))} />}</section> })}
      <form class="addcode" onSubmit={x => { x.preventDefault(); addCode() }}><input type="text" inputMode="numeric" maxLength={6} aria-label={t('code')} placeholder={t('key.codePh')} value={add} onInput={x => setAdd(x.currentTarget.value)} /><Btn kind={codes.length ? 'plain' : 'main'} type="submit">{t('key.add')}</Btn></form>
    </div></main>
    {scan && <QrScan title={t('key.scan')} onClose={() => setScan(false)} onKeys={b => merge(b)} />}
  </div>
}
const KeyLine = ({ label, n, of, value, ph, save }: { label: string; n: number; of: number; value: string; ph: string; save: (v: string) => void }) =>
  <div class="keyline"><Field label={label}><Text value={value} placeholder={ph} spellcheck={false} onSave={save} /></Field><span class={n === of ? 'full' : 'part'}>{n}/{of}</span></div>
