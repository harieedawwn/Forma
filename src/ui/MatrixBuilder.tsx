import { useMemo, useState } from 'preact/hooks'
import { ArrowLeft, BookOpen, Check, CircleAlert, RotateCcw, Sparkles } from 'lucide-preact'
import type { BankQuestion, BankType } from '../core/types'
import {
  assembleDocxFromBank, buildMatrixRows, drawQuestionsFromMatrix, KHTN_SUBJECTS,
  resolvePreviewHtml, validateMatrix, type MatrixCounts,
} from '../core/bank'
import { PRESETS } from '../core/presets'
import { importDoc } from '../store/doc'
import { bank, go, pickedBankIds, saveExam, toast } from '../store/state'
import { t } from '../i18n'
import { Btn, Field, Num, Seg, Text } from './kit'
import { docError } from './TabDe'

type GradeFilter = 'all' | '10' | '11' | '12'
const TYPE_LABEL = { mc: 'part1', tf: 'part2', sa: 'part3' } as const
const cmpVi = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true })

const matchesGrade = (q: BankQuestion, g: GradeFilter) => g === 'all' || (q.grade ?? '') === g
const matchesSubject = (q: BankQuestion, s: string) => !s || q.subject === s

function collectSubjects(items: BankQuestion[]): string[] {
  const extras = [...new Set(items.map(q => q.subject.trim()).filter(s => s && !(KHTN_SUBJECTS as readonly string[]).includes(s)))]
    .sort(cmpVi)
  return [...KHTN_SUBJECTS, ...extras]
}

const formatSigned = (n: number) => (n > 0 ? `+${n}` : String(n))

