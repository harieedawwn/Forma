import { useMemo, useState } from 'preact/hooks'
import { BookOpen, Check, FileUp, Folder, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-preact'
import type { BankGrade, BankQuestion, BankType } from '../core/types'
import {
  assembleDocxFromBank, BANK_GRADES, createManualBankQuestion, extractBankFromDocx, KHTN_SUBJECTS, resolvePreviewHtml,
} from '../core/bank'
import { cleanNum } from '../core/docx'
import { PRESETS } from '../core/presets'
import { rng, shuffled } from '../core/rng'
import { importDoc } from '../store/doc'
import { bank, go, removeBankItem, renameChapter, renameLesson, saveBankItems, saveExam, toast } from '../store/state'
import { t } from '../i18n'
import { Btn, Danger, Field, Modal, Num, pickFile, Seg, Stepper, Text, useDrop } from './kit'
import { docError } from './TabDe'

type Scope = { kind: 'all' } | { kind: 'chapter'; chapter: string } | { kind: 'lesson'; chapter: string; lesson: string }
type TypeFilter = 'all' | BankType
type GradeFilter = 'all' | '10' | '11' | '12'

const TYPE_LABEL = { mc: 'part1', tf: 'part2', sa: 'part3' } as const
const cmpVi = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true })

interface ChapterNode {
  chapter: string
  count: number
  lessons: { lesson: string; count: number }[]
}

function buildTree(items: BankQuestion[]): ChapterNode[] {
  const map = new Map<string, Map<string, number>>()
  for (const q of items) {
    let ls = map.get(q.chapter)
    if (!ls) { ls = new Map(); map.set(q.chapter, ls) }
    ls.set(q.lesson, (ls.get(q.lesson) ?? 0) + 1)
  }
  const chapters = [...map.keys()].sort((a, b) => {
    if (!a && b) return 1
    if (a && !b) return -1
    return cmpVi(a, b)
  })
  return chapters.map(chapter => {
    const ls = map.get(chapter)!
    const lessons = [...ls.entries()]
      .sort(([a], [b]) => {
        if (!a && b) return 1
        if (a && !b) return -1
        return cmpVi(a, b)
      })
      .map(([lesson, count]) => ({ lesson, count }))
    const count = lessons.reduce((s, x) => s + x.count, 0)
    return { chapter, count, lessons }
  })
}

const scopeMatches = (q: BankQuestion, s: Scope) =>
  s.kind === 'all' ? true : s.kind === 'chapter' ? q.chapter === s.chapter : q.chapter === s.chapter && q.lesson === s.lesson

const matchesGrade = (q: BankQuestion, g: GradeFilter) => g === 'all' || (q.grade ?? '') === g
const matchesSubject = (q: BankQuestion, s: string) => !s || q.subject === s

function collectSubjects(items: BankQuestion[]): string[] {
  const extras = [...new Set(items.map(q => q.subject.trim()).filter(s => s && !(KHTN_SUBJECTS as readonly string[]).includes(s)))]
    .sort(cmpVi)
  return [...KHTN_SUBJECTS, ...extras]
}

