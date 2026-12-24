import { useEffect, useRef, useState } from 'preact/hooks'
import { FileDown, FileUp } from 'lucide-preact'
import QRCode from 'qrcode'
import type { Exam, Paper } from '../core/types'
import { docState } from '../store/doc'
import { parseAnswerQr, type Bundle } from '../core/answers'
import { Collector, gunzip, gzip, toFrames, type Pack } from '../core/pack'
import { classes, customSheets, dialog, exam, exams, fixExam, go, papers, saveBankItems, saveClass, saveExam, savePaper, saveSheet, toast } from '../store/state'
import { db } from '../store/db'
import { loadBitmap, pixels } from '../core/scan'
import { inAppBrowser, lite, saveFile } from '../core/platform'
import { t, type TKey } from '../i18n'
import { Btn, Modal, pickFile } from './kit'

export const saveError = (e: unknown) => { console.error(e); toast(t((e as Error)?.message === 'inAppSave' ? 'err.inAppSave' : 'err.any'), 'bad') }
export async function openCamera(v: HTMLVideoElement, hi: boolean): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('noCamera')
  const get = (video: MediaTrackConstraints | boolean) => navigator.mediaDevices.getUserMedia({ audio: false, video }), big = hi && !lite
  let s: MediaStream
  try { s = await get({ facingMode: { ideal: 'environment' }, width: { ideal: big ? 2560 : 1280 }, height: { ideal: big ? 1440 : 720 } }) }
  catch (e) { if (/NotAllowed|Security/.test((e as Error).name)) throw e; await new Promise(r => setTimeout(r, 400)); s = await get(true) } // camera vừa được app khác nhả ra, hoặc không nhận cỡ ảnh yêu cầu
  try { v.srcObject = s; v.muted = true; v.setAttribute('playsinline', ''); await v.play() } catch (e) { s.getTracks().forEach(x => x.stop()); throw e }
  const tr = s.getVideoTracks()[0], caps: any = tr.getCapabilities?.() ?? {}
  if (caps.focusMode?.includes('continuous')) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {})
  return s
}

/** Camera tự sống lại sau khi khoá máy, chuyển app hoặc có cuộc gọi. */
export function keepCamera(v: () => HTMLVideoElement | null, get: () => MediaStream | null, set: (s: MediaStream) => void, hi: boolean, dead: () => boolean): () => void {
  let busy = false
  const wake = async () => {
    const el = v(), st = get(); if (busy || document.hidden || !el || !st || dead()) return
    busy = true
    try {
      if (st.getVideoTracks().every(x => x.readyState === 'live')) { if (el.paused) await el.play() }
      else { const s = await openCamera(el, hi); if (dead()) s.getTracks().forEach(x => x.stop()); else set(s) }
    } catch { /* thử lại ở nhịp sau */ } finally { busy = false }
  }
  document.addEventListener('visibilitychange', wake); const h = setInterval(wake, 2500)
  return () => { document.removeEventListener('visibilitychange', wake); clearInterval(h) }
}
export const cameraError = (e: unknown): TKey => inAppBrowser ? 'err.inApp' : /NotFound|DevicesNotFound|noCamera/.test(`${(e as Error)?.name} ${(e as Error)?.message}`) ? 'err.noCamera' : /NotReadable|TrackStart|Abort/.test((e as Error)?.name) ? 'err.camBusy' : 'err.camera'

