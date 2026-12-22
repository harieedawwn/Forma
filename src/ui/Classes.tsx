import { useState } from 'preact/hooks'
import { ClipboardPaste, FileUp, Plus, Trash2, UserPlus } from 'lucide-preact'
import type { ClassRoom, Student } from '../core/types'
import { classes, go, removeClass, saveClass, toast } from '../store/state'
import { parseCsv, readXlsx } from '../core/xlsx'
import { uid } from '../core/rng'
import { t } from '../i18n'
import { Btn, Danger, pickFile, Text, useDrop } from './kit'

/** Nhận mọi kiểu bảng: tự tìm cột tên và cột số báo danh. Thiếu số thì đánh từ 1. */
export function parseStudents(rows: string[][]): Student[] {
  rows = rows.filter(r => r.some(Boolean)); if (!rows.length) return []
  const isName = (s = '') => /\p{L}{2,}/u.test(s) && !/\d/.test(s), isNo = (s = '') => /^\d{1,10}$/.test(s), W = Math.max(...rows.map(r => r.length)), cols = Array.from({ length: W }, (_, i) => i)
  const hi = rows.findIndex(r => r.some(c => /họ|tên|name/i.test(c)) && r.filter(Boolean).length > 1 && !r.some(isNo)), h = hi >= 0 ? rows[hi].map(c => c.toLowerCase().normalize('NFC')) : [], body = rows.slice(hi + 1)
  const cnt = (i: number, f: (s?: string) => boolean) => body.filter(r => f(r[i])).length, best = (f: (s?: string) => boolean) => cols.slice().sort((a, b) => cnt(b, f) - cnt(a, f))[0]
  const find = (re: RegExp) => h.findIndex(c => re.test(c))
  let name = find(/họ.*tên|full ?name|học sinh/); const last = find(/^họ( |$|\s*(và )?(tên )?(đệm|lót))/), first = find(/^tên$/); const two = name < 0 && last >= 0 && first >= 0; if (name < 0) name = last >= 0 && !two ? last : best(isName)
  let no = find(/báo danh|sbd/); if (no < 0) no = find(/^stt|^tt$|số thứ tự/); if (no < 0) { const b = best(isNo); no = b !== name && cnt(b, isNo) > body.length * 0.6 ? b : -1 }
  const out: Student[] = []; for (const r of body) { const nm = (two ? `${r[last] ?? ''} ${r[first] ?? ''}` : r[name] ?? '').replace(/\s+/g, ' ').trim(); if (!isName(nm)) continue; const s = no >= 0 && isNo(r[no]) ? r[no] : String(out.length + 1); out.push({ name: nm, sbd: s }) } return out
}

export function Classes({ id }: { id: string }) {
  const c = classes.value.find(x => x.id === id) ?? classes.value[0], [paste, setPaste] = useState('')
  const put = (st: Student[], k = c) => { if (!st.length) return toast(t('err.students'), 'bad'); const by = new Map((k?.students ?? []).map(s => [s.sbd, s])); st.forEach(s => by.set(s.sbd, s)); saveClass({ ...(k ?? { id: uid(), name: t('class.new') }), students: [...by.values()].sort((a, b) => +a.sbd - +b.sbd) }); toast(t('class.got', { n: st.length }), 'ok') }
  const add = () => { const n: ClassRoom = { id: uid(), name: `${t('class.new')} ${classes.value.length + 1}`, students: [] }; saveClass(n); go(`/lop/${n.id}`) }
  const files = async (fs: File[]) => { try { const f = fs[0]; if (/\.csv$/i.test(f.name)) return put(parseStudents(parseCsv(await f.text()))); const s = (await readXlsx(await f.arrayBuffer())).map(x => parseStudents(x.rows)).sort((a, b) => b.length - a.length)[0]; put(s ?? []) } catch { toast(t('err.xlsx'), 'bad') } }
  const d = useDrop(files), set = (i: number, o: Partial<Student>) => saveClass({ ...c, students: c.students.map((s, j) => j === i ? { ...s, ...o } : s) })
  if (!c) return <div class="blank" {...d.props}><p>{t('class.empty')}</p><Btn kind="main" icon={<Plus size={18} />} onClick={add}>{t('class.add')}</Btn></div>
  return <div class="work" data-side="both" {...d.props}><aside class="pane slim"><div class="pane-body"><nav class="picks">{classes.value.map(k => <a class="pick" href={`#/lop/${k.id}`} aria-current={k.id === c.id ? 'page' : undefined}><span><b>{k.name}</b><small>{t('n.students', { n: k.students.length })}</small></span></a>)}</nav><Btn icon={<Plus size={18} />} onClick={add}>{t('class.add')}</Btn></div></aside>
    <main class={`stage roster${d.over ? ' over' : ''}`} key={c.id}><header class="bar"><Text class="title" aria-label={t('class.name')} value={c.name} onSave={v => v.trim() && saveClass({ ...c, name: v.trim() })} /><Btn icon={<FileUp size={18} />} onClick={() => pickFile('.xlsx,.csv', false, files)}>{t('class.excel')}</Btn><Danger icon={<Trash2 size={18} />} ask={t('sure')} label={t('delete')} onDo={() => { removeClass(c.id); go('/lop') }} /></header>
      <div class="tbl"><table><thead><tr><th>{t('sbd')}</th><th>{t('student')}</th><th /></tr></thead><tbody>{c.students.map((s, i) => <tr key={s.sbd + i}><td class="no"><Text aria-label={t('sbd')} inputMode="numeric" value={s.sbd} onSave={v => /^\d+$/.test(v) && set(i, { sbd: v })} /></td><td><Text aria-label={t('student')} value={s.name} onSave={v => v.trim() && set(i, { name: v.trim() })} /></td><td class="n"><Btn kind="quiet" icon={<Trash2 size={16} />} aria-label={t('delete')} onClick={() => saveClass({ ...c, students: c.students.filter((_, j) => j !== i) })} /></td></tr>)}</tbody></table>
        <div class="paste"><textarea rows={c.students.length ? 2 : 9} aria-label={t('class.paste')} placeholder={t('class.pastePh')} value={paste} onInput={x => setPaste(x.currentTarget.value)} />{paste.trim() && <Btn kind="main" icon={paste.includes('\n') ? <ClipboardPaste size={18} /> : <UserPlus size={18} />} onClick={() => { const rows = paste.split(/\r?\n/).map(l => l.includes('\t') ? l.split('\t').map(x => x.trim()) : [/^\s*(\d+)/.exec(l)?.[1] ?? '', l.replace(/^\s*\d*[\s.,;:-]*/, '').trim()]); const st = parseStudents(rows), top = Math.max(0, ...c.students.map(s => +s.sbd)); put(rows.some(r => /\d/.test(r[0])) ? st : st.map((s, i) => ({ ...s, sbd: String(top + i + 1) }))); setPaste('') }}>{t('class.addThese')}</Btn>}</div></div></main></div>
}