export function Bank() {
  const all = bank.value
  const [side, setSide] = useState<'set' | 'view'>('view')
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('all')
  const [subjectFilter, setSubjectFilter] = useState('')
  const [scope, setScope] = useState<Scope>({ kind: 'all' })
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const [importFile, setImportFile] = useState<File | null | 'open'>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [renaming, setRenaming] = useState<{ kind: 'chapter'; chapter: string } | { kind: 'lesson'; chapter: string; lesson: string } | null>(null)

  const subjects = useMemo(() => collectSubjects(all), [all])
  const byMeta = useMemo(
    () => all.filter(q => matchesGrade(q, gradeFilter) && matchesSubject(q, subjectFilter)),
    [all, gradeFilter, subjectFilter],
  )
  const tree = useMemo(() => buildTree(byMeta), [byMeta])
  const allTree = useMemo(() => buildTree(all), [all])

  const effectiveScope = useMemo<Scope>(() => {
    if (scope.kind === 'all') return scope
    const ch = tree.find(x => x.chapter === scope.chapter)
    if (!ch) return { kind: 'all' }
    if (scope.kind === 'lesson' && !ch.lessons.some(l => l.lesson === scope.lesson)) return { kind: 'chapter', chapter: ch.chapter }
    return scope
  }, [scope, tree])

  const inScope = useMemo(() => byMeta.filter(q => scopeMatches(q, effectiveScope)), [byMeta, effectiveScope])
  const counts = useMemo(() => {
    let mc = 0, tf = 0, sa = 0
    for (const q of inScope) {
      if (q.type === 'mc') mc++
      else if (q.type === 'tf') tf++
      else sa++
    }
    return { all: inScope.length, mc, tf, sa }
  }, [inScope])

  const visible = useMemo(() => {
    const kw = query.trim().toLowerCase()
    return inScope.filter(q => {
      if (typeFilter !== 'all' && q.type !== typeFilter) return false
      if (!kw) return true
      return q.searchText.toLowerCase().includes(kw)
        || q.chapter.toLowerCase().includes(kw)
        || q.lesson.toLowerCase().includes(kw)
        || q.subject.toLowerCase().includes(kw)
        || (q.grade ?? '').includes(kw)
    })
  }, [inScope, typeFilter, query])

  const livePicked = useMemo(() => {
    const valid = new Set(all.map(q => q.id))
    const next = new Set<string>()
    for (const id of picked) if (valid.has(id)) next.add(id)
    return next
  }, [all, picked])

  const togglePick = (id: string) => {
    setPicked(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const allVisiblePicked = visible.length > 0 && visible.every(q => livePicked.has(q.id))
  const toggleAllVisible = () => {
    setPicked(prev => {
      const next = new Set(prev)
      if (allVisiblePicked) visible.forEach(q => next.delete(q.id))
      else visible.forEach(q => next.add(q.id))
      return next
    })
  }

  const drop = useDrop(fs => {
    const f = fs.find(x => /\.docx?$/i.test(x.name))
    if (f) setImportFile(f)
  })

  const defaultGrade: BankGrade = gradeFilter === 'all' ? '10' : gradeFilter
  const defaultSubject = subjectFilter || inScope[0]?.subject || all[0]?.subject || KHTN_SUBJECTS[1]
  const defaultChapter = effectiveScope.kind === 'all' ? '' : effectiveScope.chapter
  const defaultLesson = effectiveScope.kind === 'lesson' ? effectiveScope.lesson : ''

  return <div class="work bank-work" data-side={side} {...drop.props}>
    <div class="side-pick"><Seg value={side} onChange={setSide} options={[['set', t('bank.tree')], ['view', t('bank.list')]]} /></div>
    <aside class="pane">
      <div class="pane-body">
        <div class="bank-filters">
          <div class="field">
            <span>{t('bank.grade')}</span>
            <Seg
              label={t('bank.grade')}
              value={gradeFilter}
              onChange={g => { setGradeFilter(g); setScope({ kind: 'all' }) }}
              options={[['all', t('bank.allGrades')], ['10', '10'], ['11', '11'], ['12', '12']]}
            />
          </div>
          <Field label={t('bank.subject')}>
            <select aria-label={t('bank.subject')} value={subjectFilter} onChange={e => { setSubjectFilter(e.currentTarget.value); setScope({ kind: 'all' }) }}>
              <option value="">{t('bank.allSubjects')}</option>
              {subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>

        <div class="bank-types" role="tablist" aria-label={t('bank.qType')}>
          <button type="button" role="tab" aria-selected={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>
            <span>{t('bank.allTypes')}</span><b>{counts.all}</b>
          </button>
          <button type="button" role="tab" aria-selected={typeFilter === 'mc'} onClick={() => setTypeFilter('mc')}>
            <span>{t('bank.typeMc')}</span><b>{counts.mc}</b>
          </button>
          <button type="button" role="tab" aria-selected={typeFilter === 'tf'} onClick={() => setTypeFilter('tf')}>
            <span>{t('bank.typeTf')}</span><b>{counts.tf}</b>
          </button>
          <button type="button" role="tab" aria-selected={typeFilter === 'sa'} onClick={() => setTypeFilter('sa')}>
            <span>{t('bank.typeSa')}</span><b>{counts.sa}</b>
          </button>
        </div>

        <nav class="bank-tree" aria-label={t('bank.tree')}>
          <button type="button" class="pick" aria-current={effectiveScope.kind === 'all' ? 'page' : undefined} onClick={() => { setScope({ kind: 'all' }); setSide('view') }}>
            <BookOpen size={17} />
            <span class="grow"><b>{t('bank.all')}</b></span>
            <small>{byMeta.length}</small>
          </button>
          {tree.map(ch => {
            const chLabel = ch.chapter || t('bank.uncategorized')
            const chActive = effectiveScope.kind === 'chapter' && effectiveScope.chapter === ch.chapter
            return <div class="bank-ch" key={ch.chapter || '__none__'}>
              <div class="bank-node">
                <button type="button" class="pick" aria-current={chActive ? 'page' : undefined} onClick={() => { setScope({ kind: 'chapter', chapter: ch.chapter }); setSide('view') }}>
                  <Folder size={17} />
                  <span class="grow"><b>{chLabel}</b></span>
                  <small>{ch.count}</small>
                </button>
                <Btn kind="quiet" icon={<Pencil size={15} />} aria-label={t('bank.renameChapter')} title={t('bank.renameChapter')} onClick={() => setRenaming({ kind: 'chapter', chapter: ch.chapter })} />
              </div>
              {ch.lessons.map(ls => {
                const lsLabel = ls.lesson || t('bank.noLesson')
                const lsActive = effectiveScope.kind === 'lesson' && effectiveScope.chapter === ch.chapter && effectiveScope.lesson === ls.lesson
                return <div class="bank-node bank-lesson" key={ls.lesson || '__none__'}>
                  <button type="button" class="pick" aria-current={lsActive ? 'page' : undefined} onClick={() => { setScope({ kind: 'lesson', chapter: ch.chapter, lesson: ls.lesson }); setSide('view') }}>
                    <span class="grow"><b>{lsLabel}</b></span>
                    <small>{ls.count}</small>
                  </button>
                  <Btn kind="quiet" icon={<Pencil size={14} />} aria-label={t('bank.renameLesson')} title={t('bank.renameLesson')} onClick={() => setRenaming({ kind: 'lesson', chapter: ch.chapter, lesson: ls.lesson })} />
                </div>
              })}
            </div>
          })}
        </nav>
      </div>
      <footer class="pane-foot">
        <Btn kind="main" icon={<Sparkles size={18} />} disabled={!all.length} onClick={() => setCreateOpen(true)}>
          {livePicked.size ? t('bank.createExamN', { n: livePicked.size }) : t('bank.createExam')}
        </Btn>
      </footer>
    </aside>

    <main class={`stage${drop.over ? ' over' : ''}`}>
      <header class="bar bank-bar">
        <div class="bank-search">
          <Search size={17} />
          <input type="text" value={query} placeholder={t('bank.searchPh')} aria-label={t('bank.searchPh')} onInput={e => setQuery(e.currentTarget.value)} />
        </div>
        <Btn icon={<FileUp size={18} />} onClick={() => setImportFile('open')}>{t('bank.importWord')}</Btn>
        <Btn icon={<Plus size={18} />} onClick={() => setAddOpen(true)}>{t('bank.addManual')}</Btn>
      </header>

      {visible.length > 0 && <div class="bank-selbar">
        <Btn kind="quiet" onClick={toggleAllVisible}>{allVisiblePicked ? t('bank.clearSel') : t('bank.selectAll')}</Btn>
        {livePicked.size > 0 && <>
          <span class="small">{t('bank.selected', { n: livePicked.size })}</span>
          <Btn kind="quiet" onClick={() => setPicked(new Set())}>{t('bank.clearSel')}</Btn>
        </>}
      </div>}

      <div class="desk">
        {all.length === 0 ? <div class="blank">
          <p>{t('bank.empty')}</p>
          <div class="drop-more">
            <Btn kind="main" icon={<FileUp size={18} />} onClick={() => setImportFile('open')}>{t('bank.importWord')}</Btn>
            <Btn icon={<Plus size={18} />} onClick={() => setAddOpen(true)}>{t('bank.addManual')}</Btn>
          </div>
        </div> : visible.length === 0 ? <div class="blank"><p>{t('bank.emptyFilter')}</p></div> : <div class="bank-list">
          {visible.map(q => <BankCard key={q.id} q={q} checked={livePicked.has(q.id)} onToggle={() => togglePick(q.id)} onDelete={() => removeBankItem(q.id)} />)}
        </div>}
      </div>
    </main>

    {importFile !== null && <ImportModal
      initialFile={importFile === 'open' ? null : importFile}
      defaultGrade={defaultGrade}
      defaultSubject={defaultSubject}
      defaultChapter={defaultChapter}
      defaultLesson={defaultLesson}
      tree={allTree}
      onClose={() => setImportFile(null)}
    />}

    {addOpen && <AddModal
      defaultType={typeFilter === 'all' ? 'mc' : typeFilter}
      defaultGrade={defaultGrade}
      defaultSubject={defaultSubject}
      defaultChapter={defaultChapter}
      defaultLesson={defaultLesson}
      tree={allTree}
      onClose={() => setAddOpen(false)}
    />}

    {createOpen && <CreateExamModal
      all={all}
      subjects={subjects}
      initialGrade={gradeFilter}
      initialSubject={subjectFilter}
      activeScope={effectiveScope}
      pickedIds={livePicked}
      onClose={() => setCreateOpen(false)}
    />}

    {renaming && <RenameModal
      target={renaming}
      onClose={() => setRenaming(null)}
      onDone={next => {
        if (renaming.kind === 'chapter') {
          renameChapter(renaming.chapter, next)
          if (scope.kind !== 'all' && scope.chapter === renaming.chapter) setScope({ ...scope, chapter: next })
        } else {
          renameLesson(renaming.chapter, renaming.lesson, next)
          if (scope.kind === 'lesson' && scope.chapter === renaming.chapter && scope.lesson === renaming.lesson) setScope({ ...scope, lesson: next })
        }
        setRenaming(null)
      }}
    />}
  </div>
}

function SubjectPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <div class="field">
    <span>{t('bank.subject')}</span>
    <div class="chips bank-subj-chips">
      {KHTN_SUBJECTS.map(s => <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)}>{s}</button>)}
    </div>
    <input type="text" value={value} aria-label={t('bank.subject')} placeholder={t('bank.subjectCustomPh')} onInput={e => onChange(e.currentTarget.value)} />
  </div>
}

function BankCard({ q, checked, onToggle, onDelete }: { q: BankQuestion; checked: boolean; onToggle: () => void; onDelete: () => void }) {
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
      <Danger icon={<Trash2 size={16} />} ask={t('sure')} onDo={onDelete} />
    </header>
    <div class="paper bank-preview" dangerouslySetInnerHTML={{ __html: html }} />
  </article>
}

function RenameModal({ target, onClose, onDone }: {
  target: { kind: 'chapter'; chapter: string } | { kind: 'lesson'; chapter: string; lesson: string }
  onClose: () => void
  onDone: (next: string) => void
}) {
  const init = target.kind === 'chapter' ? target.chapter : target.lesson
  const [val, setVal] = useState(init)
  const submit = () => {
    const clean = val.trim()
    if (clean) onDone(clean)
  }
  return <Modal
    title={target.kind === 'chapter' ? t('bank.renameChapter') : t('bank.renameLesson')}
    onClose={onClose}
    foot={<><Btn onClick={onClose}>{t('cancel')}</Btn><Btn kind="main" disabled={!val.trim()} onClick={submit}>{t('save')}</Btn></>}
  >
    <Field label={target.kind === 'chapter' ? t('bank.chapter') : t('bank.lesson')}>
      <input type="text" value={val} autoFocus onInput={e => setVal(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') submit() }} />
    </Field>
  </Modal>
}

function ImportModal({ initialFile, defaultGrade, defaultSubject, defaultChapter, defaultLesson, tree, onClose }: {
  initialFile: File | null
  defaultGrade: BankGrade
  defaultSubject: string
  defaultChapter: string
  defaultLesson: string
  tree: ChapterNode[]
  onClose: () => void
}) {
  const [grade, setGrade] = useState<BankGrade>(defaultGrade || '10')
  const [subject, setSubject] = useState(defaultSubject)
  const [chapter, setChapter] = useState(defaultChapter)
  const [lesson, setLesson] = useState(defaultLesson)
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<BankQuestion[]>([])
  const [busy, setBusy] = useState(false)

  const readFile = async (f: File) => {
    setBusy(true)
    try {
      const items = await extractBankFromDocx(f, { grade, subject, chapter, lesson })
      if (!items.length) { docError(new Error('noQuestions')); setParsed([]); setFileName(''); return }
      setParsed(items)
      setFileName(f.name)
    } catch (e) {
      docError(e)
      setParsed([])
      setFileName('')
    } finally {
      setBusy(false)
    }
  }

  useState(() => { if (initialFile) void readFile(initialFile) })

  const counts = useMemo(() => {
    let a = 0, b = 0, c = 0
    for (const q of parsed) { if (q.type === 'mc') a++; else if (q.type === 'tf') b++; else c++ }
    return { a, b, c }
  }, [parsed])

  const chapters = useMemo(() => tree.map(x => x.chapter).filter(Boolean), [tree])
  const lessons = useMemo(() => (tree.find(x => x.chapter === chapter)?.lessons ?? []).map(x => x.lesson).filter(Boolean), [tree, chapter])

  const save = () => {
    if (!parsed.length) return
    const s = subject.trim(), ch = chapter.trim(), ls = lesson.trim()
    saveBankItems(parsed.map(q => ({ ...q, grade, subject: s, chapter: ch, lesson: ls })))
    toast(t('bank.importDone', { n: parsed.length }), 'ok')
    onClose()
  }

  return <Modal
    title={t('bank.importTitle')}
    onClose={onClose}
    foot={<><Btn onClick={onClose}>{t('cancel')}</Btn><Btn kind="main" disabled={!parsed.length || busy} onClick={save}>{t('bank.importSave')}</Btn></>}
  >
    <Btn icon={<FileUp size={18} />} busy={busy} onClick={() => pickFile('.docx', false, fs => { if (fs[0]) void readFile(fs[0]) })}>
      {fileName || t('bank.importPick')}
    </Btn>
    {parsed.length > 0 && <div class="note"><span>{t('bank.importParsed', { total: parsed.length, ...counts })}</span></div>}
    <div class="field">
      <span>{t('bank.grade')}</span>
      <Seg label={t('bank.grade')} value={grade || '10'} onChange={g => setGrade(g)} options={BANK_GRADES.map(g => [g, t('bank.gradeN', { n: g })] as [BankGrade, string])} />
    </div>
    <SubjectPicker value={subject} onChange={setSubject} />
    <div class="pair">
      <Field label={t('bank.chapter')}>
        <input type="text" list="bank-ch-list" value={chapter} placeholder={t('bank.chapterPh')} onInput={e => setChapter(e.currentTarget.value)} />
      </Field>
      <Field label={t('bank.lesson')}>
        <input type="text" list="bank-ls-list" value={lesson} placeholder={t('bank.lessonPh')} onInput={e => setLesson(e.currentTarget.value)} />
      </Field>
    </div>
    <datalist id="bank-ch-list">{chapters.map(c => <option key={c} value={c} />)}</datalist>
    <datalist id="bank-ls-list">{lessons.map(l => <option key={l} value={l} />)}</datalist>
  </Modal>
}

function AddModal({ defaultType, defaultGrade, defaultSubject, defaultChapter, defaultLesson, tree, onClose }: {
  defaultType: BankType
  defaultGrade: BankGrade
  defaultSubject: string
  defaultChapter: string
  defaultLesson: string
  tree: ChapterNode[]
  onClose: () => void
}) {
  const [type, setType] = useState<BankType>(defaultType)
  const [grade, setGrade] = useState<BankGrade>(defaultGrade || '10')
  const [subject, setSubject] = useState(defaultSubject)
  const [chapter, setChapter] = useState(defaultChapter)
  const [lesson, setLesson] = useState(defaultLesson)
  const [stem, setStem] = useState('')
  const [opts, setOpts] = useState<[string, string, string, string]>(['', '', '', ''])
  const [ansMc, setAnsMc] = useState('A')
  const [ansTf, setAnsTf] = useState('ĐSĐS')
  const [ansSa, setAnsSa] = useState('')

  const chapters = useMemo(() => tree.map(x => x.chapter).filter(Boolean), [tree])
  const lessons = useMemo(() => (tree.find(x => x.chapter === chapter)?.lessons ?? []).map(x => x.lesson).filter(Boolean), [tree, chapter])

  const setOpt = (i: number, v: string) => setOpts(prev => prev.map((x, j) => j === i ? v : x) as [string, string, string, string])
  const answer = type === 'mc' ? ansMc : type === 'tf' ? ansTf : ansSa

  const previewHtml = useMemo(() => {
    if (!stem.trim()) return ''
    try {
      return createManualBankQuestion({ type, grade, subject, chapter, lesson, stem, options: opts, answer }).previewHtml
    } catch {
      return ''
    }
  }, [type, grade, subject, chapter, lesson, stem, opts, answer])

  const save = () => {
    if (!stem.trim()) return toast(t('bank.errStem'), 'bad')
    if (type !== 'sa' && opts.some(o => !o.trim())) return toast(t('bank.errOptions'), 'bad')
    if (type === 'sa' && !cleanNum(ansSa)) return toast(t('bank.errAnswer'), 'bad')
    const q = createManualBankQuestion({ type, grade, subject, chapter, lesson, stem, options: opts, answer })
    saveBankItems([q])
    toast(t('bank.added'), 'ok')
    onClose()
  }

  return <Modal
    title={t('bank.addTitle')}
    wide
    onClose={onClose}
    foot={<><Btn onClick={onClose}>{t('cancel')}</Btn><Btn kind="main" onClick={save}>{t('save')}</Btn></>}
  >
    <div class="field">
      <span>{t('bank.qType')}</span>
      <Seg label={t('bank.qType')} value={type} onChange={setType} options={[['mc', t('bank.typeMc')], ['tf', t('bank.typeTf')], ['sa', t('bank.typeSa')]]} />
    </div>
    <div class="field">
      <span>{t('bank.grade')}</span>
      <Seg label={t('bank.grade')} value={grade || '10'} onChange={g => setGrade(g)} options={BANK_GRADES.map(g => [g, t('bank.gradeN', { n: g })] as [BankGrade, string])} />
    </div>
    <SubjectPicker value={subject} onChange={setSubject} />
    <div class="pair">
      <Field label={t('bank.chapter')}><input type="text" list="bank-add-ch" value={chapter} placeholder={t('bank.chapterPh')} onInput={e => setChapter(e.currentTarget.value)} /></Field>
      <Field label={t('bank.lesson')}><input type="text" list="bank-add-ls" value={lesson} placeholder={t('bank.lessonPh')} onInput={e => setLesson(e.currentTarget.value)} /></Field>
    </div>
    <Field label={t('bank.stem')}>
      <textarea rows={3} value={stem} placeholder={t('bank.stemPh')} onInput={e => setStem(e.currentTarget.value)} />
    </Field>

    {type === 'mc' && <>
      <div class="pair">
        {['A', 'B', 'C', 'D'].map((k, i) => <Field key={k} label={t('bank.option', { k })}>
          <input type="text" value={opts[i]} onInput={e => setOpt(i, e.currentTarget.value)} />
        </Field>)}
      </div>
      <div class="field">
        <span>{t('answer')}</span>
        <div class="abcd" role="radiogroup" aria-label={t('answer')}>
          {'ABCD'.split('').map(l => <button key={l} type="button" role="radio" aria-checked={ansMc === l} onClick={() => setAnsMc(l)}>{l}</button>)}
        </div>
      </div>
    </>}

    {type === 'tf' && <>
      <div class="pair">
        {['a', 'b', 'c', 'd'].map((k, i) => <Field key={k} label={t('bank.statement', { k })}>
          <input type="text" value={opts[i]} onInput={e => setOpt(i, e.currentTarget.value)} />
        </Field>)}
      </div>
      <div class="field">
        <span>{t('answer')}</span>
        <div class="abcd">
          {[0, 1, 2, 3].map(i => <button key={i} type="button" aria-pressed={ansTf[i] === 'Đ'} onClick={() => setAnsTf([...ansTf].map((c, j) => j === i ? (c === 'Đ' ? 'S' : 'Đ') : c).join(''))}>
            <small>{'abcd'[i]}</small>{ansTf[i] === 'Đ' ? 'Đ' : 'S'}
          </button>)}
        </div>
      </div>
    </>}

    {type === 'sa' && <Field label={t('answer')}>
      <input type="text" inputMode="decimal" value={ansSa} placeholder="4,9" onInput={e => setAnsSa(e.currentTarget.value)} />
    </Field>}

    {previewHtml && <div class="field">
      <span>{t('bank.preview')}</span>
      <div class="paper bank-preview bank-live" dangerouslySetInnerHTML={{ __html: previewHtml }} />
    </div>}

    <datalist id="bank-add-ch">{chapters.map(c => <option key={c} value={c} />)}</datalist>
    <datalist id="bank-add-ls">{lessons.map(l => <option key={l} value={l} />)}</datalist>
  </Modal>
}

const scopeKey = (ch: string, ls: string) => `${ch}\u0000${ls}`

function CreateExamModal({ all, subjects, initialGrade, initialSubject, activeScope, pickedIds, onClose }: {
  all: BankQuestion[]
  subjects: string[]
  initialGrade: GradeFilter
  initialSubject: string
  activeScope: Scope
  pickedIds: Set<string>
  onClose: () => void
}) {
  const [mode, setMode] = useState<'random' | 'picked'>(pickedIds.size > 0 ? 'picked' : 'random')
  const [grade, setGrade] = useState<GradeFilter>(initialGrade)
  const [subjectPick, setSubjectPick] = useState(initialSubject)
  const [name, setName] = useState(t('bank.defaultExamName'))
  const [subject, setSubject] = useState(() => {
    const s = initialSubject || all[0]?.subject || ''
    return initialGrade !== 'all' && s && !s.includes(initialGrade) ? `${s} ${initialGrade}` : s
  })
  const [minutes, setMinutes] = useState(50)
  const [presetId, setPresetId] = useState('')
  const [busy, setBusy] = useState(false)

  const filteredAll = useMemo(
    () => all.filter(q => matchesGrade(q, grade) && matchesSubject(q, subjectPick)),
    [all, grade, subjectPick],
  )
  const tree = useMemo(() => buildTree(filteredAll), [filteredAll])

  const allKeysFor = (nodes: ChapterNode[]) => {
    const ks = new Set<string>()
    for (const ch of nodes) for (const ls of ch.lessons) ks.add(scopeKey(ch.chapter, ls.lesson))
    return ks
  }

  const [checkedScopes, setCheckedScopes] = useState<Set<string>>(() => {
    const initial = new Set<string>()
    for (const ch of tree) {
      for (const ls of ch.lessons) {
        const match = activeScope.kind === 'all'
          || (activeScope.kind === 'chapter' && activeScope.chapter === ch.chapter)
          || (activeScope.kind === 'lesson' && activeScope.chapter === ch.chapter && activeScope.lesson === ls.lesson)
        if (match) initial.add(scopeKey(ch.chapter, ls.lesson))
      }
    }
    return initial.size ? initial : allKeysFor(tree)
  })

  const updateMetaFilter = (nextGrade: GradeFilter, nextSubj: string) => {
    setGrade(nextGrade)
    setSubjectPick(nextSubj)
    const nextItems = all.filter(q => matchesGrade(q, nextGrade) && matchesSubject(q, nextSubj))
    const nextTree = buildTree(nextItems)
    setCheckedScopes(allKeysFor(nextTree))
    const mcLen = nextItems.filter(q => q.type === 'mc').length
    const tfLen = nextItems.filter(q => q.type === 'tf').length
    const saLen = nextItems.filter(q => q.type === 'sa').length
    const p = PRESETS.find(x => x.id === presetId)
    if (p) {
      setN1(Math.min(p.struct.n1, mcLen))
      setN2(Math.min(p.struct.n2, tfLen))
      setN3(Math.min(p.struct.n3, saLen))
    } else {
      setN1(v => Math.min(v, mcLen))
      setN2(v => Math.min(v, tfLen))
      setN3(v => Math.min(v, saLen))
    }
    if (nextSubj) setSubject(nextGrade !== 'all' && !nextSubj.includes(nextGrade) ? `${nextSubj} ${nextGrade}` : nextSubj)
  }

  const pool = useMemo(() => {
    const items = filteredAll.filter(q => checkedScopes.has(scopeKey(q.chapter, q.lesson)))
    return {
      mc: items.filter(q => q.type === 'mc'),
      tf: items.filter(q => q.type === 'tf'),
      sa: items.filter(q => q.type === 'sa'),
    }
  }, [filteredAll, checkedScopes])

  const [n1, setN1] = useState(() => Math.min(12, pool.mc.length))
  const [n2, setN2] = useState(() => Math.min(4, pool.tf.length))
  const [n3, setN3] = useState(() => Math.min(6, pool.sa.length))

  const pickedList = useMemo(() => all.filter(q => pickedIds.has(q.id)), [all, pickedIds])
  const pickedCounts = useMemo(() => {
    let a = 0, b = 0, c = 0
    for (const q of pickedList) { if (q.type === 'mc') a++; else if (q.type === 'tf') b++; else c++ }
    return { a, b, c }
  }, [pickedList])

  const applyPresetChoice = (id: string) => {
    setPresetId(id)
    const p = PRESETS.find(x => x.id === id)
    if (!p) return
    setMinutes(p.minutes)
    setN1(Math.min(p.struct.n1, pool.mc.length))
    setN2(Math.min(p.struct.n2, pool.tf.length))
    setN3(Math.min(p.struct.n3, pool.sa.length))
  }

  const toggleScope = (k: string) => {
    setCheckedScopes(prev => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }

  const create = async () => {
    let chosen: BankQuestion[]
    if (mode === 'picked') {
      chosen = pickedList
    } else {
      if (n1 > pool.mc.length || n2 > pool.tf.length || n3 > pool.sa.length) {
        return toast(t('bank.errNotEnough'), 'bad')
      }
      const r = rng(Date.now())
      chosen = [
        ...shuffled(pool.mc, r).slice(0, n1),
        ...shuffled(pool.tf, r).slice(0, n2),
        ...shuffled(pool.sa, r).slice(0, n3),
      ]
    }
    if (!chosen.length) return toast(t('bank.errEmptyExam'), 'bad')

    setBusy(true)
    try {
      const examName = name.trim() || t('bank.defaultExamName')
      const bytes = await assembleDocxFromBank(chosen, { name: examName, subject: subject.trim(), minutes })
      const file = new File([bytes as BlobPart], `${examName}.docx`, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      const created = await importDoc(file)
      saveExam({ ...created, name: examName, subject: subject.trim(), minutes })
      toast(t('bank.created', { n: chosen.length }), 'ok')
      onClose()
      go(`/e/${created.id}/de`)
    } catch (e) {
      docError(e)
    } finally {
      setBusy(false)
    }
  }

  return <Modal
    title={t('bank.createTitle')}
    wide
    onClose={onClose}
    foot={<><Btn onClick={onClose}>{t('cancel')}</Btn><Btn kind="main" busy={busy} onClick={create}>{t('bank.createGo')}</Btn></>}
  >
    <div class="group">
      <Field label={t('exam.name')}><Text value={name} onSave={v => setName(v.trim() || t('bank.defaultExamName'))} /></Field>
      <div class="pair">
        <Field label={t('exam.subject')}><Text value={subject} placeholder={t('exam.subjectPh')} onSave={setSubject} /></Field>
        <Field label={t('exam.minutes')}><Num value={minutes} min={1} max={300} onSave={v => setMinutes(Math.round(v))} /></Field>
      </div>
    </div>

    <Seg value={mode} onChange={setMode} options={[['random', t('bank.modeRandom')], ['picked', `${t('bank.modePicked')} (${pickedList.length})`]]} />

    {mode === 'random' ? <>
      <div class="pair">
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

      <div class="group three">
        <Field label={`${t('part1')} (${t('bank.avail', { n: pool.mc.length })})`}>
          <Stepper label={t('part1')} value={n1} min={0} max={Math.max(pool.mc.length, n1)} onChange={v => { setPresetId(''); setN1(v) }} />
        </Field>
        <Field label={`${t('part2')} (${t('bank.avail', { n: pool.tf.length })})`}>
          <Stepper label={t('part2')} value={n2} min={0} max={Math.max(pool.tf.length, n2)} onChange={v => { setPresetId(''); setN2(v) }} />
        </Field>
        <Field label={`${t('part3')} (${t('bank.avail', { n: pool.sa.length })})`}>
          <Stepper label={t('part3')} value={n3} min={0} max={Math.max(pool.sa.length, n3)} onChange={v => { setPresetId(''); setN3(v) }} />
        </Field>
      </div>

      <div class="field">
        <span>{t('bank.scope')}</span>
        <div class="bank-scopes">
          {tree.length === 0 ? <small>{t('bank.emptyFilter')}</small> : tree.map(ch => <div class="bank-scope-ch" key={ch.chapter || '__none__'}>
            <b>{ch.chapter || t('bank.uncategorized')}</b>
            {ch.lessons.map(ls => {
              const k = scopeKey(ch.chapter, ls.lesson)
              const on = checkedScopes.has(k)
              return <label class="bank-scope-item" key={k}>
                <input type="checkbox" checked={on} onChange={() => toggleScope(k)} />
                <span>{ls.lesson || t('bank.noLesson')}</span>
                <small>{ls.count}</small>
              </label>
            })}
          </div>)}
        </div>
      </div>
    </> : <div class="note">
      <span>{pickedList.length ? t('bank.pickedSummary', { total: pickedList.length, ...pickedCounts }) : t('bank.errEmptyExam')}</span>
    </div>}
  </Modal>
}
