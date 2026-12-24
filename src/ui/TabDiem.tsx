import { useMemo, useState } from 'preact/hooks'
import { FileSpreadsheet, SlidersHorizontal } from 'lucide-preact'
import type { Exam } from '../core/types'
import { autoScore, findStudent, grade, itemStats, maxScore, r2 } from '../core/score'
import { writeXlsx, type Cell, type Sheet } from '../core/xlsx'
import { classes, cls, go, papers, patchExam } from '../store/state'
import { saveFile } from '../core/platform'
import { t } from '../i18n'
import { Btn, Field, fmt, Modal, Num, Seg } from './kit'
import { bad, issues, review } from './TabCham'
import { saveError } from './Qr'

export function TabDiem({ e }: { e: Exam }) {
  const [tab, setTab] = useState<'list' | 'items'>('list'), [rule, setRule] = useState(false), c = cls.value, ps = papers.value
  const rows = useMemo(() => ps.map(p => ({ p, g: grade(p, e.codes, e.struct, e.score), st: findStudent(c, p.sbd) })).sort((a, b) => c ? (c.students.indexOf(a.st!) >>> 0) - (c.students.indexOf(b.st!) >>> 0) : a.p.sbd.localeCompare(b.p.sbd, 'vi', { numeric: true })), [ps, e, c])
  const ok = rows.filter(r => r.g.ok), max = maxScore(e.struct, e.score), avg = ok.length ? ok.reduce((a, r) => a + r.g.total, 0) / ok.length : 0, miss = c ? c.students.filter(s => !rows.some(r => r.st === s)) : []
  const bins = Array.from({ length: 10 }, (_, i) => ok.filter(r => Math.min(9, Math.floor(r.g.total / (max || 10) * 10 + 1e-9)) === i).length), top = Math.max(1, ...bins)
  const items = useMemo(() => tab === 'items' ? itemStats(e, ps) : [], [tab, e, ps]), mixed = !e.maps && Object.keys(e.codes).length > 1
  const xls = async () => {
    const h: Cell[] = [t('sbd'), t('student'), t('code'), t('part1'), t('part2'), t('part3'), t('total'), t('note')]
    const line = (r: (typeof rows)[0]): Cell[] => [r.p.sbd, r.st?.name ?? '', r.p.code, r.g.s1, r.g.s2, r.g.s3, r.g.ok ? r.g.total : '', bad(r.p, e) ? issues(r.p, e).join(', ') : '']
    const sh: Sheet[] = [{ name: t('step.diem'), rows: [h, ...rows.map(line), ...miss.map(s => [s.sbd, s.name, '', '', '', '', '', t('absent')])], widths: [12, 28, 9, 9, 9, 9, 9, 30] }]
    const n = e.struct, q = [...Array.from({ length: n.n1 }, (_, i) => `I.${i + 1}`), ...Array.from({ length: n.n2 }, (_, i) => `II.${i + 1}`), ...Array.from({ length: n.n3 }, (_, i) => `III.${i + 1}`)]
    sh.push({ name: t('xls.answers'), rows: [[t('sbd'), t('student'), t('code'), ...q], ...rows.map(r => [r.p.sbd, r.st?.name ?? '', r.p.code, ...r.p.p1, ...r.p.p2, ...r.p.p3] as Cell[])], widths: [12, 28, 9] })
    if (!mixed) sh.push({ name: t('xls.items'), rows: [[t('part'), t('question'), t('items.sub'), t('answer'), t('items.right'), t('items.d')], ...itemStats(e, ps).map(i => ['I'.repeat(i.part), i.q + 1, i.sub === undefined ? '' : 'abcd'[i.sub], i.answer, r2(i.p * 100), r2(i.d)] as Cell[])], widths: [8, 8, 8, 10, 12, 14] })
    try { await saveFile(`${t('step.diem')} ${e.name}.xlsx`, await writeXlsx(sh), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') } catch (x) { saveError(x) }
  }
  return <div class="marks">
    <header class="bar"><select aria-label={t('nav.classes')} value={e.classId ?? ''} onChange={x => x.currentTarget.value === '+' ? go('/lop') : patchExam({ classId: x.currentTarget.value || undefined })}><option value="">{t('marks.noClass')}</option>{classes.value.map(k => <option value={k.id}>{k.name}</option>)}<option value="+">{t('marks.addClass')}</option></select>
      <Seg value={tab} onChange={setTab} options={[['list', t('marks.list')], ['items', t('marks.items')]]} /><span class="sp" />
      <Btn icon={<SlidersHorizontal size={18} />} onClick={() => setRule(true)}>{t('marks.rule')}</Btn><Btn kind="main" icon={<FileSpreadsheet size={18} />} disabled={!rows.length} onClick={xls}>{t('marks.excel')}</Btn></header>
    {!rows.length ? <div class="blank"><p>{t('marks.empty')}</p><Btn kind="main" onClick={() => go(`/e/${e.id}/cham`)}>{t('marks.go')}</Btn></div> : tab === 'list' ? <div class="marks-in">
      <section class="stats"><dl><div><dt>{t('marks.count')}</dt><dd>{rows.length}{c && <small>/{c.students.length}</small>}</dd></div><div><dt>{t('marks.avg')}</dt><dd>{fmt(avg)}</dd></div><div><dt>{t('marks.top')}</dt><dd>{ok.length ? fmt(Math.max(...ok.map(r => r.g.total))) : '–'}</dd></div><div><dt>{t('marks.pass')}</dt><dd>{ok.length ? Math.round(ok.filter(r => r.g.total >= max / 2).length / ok.length * 100) : 0}%</dd></div></dl>
        <figure class="hist" aria-label={t('marks.hist')}>{bins.map((n, i) => <div key={i}><b>{n || ''}</b><i style={{ height: `${n / top * 100}%` }} /><span>{fmt(max / 10 * i, 1)}</span></div>)}</figure></section>
      <div class="tbl"><table><thead><tr><th>{t('sbd')}</th><th>{t('student')}</th><th class="n opt">{t('code')}</th>{e.struct.n1 > 0 && <th class="n opt">I</th>}{e.struct.n2 > 0 && <th class="n opt">II</th>}{e.struct.n3 > 0 && <th class="n opt">III</th>}<th class="n">{t('total')}</th></tr></thead>
        <tbody>{rows.map(({ p, g, st }) => <tr key={p.id} tabIndex={0} class={bad(p, e) ? 'bad' : ''} onClick={() => { review.value = p.id }} onKeyDown={x => { if (x.key === 'Enter') review.value = p.id }}><td>{p.sbd || '–'}</td><td>{st?.name ?? ''}{bad(p, e) && <small>{issues(p, e)[0]}</small>}</td><td class="n opt">{p.code}</td>{e.struct.n1 > 0 && <td class="n opt">{fmt(g.s1)}</td>}{e.struct.n2 > 0 && <td class="n opt">{fmt(g.s2)}</td>}{e.struct.n3 > 0 && <td class="n opt">{fmt(g.s3)}</td>}<td class="n"><b>{g.ok ? fmt(g.total) : '–'}</b></td></tr>)}
          {miss.map(s => <tr key={s.sbd} class="none"><td>{s.sbd}</td><td>{s.name}</td><td colSpan={5} class="n">{t('absent')}</td></tr>)}</tbody></table></div></div>
      : mixed ? <div class="blank"><p>{t('items.needMap')}</p></div> : <div class="tbl items"><table><thead><tr><th>{t('question')}</th><th>{t('answer')}</th><th>{t('items.right')}</th><th class="opt">{t('items.picks')}</th><th class="n">{t('items.d')}</th></tr></thead><tbody>{items.map(i => <tr key={`${i.part}${i.q}${i.sub}`}><td>{'I'.repeat(i.part)}.{i.q + 1}{i.sub === undefined ? '' : 'abcd'[i.sub]}</td><td>{i.answer}</td><td><span class={`meter ${i.p < 0.3 ? 'hard' : i.p < 0.6 ? 'mid' : ''}`}><i style={{ transform: `scaleX(${i.p})` }} /></span>{Math.round(i.p * 100)}%</td><td class="opt small">{Object.entries(i.picks).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}: ${v}`).join('   ')}</td><td class={`n${i.d < 0.2 ? ' low' : ''}`}>{fmt(i.d)}</td></tr>)}</tbody></table></div>}
    {rule && <Rule e={e} onClose={() => setRule(false)} />}
  </div>
}
function Rule({ e, onClose }: { e: Exam; onClose: () => void }) {
  const s = e.score, set = (o: Partial<typeof s>) => patchExam({ score: { ...s, ...o } })
  return <Modal title={t('marks.rule')} onClose={onClose} foot={<><Btn onClick={() => patchExam({ score: autoScore(e.struct) })}>{t('rule.reset')}</Btn><b class="sum">{t('rule.sum', { n: fmt(maxScore(e.struct, s)) })}</b></>}>
    {e.struct.n1 > 0 && <Field label={t('rule.p1', { n: e.struct.n1 })}><Num value={s.p1} onSave={p1 => set({ p1 })} /></Field>}
    {e.struct.n2 > 0 && <div class="four">{s.p2.map((v, i) => <Field label={t('rule.p2', { n: i + 1 })} key={i}><Num value={v} onSave={x => set({ p2: s.p2.map((y, j) => j === i ? x : y) as typeof s.p2 })} /></Field>)}</div>}
    {e.struct.n3 > 0 && <Field label={t('rule.p3', { n: e.struct.n3 })}><Num value={s.p3} onSave={p3 => set({ p3 })} /></Field>}</Modal>
}