export function MatrixBuilder() {
  const all = bank.value
  const pickedSet = pickedBankIds.value
  const [side, setSide] = useState<'set' | 'view'>('view')
  const [mode, setMode] = useState<'matrix' | 'manual'>('matrix')
  const [grade, setGrade] = useState<GradeFilter>('all')
  const [subjectPick, setSubjectPick] = useState('')
  const [presetId, setPresetId] = useState('')
  const [name, setName] = useState(() => t('bank.defaultExamName'))
  const [schoolYear, setSchoolYear] = useState('')
  const [subject, setSubject] = useState(() => all[0]?.subject || '')
  const [minutes, setMinutes] = useState(50)
  const [wants, setWants] = useState<Record<string, MatrixCounts>>({})
  const [busy, setBusy] = useState(false)

  const subjects = useMemo(() => collectSubjects(all), [all])
  const filtered = useMemo(
    () => all.filter(q => matchesGrade(q, grade) && matchesSubject(q, subjectPick)),
    [all, grade, subjectPick],
  )
  const rows = useMemo(() => buildMatrixRows(filtered, wants), [filtered, wants])
  const preset = useMemo(() => PRESETS.find(p => p.id === presetId), [presetId])
  const check = useMemo(() => validateMatrix(rows, preset), [rows, preset])

  const sumAvail = useMemo(() => rows.reduce(
    (acc, r) => ({ mc: acc.mc + r.avail.mc, tf: acc.tf + r.avail.tf, sa: acc.sa + r.avail.sa }),
    { mc: 0, tf: 0, sa: 0 },
  ), [rows])

  const livePicked = useMemo(() => {
    const valid = new Set(all.map(q => q.id))
    const next = new Set<string>()
    for (const id of pickedSet) if (valid.has(id)) next.add(id)
    return next
  }, [all, pickedSet])
  const pickedList = useMemo(() => all.filter(q => livePicked.has(q.id)), [all, livePicked])

  const togglePick = (id: string) => {
    const next = new Set(livePicked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    pickedBankIds.value = next
  }

  const setCell = (rowKey: string, part: BankType, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '')
    const val = clean ? Math.min(999, parseInt(clean, 10)) : 0
    setWants(prev => {
      const cur = prev[rowKey] ?? { mc: 0, tf: 0, sa: 0 }
      return { ...prev, [rowKey]: { ...cur, [part]: val } }
    })
  }

  const updateMetaFilter = (nextGrade: GradeFilter, nextSubj: string) => {
    setGrade(nextGrade)
    setSubjectPick(nextSubj)
    if (nextSubj) setSubject(nextGrade !== 'all' && !nextSubj.includes(nextGrade) ? `${nextSubj} ${nextGrade}` : nextSubj)
  }

  const applyPresetChoice = (id: string) => {
    setPresetId(id)
    const p = PRESETS.find(x => x.id === id)
    if (p) setMinutes(p.minutes)
  }

  const canCreate = mode === 'matrix' ? check.valid : pickedList.length > 0

  const create = async () => {
    let chosen: BankQuestion[]
    if (mode === 'manual') {
      chosen = pickedList
      if (!chosen.length) return toast(t('bank.errEmptyExam'), 'bad')
    } else {
      if (check.overflows.length) return toast(t('matrix.errOverflow'), 'bad')
      if (check.total.all <= 0) return toast(t('matrix.errEmpty'), 'bad')
      chosen = drawQuestionsFromMatrix(filtered, rows)
    }
    if (!chosen.length) return toast(t('bank.errEmptyExam'), 'bad')

    setBusy(true)
    try {
      const examName = name.trim() || t('bank.defaultExamName')
      const cleanSubj = subject.trim()
      const cleanYear = schoolYear.trim() || undefined
      const bytes = await assembleDocxFromBank(chosen, { name: examName, subject: cleanSubj, minutes })
      const file = new File([bytes as BlobPart], `${examName}.docx`, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      const created = await importDoc(file)
      saveExam({ ...created, name: examName, subject: cleanSubj, schoolYear: cleanYear, minutes })
      if (mode === 'manual') pickedBankIds.value = new Set()
      toast(t('bank.created', { n: chosen.length }), 'ok')
      go(`/e/${created.id}/de`)
    } catch (e) {
      docError(e)
    } finally {
      setBusy(false)
    }
  }

  const presetExact = check.presetDiff && check.presetDiff.mc === 0 && check.presetDiff.tf === 0 && check.presetDiff.sa === 0

  return <div class="work matrix-work" data-side={side}>
    <div class="side-pick"><Seg value={side} onChange={setSide} options={[['set', t('matrix.setup')], ['view', t('matrix.title')]]} /></div>
    <aside class="pane">
      <div class="pane-body">
        <div class="matrix-back">
          <Btn kind="quiet" icon={<ArrowLeft size={16} />} onClick={() => go('/')}>{t('back')}</Btn>
          <Btn kind="quiet" icon={<BookOpen size={16} />} onClick={() => go('/kho')}>{t('nav.bank')}</Btn>
        </div>

        <div class="group">
          <Field label={t('exam.name')}>
            <Text value={name} onSave={v => setName(v.trim() || t('bank.defaultExamName'))} />
          </Field>
          <div class="pair">
            <Field label={t('exam.schoolYear')}>
              <Text value={schoolYear} placeholder={t('exam.schoolYearPh')} onSave={setSchoolYear} />
            </Field>
            <Field label={t('exam.minutes')}>
              <Num value={minutes} min={1} max={300} onSave={v => setMinutes(Math.round(v))} />
            </Field>
          </div>
          <Field label={t('exam.subject')}>
            <Text value={subject} placeholder={t('exam.subjectPh')} onSave={setSubject} />
          </Field>
        </div>

        <div class="bank-filters">
          <div class="field">
            <span>{t('bank.grade')}</span>
            <Seg
              label={t('bank.grade')}
              value={grade}
              onChange={g => updateMetaFilter(g, subjectPick)}
              options={[['all', t('bank.allGrades')], ['10', '10'], ['11', '11'], ['12', '12']]}
            />
          </div>
          <Field label={t('bank.subject')}>
            <select aria-label={t('bank.subject')} value={subjectPick} onChange={e => updateMetaFilter(grade, e.currentTarget.value)}>
              <option value="">{t('bank.allSubjects')}</option>
              {subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>

        <Field label={t('de.preset')}>
          <select aria-label={t('de.preset')} value={presetId} onChange={e => applyPresetChoice(e.currentTarget.value)}>
            <option value="">{t('de.presetCustom')}</option>
            {PRESETS.map(p => <option key={p.id} value={p.id}>{t(p.label)} ({t('de.presetMeta', { a: p.struct.n1, b: p.struct.n2, c: p.struct.n3, m: p.minutes })})</option>)}
          </select>
        </Field>

        <div class="field">
          <span>{t('matrix.mode')}</span>
          <Seg
            label={t('matrix.mode')}
            value={mode}
            onChange={setMode}
            options={[['matrix', t('matrix.modeMatrix')], ['manual', `${t('bank.modePicked')} (${pickedList.length})`]]}
          />
        </div>

        {mode === 'matrix' && preset && check.presetDiff && (
          <div class={`note${presetExact ? '' : ' warn'}`}>
            <CircleAlert size={16} />
            <span>
              {presetExact
                ? t('matrix.presetOk')
                : t('matrix.presetDiff', {
                    a: `${check.total.mc}/${preset.struct.n1} (${formatSigned(check.presetDiff.mc)})`,
                    b: `${check.total.tf}/${preset.struct.n2} (${formatSigned(check.presetDiff.tf)})`,
                    c: `${check.total.sa}/${preset.struct.n3} (${formatSigned(check.presetDiff.sa)})`,
                  })}
            </span>
          </div>
        )}

        {mode === 'matrix' && check.overflows.length > 0 && (
          <div class="note bad">
            <CircleAlert size={16} />
            <span>{t('matrix.errOverflow')}</span>
          </div>
        )}
      </div>

      <footer class="pane-foot">
        <Btn kind="main" class="grow" icon={<Sparkles size={18} />} busy={busy} disabled={!canCreate} onClick={create}>
          {mode === 'matrix'
            ? (check.total.all > 0 ? t('matrix.createN', { n: check.total.all }) : t('matrix.create'))
            : t('bank.createExamN', { n: pickedList.length })}
        </Btn>
      </footer>
    </aside>

    <main class="stage">
      <header class="bar">
        <h2>{mode === 'matrix' ? t('matrix.title') : t('bank.modePicked')}</h2>
        <span class="sp" />
        {mode === 'matrix' && check.total.all > 0 && (
          <Btn kind="quiet" icon={<RotateCcw size={16} />} onClick={() => setWants({})}>{t('matrix.reset')}</Btn>
        )}
        {mode === 'manual' && livePicked.size > 0 && (
          <Btn kind="quiet" onClick={() => { pickedBankIds.value = new Set() }}>{t('bank.clearSel')}</Btn>
        )}
      </header>

      <div class="desk matrix-desk">
        {all.length === 0 ? (
          <div class="blank">
            <p>{t('bank.empty')}</p>
            <Btn kind="main" icon={<BookOpen size={18} />} onClick={() => go('/kho')}>{t('matrix.openBank')}</Btn>
          </div>
        ) : mode === 'matrix' ? (
          rows.length === 0 ? (
            <div class="blank"><p>{t('bank.emptyFilter')}</p></div>
          ) : (
            <div class="matrix-wrap">
              <table class="matrix-tbl">
                <thead>
                  <tr>
                    <th>{t('matrix.colScope')}</th>
                    <th>{t('matrix.colP1')}</th>
                    <th>{t('matrix.colP2')}</th>
                    <th>{t('matrix.colP3')}</th>
                    <th class="num">{t('matrix.colRowTotal')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => {
                    const rowSum = row.want.mc + row.want.tf + row.want.sa
                    return <tr key={row.key}>
                      <td class="mscope">
                        <b>{row.chapter || t('bank.uncategorized')}</b>
                        {row.lesson && <small>{row.lesson}</small>}
                      </td>
                      {(['mc', 'tf', 'sa'] as const).map(part => {
                        const avail = row.avail[part]
                        const val = row.want[part]
                        const over = val > avail
                        return <td key={part}>
                          <div class={`mcell${over ? ' over' : ''}${avail === 0 ? ' empty' : ''}`}>
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`${row.chapter || t('bank.uncategorized')} ${row.lesson} ${t(TYPE_LABEL[part])}`}
                              disabled={avail === 0 && val === 0}
                              value={val ? String(val) : ''}
                              placeholder="0"
                              onInput={e => setCell(row.key, part, e.currentTarget.value)}
                            />
                            <span class="mavail">/ {avail}</span>
                          </div>
                        </td>
                      })}
                      <td class="num mtotal"><b>{rowSum}</b></td>
                    </tr>
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td><b>{t('matrix.total')}</b></td>
                    <td><span class="msum"><b>{check.total.mc}</b><small>/ {sumAvail.mc}</small></span></td>
                    <td><span class="msum"><b>{check.total.tf}</b><small>/ {sumAvail.tf}</small></span></td>
                    <td><span class="msum"><b>{check.total.sa}</b><small>/ {sumAvail.sa}</small></span></td>
                    <td class="num mtotal"><b>{check.total.all}</b></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )
        ) : (
          filtered.length === 0 ? (
            <div class="blank"><p>{t('bank.emptyFilter')}</p></div>
          ) : (
            <div class="bank-list">
              {filtered.map(q => <ManualPickCard key={q.id} q={q} checked={livePicked.has(q.id)} onToggle={() => togglePick(q.id)} />)}
            </div>
          )
        )}
      </div>

      {mode === 'matrix' && rows.length > 0 && check.total.all === 0 && (
        <p class="stage-note">{t('matrix.enterHint')}</p>
      )}
    </main>
  </div>
}

function ManualPickCard({ q, checked, onToggle }: { q: BankQuestion; checked: boolean; onToggle: () => void }) {
  const html = useMemo(() => resolvePreviewHtml(q), [q])
  const path = [
    q.grade ? t('bank.gradeN', { n: q.grade }) : '',
    q.subject,
    q.chapter || t('bank.uncategorized'),
    q.lesson,
  ].filter(Boolean).join(' · ')
  return <article class={`bank-card${checked ? ' picked' : ''}`}>
    <header class="bank-card-head">
      <button type="button" class="bank-chk" role="checkbox" aria-checked={checked} aria-label={t('question')} onClick={onToggle}>
        {checked && <Check size={15} />}
      </button>
      <span class={`bank-badge ${q.type}`}>{t(TYPE_LABEL[q.type])}</span>
      <span class="bank-path" title={path}>{path}</span>
      {q.answer && <span class="bank-ans">{t('answer')}: <b>{q.answer}</b></span>}
    </header>
    <div class="paper bank-preview" dangerouslySetInnerHTML={{ __html: html }} />
  </article>
}
