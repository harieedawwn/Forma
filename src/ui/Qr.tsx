import { useEffect, useRef, useState } from 'preact/hooks'
import { FileDown, FileUp } from 'lucide-preact'
import QRCode from 'qrcode'
import type { Exam } from '../core/types'
import { parseAnswerQr, type Bundle } from '../core/answers'
import { Collector, gunzip, gzip, toFrames, type Pack } from '../core/pack'
import { classes, customSheets, dialog, exam, exams, go, papers, saveBankItems, saveClass, saveExam, savePaper, saveSheet, toast } from '../store/state'
import { db } from '../store/db'
import { loadBitmap, pixels } from '../core/scan'
import { saveFile } from '../core/platform'
import { t } from '../i18n'
import { Btn, Modal, pickFile } from './kit'

export async function openCamera(v: HTMLVideoElement, hi: boolean): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('noCamera')
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: hi ? 2560 : 1280 }, height: { ideal: hi ? 1440 : 720 } } })
  v.srcObject = s; v.muted = true; v.setAttribute('playsinline', ''); await v.play()
  const tr = s.getVideoTracks()[0], caps: any = tr.getCapabilities?.() ?? {}
  if (caps.focusMode?.includes('continuous')) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {})
  return s
}

/** Đọc QR liên tục: đáp án (AX2, type 5) hoặc gói chuyển máy. */
export function QrScan({ title, onClose, onKeys, onPack }: { title: string; onClose: () => void; onKeys?: (b: Bundle) => void; onPack?: (p: Pack) => void }) {
  const vid = useRef<HTMLVideoElement>(null), [err, setErr] = useState(false), [prog, setProg] = useState<[number, number] | null>(null)
  const see = useRef<(s: string) => boolean>(() => false), col = useRef(new Collector())
  see.current = s => {
    const b = onKeys && parseAnswerQr(s); if (b) { onKeys(b); onClose(); return true }
    if (onPack && col.current.add(s)) { const c = col.current; setProg([c.parts.size, c.n]); if (c.done) { try { gunzip(c.data()).then(onPack).catch(() => toast(t('err.pack'), 'bad')) } catch { c.parts.clear(); return false } return true } }
    return false
  }
  useEffect(() => {
    let stop = false, st: MediaStream | null = null
    ;(async () => {
      try { st = await openCamera(vid.current!, false) } catch { setErr(true); return }
      const { default: jsQR } = await import('jsqr'); let seen = ''
      const loop = () => {
        const v = vid.current; if (stop || !v) return
        if (v.videoWidth) { const d = pixels(v, v.videoWidth, v.videoHeight, 900), q = jsQR(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' }); if (q?.data && q.data !== seen) { seen = q.data; if (see.current(q.data)) return } }
        setTimeout(loop, 40)
      }
      loop()
    })()
    return () => { stop = true; st?.getTracks().forEach(x => x.stop()) }
  }, [])
  const file = () => pickFile('image/*,.forma', true, async fs => {
    const { default: jsQR } = await import('jsqr'); let ok = false
    for (const f of fs) { if (/\.forma$/i.test(f.name) && onPack) { try { onPack(await gunzip(new Uint8Array(await f.arrayBuffer()))); return } catch { toast(t('err.pack'), 'bad'); return } }
      try { const b = await loadBitmap(f); for (const m of [1600, 900]) { const d = pixels(b.src, b.w, b.h, m), q = jsQR(d.data, d.width, d.height); if (q?.data && (parseAnswerQr(q.data) || q.data.startsWith('FORMA1'))) { ok = true; if (see.current(q.data)) { b.close(); return } break } } b.close() } catch { /* ảnh hỏng */ } }
    if (!ok) toast(t('err.noQr'), 'bad')
  })
  return <Modal title={title} onClose={onClose} foot={<Btn icon={<FileUp size={18} />} onClick={file}>{onPack ? t('qr.file') : t('qr.image')}</Btn>}>
    <div class="qrcam">{err ? <p>{t('err.camera')}</p> : <video ref={vid} playsInline muted />}{!err && <i />}</div>{prog && <div class="prog" role="progressbar" aria-valuenow={prog[0]} aria-valuemax={prog[1]}><i style={{ transform: `scaleX(${prog[0] / prog[1]})` }} /></div>}</Modal>
}

export function mergePack(p: Pack) {
  p.classes.forEach(saveClass); p.sheets.forEach(saveSheet)
  if (p.bank?.length) saveBankItems(p.bank)
  for (const e of p.exams) { const old = exams.value.find(x => x.id === e.id); saveExam(old ? { ...e, docName: old.docName, plans: old.plans ?? e.plans, locked: old.locked || e.locked } : { ...e, docName: undefined }) }
  for (const x of p.papers) savePaper({ ...x, hasImage: false }); // ảnh ở lại máy đã chụp
  if (p.papers.length) (async () => { for (const x of p.papers) if (await db.get('images', x.id)) savePaper({ ...x, hasImage: true }) })().catch(() => {})
}
const light = (e: Exam): Exam => ({ ...e, plans: undefined, docName: undefined })
export async function packExam(e: Exam): Promise<Pack> { const ps = page(e.id) ? papers.value : await db.papers<any>(e.id); return { v: 1, exams: [light(e)], papers: ps.map(p => ({ ...p, hasImage: false })), classes: classes.value.filter(c => c.id === e.classId), sheets: customSheets.value.filter(s => s.id === e.sheet).map(s => ({ ...s, image: undefined })) } }
const page = (id: string) => exam.value?.id === id

export function SendDialog({ e }: { e: Exam }) {
  const [fr, setFr] = useState<string[]>([]), [i, setI] = useState(0), cv = useRef<HTMLCanvasElement>(null), raw = useRef<Uint8Array | null>(null)
  useEffect(() => { packExam(e).then(gzip).then(u => { raw.current = u; setFr(toFrames(u)) }) }, [e.id])
  useEffect(() => { if (fr.length < 2) return; const h = setInterval(() => setI(x => (x + 1) % fr.length), 170); return () => clearInterval(h) }, [fr])
  useEffect(() => { if (fr[i] && cv.current) QRCode.toCanvas(cv.current, fr[i], { errorCorrectionLevel: 'L', margin: 2, width: 640 }) }, [fr, i])
  return <Modal title={t('send.title')} onClose={() => { dialog.value = null }} foot={<Btn icon={<FileDown size={18} />} onClick={() => raw.current && saveFile(`${e.name}.forma`, raw.current, 'application/octet-stream')}>{t('send.file')}</Btn>}>
    <p>{t('send.how')}</p><canvas class="qr" ref={cv} width="640" height="640" /></Modal>
}
export const ReceiveDialog = () => <QrScan title={t('receive.title')} onClose={() => { dialog.value = null }} onPack={p => { dialog.value = null; mergePack(p); toast(t('receive.done', { n: p.papers.length }), 'ok'); if (p.exams.length === 1) go(`/e/${p.exams[0].id}/cham`) }} />