/** Đọc QR liên tục: đáp án (AX2, type 5) hoặc gói chuyển máy. */
export function QrScan({ title, onClose, onKeys, onPack }: { title: string; onClose: () => void; onKeys?: (b: Bundle) => void; onPack?: (p: Pack) => void }) {
  const vid = useRef<HTMLVideoElement>(null), [err, setErr] = useState<TKey | null>(null), [prog, setProg] = useState<[number, number] | null>(null)
  const see = useRef<(s: string) => boolean>(() => false), col = useRef(new Collector())
  see.current = s => {
    const b = onKeys && parseAnswerQr(s); if (b) { onKeys(b); onClose(); return true }
    if (onPack && col.current.add(s)) { const c = col.current; setProg([c.parts.size, c.n]); if (c.done) { try { gunzip(c.data()).then(onPack).catch(() => toast(t('err.pack'), 'bad')) } catch { c.parts.clear(); return false } return true } }
    return false
  }
  useEffect(() => {
    let stop = false, st: MediaStream | null = null
    const off = keepCamera(() => vid.current, () => st, s => { st = s }, false, () => stop)
    ;(async () => {
      try { const s = await openCamera(vid.current!, false); if (stop) { s.getTracks().forEach(x => x.stop()); return } st = s } catch (e) { if (!stop) setErr(cameraError(e)); return }
      const { default: jsQR } = await import('jsqr'); let seen = ''
      const loop = () => {
        const v = vid.current; if (stop || !v) return
        if (v.videoWidth) { const d = pixels(v, v.videoWidth, v.videoHeight, 900), q = jsQR(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' }); if (q?.data && q.data !== seen) { seen = q.data; if (see.current(q.data)) return } }
        setTimeout(loop, 40)
      }
      loop()
    })()
    return () => { stop = true; off(); st?.getTracks().forEach(x => x.stop()) }
  }, [])
  const file = () => pickFile('image/*,.forma', true, async fs => {
    const { default: jsQR } = await import('jsqr'); let ok = false
    for (const f of fs) { if (/\.forma$/i.test(f.name) && onPack) { try { onPack(await gunzip(new Uint8Array(await f.arrayBuffer()))); return } catch { toast(t('err.pack'), 'bad'); return } }
      try { const b = await loadBitmap(f); for (const m of [1600, 900]) { const d = pixels(b.src, b.w, b.h, m), q = jsQR(d.data, d.width, d.height); if (q?.data && (parseAnswerQr(q.data) || q.data.startsWith('FORMA1'))) { ok = true; if (see.current(q.data)) { b.close(); return } break } } b.close() } catch { /* ảnh hỏng */ } }
    if (!ok) toast(t('err.noQr'), 'bad')
  })
  return <Modal title={title} onClose={onClose} foot={<Btn icon={<FileUp size={18} />} onClick={file}>{onPack ? t('qr.file') : t('qr.image')}</Btn>}>
    <div class="qrcam">{err ? <p>{t(err)}</p> : <video ref={vid} playsInline muted />}{!err && <i />}</div>{prog && <div class="prog" role="progressbar" aria-valuenow={prog[0]} aria-valuemax={prog[1]}><i style={{ transform: `scaleX(${prog[0] / prog[1]})` }} /></div>}</Modal>
}

export function mergePack(p: Pack) {
  p.classes.forEach(saveClass); p.sheets.forEach(saveSheet)
  if (p.bank?.length) saveBankItems(p.bank)
  for (const raw of p.exams) { const e = fixExam(raw); if (!e) continue; const doc = p.docs?.[e.id]; if (doc) { if (docState.value?.id === e.id) docState.value = null; db.put('docs', e.id, doc.buffer.slice(doc.byteOffset, doc.byteOffset + doc.byteLength)).then(() => saveExam(e)).catch(() => toast(t('err.save'), 'bad')); continue }
    const old = exams.value.find(x => x.id === e.id); // máy này giữ file Word thì cách đảo và đáp án ở đây là bản gốc
    saveExam(old?.docName ? { ...old, classId: old.classId ?? e.classId } : { ...e, docName: undefined }) }
  // ảnh ở lại máy đã chụp; bài đã được giáo viên xem ở máy này thì không bị bản chưa xem đè lên
  ;(async () => { for (const x of p.papers) { const old = await db.get<Paper>('papers', x.id); if (old?.checked && !x.checked) continue; savePaper({ ...x, hasImage: !!(await db.get('images', x.id)) }) } })().catch(() => toast(t('err.save'), 'bad'))
}
const light = (e: Exam): Exam => ({ ...e, plans: undefined, docName: undefined })
export async function packExam(e: Exam): Promise<Pack> { const ps = page(e.id) ? papers.value : await db.papers<any>(e.id); return { v: 1, exams: [light(e)], papers: ps.map(p => ({ ...p, hasImage: false })), classes: classes.value.filter(c => c.id === e.classId), sheets: customSheets.value.filter(s => s.id === e.sheet).map(s => ({ ...s, image: undefined })) } }
const page = (id: string) => exam.value?.id === id

export function SendDialog({ e }: { e: Exam }) {
  const [fr, setFr] = useState<string[]>([]), [i, setI] = useState(0), cv = useRef<HTMLCanvasElement>(null), raw = useRef<Uint8Array | null>(null)
  // máy kia sẽ chấm theo đáp án này nên từ đây không được đảo lại
  useEffect(() => { if (e.docName && !e.locked) saveExam({ ...e, locked: true }) }, [e.id])
  useEffect(() => { packExam(e).then(gzip).then(u => { raw.current = u; setFr(toFrames(u)) }).catch(() => toast(t('err.any'), 'bad')) }, [e.id])
  useEffect(() => { if (fr.length < 2) return; const h = setInterval(() => setI(x => (x + 1) % fr.length), 170); return () => clearInterval(h) }, [fr])
  useEffect(() => { if (fr[i] && cv.current) QRCode.toCanvas(cv.current, fr[i], { errorCorrectionLevel: 'L', margin: 2, width: 640 }) }, [fr, i])
  return <Modal title={t('send.title')} onClose={() => { dialog.value = null }} foot={<Btn icon={<FileDown size={18} />} onClick={() => raw.current && saveFile(`${e.name}.forma`, raw.current, 'application/octet-stream').catch(saveError)}>{t('send.file')}</Btn>}>
    <p>{t('send.how')}</p><canvas class="qr" ref={cv} width="640" height="640" /></Modal>
}
export const ReceiveDialog = () => <QrScan title={t('receive.title')} onClose={() => { dialog.value = null }} onPack={p => { dialog.value = null; mergePack(p); toast(t('receive.done', { n: p.papers.length }), 'ok'); if (p.exams.length === 1) go(`/e/${p.exams[0].id}/cham`) }} />
