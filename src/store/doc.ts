/** Đề Word của bài đang mở: đọc, đảo, dựng bản xem trước, đóng gói. */
import { signal } from '@preact/signals'
import JSZip from 'jszip'
import QRCode from 'qrcode'
import type { Exam } from '../core/types'
import { openDocx, parseExam, type Parsed, type Source } from '../core/docx'
import { pdfToDocx } from '../core/pdfImport'
import { makePlans, originKey, planKey } from '../core/shuffle'
import { applyPlan, buildDocx, buildOriginDocx, lacksHeader, markOriginAnswers, type HeaderInfo } from '../core/build'
import { blocks, loadImages, type Images } from '../core/html'
import { answerSheets, ax2Qr, type5Qr } from '../core/answers'
import { writeXlsx } from '../core/xlsx'
import { autoScore } from '../core/score'
import { kids } from '../core/xml'
import { hash } from '../core/rng'
import { settings, exams, newExam, saveExam } from './state'
import { db } from './db'
import { t } from '../i18n'

export interface DocState { id: string; src: Source; parsed: Parsed; images: Images; bare: boolean }
export const docState = signal<DocState | null>(null)
export const docBusy = signal(false)

async function read(id: string, data: ArrayBuffer): Promise<DocState> {
  const src = await openDocx(data), parsed = parseExam(src), s: DocState = { id, src, parsed, images: await loadImages(src), bare: lacksHeader(parsed) }
  return s
}
/** Chỉ thay đề đang mở khi đề mới đã đọc xong, để file hỏng không làm mất đề cũ. */
function mount(s: DocState) { const old = docState.value; docState.value = s; if (old && old !== s) setTimeout(() => old.images.forEach(u => URL.revokeObjectURL(u)), 1000) }
let turn = 0
export async function loadDoc(e: Exam) {
  if (docState.value?.id === e.id) return
  const me = ++turn; docState.value = null; if (!e.docName) { docBusy.value = false; return }
  docBusy.value = true
  try { const d = await db.get<ArrayBuffer>('docs', e.id); if (d) { const s = await read(e.id, d); if (me === turn) mount(s) } } finally { if (me === turn) docBusy.value = false }
}

/** Tính lại mã đề và đáp án. Bài đã khoá chỉ cập nhật đáp án, không đổi thứ tự. */
export function reshuffle(e: Exam, p: Parsed): Exam {
  const plans = e.locked && e.plans ? e.plans : makePlans(p, e.opts, e.opts.seed ?? e.id), codes: Exam['codes'] = {}, maps: NonNullable<Exam['maps']> = {}
  for (const pl of plans) { const r = planKey(p, pl, e.keyFix); codes[pl.code] = r.key; maps[pl.code] = r.map }
  const o = originKey(p, e.keyFix), struct = { n1: o.p1.length, n2: o.p2.length, n3: o.p3.length }, same = struct.n1 === e.struct.n1 && struct.n2 === e.struct.n2 && struct.n3 === e.struct.n3
  const maxCodeLen = plans.reduce((m, pl) => Math.max(m, pl.code.length), Math.max(2, e.opts.start.length))
  return { ...e, plans, codes, maps, origin: o, struct, score: same ? e.score : autoScore(struct), codeDigits: e.sheet === 'auto' ? maxCodeLen : e.codeDigits }
}

