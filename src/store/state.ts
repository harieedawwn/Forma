import { batch, computed, effect, signal } from '@preact/signals'
import type { BankQuestion, ClassRoom, Exam, Paper, Template } from '../core/types'
import builtins from '../core/templates.json'
import { autoScore } from '../core/score'
import { applyPreset, PRESETS } from '../core/presets'
import { formaTemplate } from '../core/sheet'
import { uid } from '../core/rng'
import { db } from './db'
import { t } from '../i18n'

export interface Settings { school: string; theme: 'auto' | 'light' | 'dark'; size: number; strict: number; sound: boolean; auto: boolean; fsAsk: boolean }
const OLD_SCHOOL = 'THPT Trần Quốc Toản'
const DEF: Settings = { school: 'THPT TRẦN QUỐC TOẢN — ĐỒNG THÁP', theme: 'auto', size: 100, strict: 0.5, sound: true, auto: true, fsAsk: true }
const load = (): Settings => {
  try {
    const saved = JSON.parse(localStorage.getItem('forma') ?? '{}')
    if (saved && saved.school === OLD_SCHOOL) saved.school = DEF.school
    return { ...DEF, ...saved }
  } catch { return DEF }
}
export const settings = signal<Settings>(load())
export const setSettings = (p: Partial<Settings>) => { settings.value = { ...settings.value, ...p } }
effect(() => {
  const s = settings.value, r = document.documentElement
  try { localStorage.setItem('forma', JSON.stringify(s)) } catch { /* bộ nhớ bị chặn */ }
  if (s.theme === 'auto') r.removeAttribute('data-theme'); else r.dataset.theme = s.theme
  r.style.setProperty('--zoom', String(s.size / 100))
})

/* ---------- đường dẫn ---------- */
export type Step = 'de' | 'phieu' | 'cham' | 'diem'
export const route = signal(location.hash.slice(1) || '/')
addEventListener('hashchange', () => { route.value = location.hash.slice(1) || '/' })
export const go = (p: string) => { location.hash = p }
export const page = computed(() => {
  const [, a = '', b = '', c = ''] = route.value.split('/')
  if (a === 'e') return { at: 'exam' as const, id: b, step: (['de', 'phieu', 'cham', 'diem'].includes(c) ? c : 'de') as Step }
  if (a === 'kho') return { at: 'bank' as const, id: b }
  if (a === 'tao-de') return { at: 'matrix' as const, id: b }
  if (a === 'cham') return { at: 'grade' as const, id: b }
  if (a === 'lop') return { at: 'classes' as const, id: b }
  if (a === 'mau') return { at: 'sheets' as const, id: b }
  return { at: 'home' as const, id: '' }
})

/* ---------- dữ liệu ---------- */
export const ready = signal(false)
export const exams = signal<Exam[]>([])
export const classes = signal<ClassRoom[]>([])
export const customSheets = signal<Template[]>([])
export const papers = signal<Paper[]>([])
export const bank = signal<BankQuestion[]>([])
export const pickedBankIds = signal<Set<string>>(new Set())
export const exam = computed(() => page.value.at === 'exam' ? exams.value.find(e => e.id === page.value.id) : undefined)
export const cls = computed(() => classes.value.find(c => c.id === exam.value?.classId))
export const BUILTIN = builtins as unknown as Template[]

const fail = (e: unknown) => { console.error(e); toast(t('err.save'), 'bad') }
export async function boot() {
  try {
    const [e, c, s, b] = await Promise.all([db.all<Exam>('exams'), db.all<ClassRoom>('classes'), db.all<Template>('sheets'), db.all<BankQuestion>('bank')])
    batch(() => { exams.value = e.sort((a, b) => b.at - a.at); classes.value = c.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true })); customSheets.value = s; bank.value = b.sort((x, y) => y.createdAt - x.createdAt) })
    navigator.storage?.persist?.().catch(() => {})
  } catch (e) { fail(e) }
  ready.value = true
}
let loaded = ''
effect(() => { const id = page.value.at === 'exam' ? page.value.id : ''; if (id === loaded) return; loaded = id; papers.value = []; if (id) db.papers<Paper>(id).then(p => { if (loaded === id) papers.value = p.sort((a, b) => b.at - a.at) }).catch(fail) })

const timers = new Map<string, number>()
export function saveExam(e: Exam) {
  exams.value = exams.value.some(x => x.id === e.id) ? exams.value.map(x => x.id === e.id ? e : x) : [e, ...exams.value]
  clearTimeout(timers.get(e.id)); timers.set(e.id, window.setTimeout(() => { timers.delete(e.id); db.put('exams', e.id, e).catch(fail) }, 250))
}
/** ghi ngay những gì đang chờ khi app bị ẩn */
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') for (const [id, h] of timers) { clearTimeout(h); timers.delete(id); const e = exams.value.find(x => x.id === id); if (e) db.put('exams', id, e).catch(() => {}) } })
export const patchExam = (p: Partial<Exam>) => { const e = exam.value; if (e) saveExam({ ...e, ...p }) }
export const applyExamPreset = (presetId: string) => {
  const e = exam.value, p = PRESETS.find(x => x.id === presetId)
  if (e && p) saveExam(applyPreset(e, p))
}
export function newExam(name: string): Exam {
  const struct = { n1: 12, n2: 4, n3: 6 }
  return { id: uid(), name, subject: '', minutes: 50, at: Date.now(), struct, score: autoScore(struct), codes: {}, sheet: 'auto', sbdDigits: 6, codeDigits: 4, opts: { count: 4, start: '1201', questions: true, options: true, lockQ: [], lockO: [], header: true } }
}
export async function removeExam(id: string) { clearTimeout(timers.get(id)); timers.delete(id); exams.value = exams.value.filter(e => e.id !== id); await db.delExam(id).catch(fail) }
export function savePaper(p: Paper, image?: Blob) {
  if (p.examId === loaded) papers.value = [p, ...papers.value.filter(x => x.id !== p.id)].sort((a, b) => b.at - a.at)
  db.put('papers', p.id, p).catch(fail); if (image) db.put('images', p.id, image).catch(fail)
}
export function removePaper(id: string) { papers.value = papers.value.filter(p => p.id !== id); db.del('papers', id).catch(fail); db.del('images', id).catch(fail) }
export function saveClass(c: ClassRoom) { classes.value = [...classes.value.filter(x => x.id !== c.id), c].sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true })); db.put('classes', c.id, c).catch(fail) }
export function removeClass(id: string) { classes.value = classes.value.filter(c => c.id !== id); db.del('classes', id).catch(fail) }
export function saveSheet(s: Template) { customSheets.value = [...customSheets.value.filter(x => x.id !== s.id), s]; db.put('sheets', s.id, s).catch(fail) }
export function removeSheet(id: string) { customSheets.value = customSheets.value.filter(s => s.id !== id); db.del('sheets', id).catch(fail) }
export function saveBankItems(items: BankQuestion[]) {
  if (!items.length) return
  const map = new Map(bank.value.map(x => [x.id, x]))
  for (const it of items) map.set(it.id, it)
  bank.value = [...map.values()].sort((a, b) => b.createdAt - a.createdAt)
  for (const it of items) db.put('bank', it.id, it).catch(fail)
}
export function removeBankItem(id: string) {
  bank.value = bank.value.filter(x => x.id !== id)
  if (pickedBankIds.value.has(id)) {
    const next = new Set(pickedBankIds.value)
    next.delete(id)
    pickedBankIds.value = next
  }
  db.del('bank', id).catch(fail)
}
export function removeBankItems(ids: string[]) {
  if (!ids.length) return
  const drop = new Set(ids)
  bank.value = bank.value.filter(x => !drop.has(x.id))
  if (pickedBankIds.value.size) {
    const next = new Set(pickedBankIds.value)
    let changed = false
    for (const id of ids) { if (next.delete(id)) changed = true }
    if (changed) pickedBankIds.value = next
  }
  db.delMany('bank', ids).catch(fail)
}
export function renameChapter(oldName: string, newName: string) {
  const next = newName.trim()
  if (!next || next === oldName) return
  const changed: BankQuestion[] = []
  bank.value = bank.value.map(q => {
    if (q.chapter !== oldName) return q
    const u = { ...q, chapter: next }
    changed.push(u)
    return u
  })
  for (const u of changed) db.put('bank', u.id, u).catch(fail)
}
export function renameLesson(chapter: string, oldLesson: string, newLesson: string) {
  const next = newLesson.trim()
  if (!next || next === oldLesson) return
  const changed: BankQuestion[] = []
  bank.value = bank.value.map(q => {
    if (q.chapter !== chapter || q.lesson !== oldLesson) return q
    const u = { ...q, lesson: next }
    changed.push(u)
    return u
  })
  for (const u of changed) db.put('bank', u.id, u).catch(fail)
}

/** Mẫu phiếu của bài, đã cắt theo số câu thật. */
export function sheetOf(e: Exam, id = e.sheet): Template {
  const b = id === 'auto' ? undefined : BUILTIN.find(s => s.id === id) ?? customSheets.value.find(s => s.id === id)
  if (!b) return formaTemplate(e.struct, e.sbdDigits, e.codeDigits)
  return { ...b, struct: { n1: Math.min(e.struct.n1, b.struct.n1), n2: Math.min(e.struct.n2, b.struct.n2), n3: Math.min(e.struct.n3, b.struct.n3) } }
}

/* ---------- thông báo ---------- */
export interface Toast { id: number; text: string; kind: 'ok' | 'bad' | 'info'; action?: { label: string; run: () => void } }
export const toasts = signal<Toast[]>([])
let tid = 0
export function toast(text: string, kind: Toast['kind'] = 'info', action?: Toast['action']) {
  const id = ++tid; toasts.value = [...toasts.value.slice(-2), { id, text, kind, action }]
  setTimeout(() => { toasts.value = toasts.value.filter(x => x.id !== id) }, action ? 7000 : 3500)
}
export type Dialog = 'settings' | 'send' | 'receive' | null
export const dialog = signal<Dialog>(null)