export async function importDoc(file: File, into?: Exam): Promise<Exam> {
  docBusy.value = true; turn++
  try {
    if (/\.doc$/i.test(file.name)) throw new Error('oldDoc')
    if (!file.size) throw new Error('empty')
    if (file.size > 150e6) throw new Error('tooBig')
    // xem ruột file thay vì tin cái đuôi: .doc đổi tên thành .docx, PDF thiếu đuôi…
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
    if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error('oldDoc')
    const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46
    let data: ArrayBuffer
    if (isPdf) {
      const bytes = await pdfToDocx(await file.arrayBuffer())
      data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    } else {
      data = await file.arrayBuffer()
    }
    const base = into ?? newExam(file.name.replace(/\.(?:docx|pdf)$/i, '').replace(/[_]+/g, ' ').trim())
    let s: DocState
    try { s = await read(base.id, data) } catch { throw new Error('notDocx') }
    if (!s.parsed.questions.length) throw new Error('noQuestions')
    const docName = isPdf ? file.name.replace(/\.pdf$/i, '') + '.docx' : file.name
    const e = reshuffle({ ...base, docName, keyFix: undefined, locked: false, plans: undefined, opts: { ...base.opts, lockQ: [], lockO: [], header: s.bare } }, s.parsed)
    await db.put('docs', e.id, data); mount(s); saveExam(e); return e
  } finally { docBusy.value = false }
}

const headerOf = (e: Exam, s?: DocState | null): HeaderInfo | undefined => e.opts.header ? {
  department: e.department?.trim() || undefined,
  school: e.org?.trim() || settings.value.school,
  examType: e.examType?.trim() || t('de.examTypeDef'),
  exam: e.name,
  schoolYear: e.schoolYear?.trim() || undefined,
  subject: e.subject,
  minutes: e.minutes,
  pagesHint: Math.max(1, Math.ceil((s?.parsed.questions.length ?? (e.struct.n1 + e.struct.n2 + e.struct.n3)) / 8)),
} : undefined

/** HTML một mã đề; code rỗng là đề gốc có đánh dấu đáp án. */
export function examHtml(e: Exam, s: DocState, code: string): string {
  const p = parseExam(s.src), plan = e.plans?.find(x => x.code === code)
  if (plan) { applyPlan(p, plan, headerOf(e, s)); return blocks(kids(p.body), s.images) }
  for (const q of p.questions) q.blocks[0].setAttribute('fq', q.id)
  markOriginAnswers(p, e.keyFix)
  return blocks(kids(p.body), s.images)
}

/** Xuất file Word đề gốc đã chuẩn hoá công thức OMML. */
export function exportOrigin(e: Exam, s: DocState, markKey = true): Promise<Uint8Array> {
  return buildOriginDocx(s.src, { header: headerOf(e, s), keyFix: e.keyFix, markKey })
}

const qrPng = async (text: string) => { const u = await QRCode.toDataURL(text, { errorCorrectionLevel: 'L', margin: 3, width: 900 }); return u.split(',')[1] }
export async function packZip(e: Exam, s: DocState | null, sheetPdf: Uint8Array | null, step: (done: number, all: number) => void): Promise<Uint8Array> {
  const z = new JSZip(), codes = Object.keys(e.codes), all = codes.length + 2; let n = 0
  if (s && e.plans) for (const pl of e.plans) { z.file(`${t('zip.exams')}/${t('code')} ${pl.code}.docx`, await buildDocx(s.src, pl, headerOf(e, s))); step(++n, all); await new Promise(r => setTimeout(r)) }
  if (sheetPdf) z.file(`${t('zip.sheet')}.pdf`, sheetPdf)
  const b = { codes: e.codes, maps: e.maps, origin: e.origin }, dir = t('zip.keys')
  z.file(`${dir}/${t('zip.keyFile')}.xlsx`, await writeXlsx(answerSheets(b))); step(++n, all)
  for (const q of type5Qr(e.codes)) z.file(`${dir}/QR ${q.name}.png`, await qrPng(q.text), { base64: true })
  if (e.maps && e.origin && e.origin.p1.length <= 62) for (const q of ax2Qr({ codes: e.codes, maps: e.maps, origin: e.origin }, hash(e.id).toString(36).slice(0, 4))) z.file(`${dir}/${t('zip.mapQr')} ${q.name}.png`, await qrPng(q.text), { base64: true })
  step(all, all)
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
export const reload = (id: string) => exams.value.find(e => e.id === id)
