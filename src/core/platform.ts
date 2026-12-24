/** Khác biệt giữa web và APK: lưu file, chia sẻ, in. */
import { Capacitor, registerPlugin } from '@capacitor/core'
export const isApp = Capacitor.isNativePlatform()
export const inAppBrowser = /Zalo|FBAN|FBAV|Messenger|Instagram|TikTok/i.test(navigator.userAgent)
/** Máy yếu: chụp ảnh nhỏ hơn và tắt chuyển động nền. */
export const lite = ((navigator as any).deviceMemory ?? 8) <= 3 || (navigator as any).connection?.saveData === true
const Native = registerPlugin<{ print(o: { name: string }): Promise<void>; open(o: { url: string }): Promise<void> }>('FormaNative')
const tidy = (n: string) => n.normalize('NFC').replace(/[\\/:*?"<>|#%&{}$!'@+`=\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '')
/** Tên file an toàn trên mọi máy; tên dài bị cắt ở phần tên, không bao giờ mất đuôi file. */
export const clean = (n: string) => { const m = /\.[a-z0-9]{2,5}$/i.exec(n), ext = m?.[0] ?? ''; return ([...tidy(n.slice(0, n.length - ext.length))].slice(0, 80).join('').trim() || 'Forma') + ext }

export async function saveFile(name: string, data: Uint8Array | Blob, mime: string): Promise<void> {
  name = clean(name); const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mime })
  if (isApp) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const b64 = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = no; r.readAsDataURL(blob) })
    const f = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache })
    try { await Share.share({ title: name, files: [f.uri] }) } catch { /* người dùng đóng bảng chia sẻ */ }
    return
  }
  // Zalo, Facebook chặn tải xuống: đưa qua bảng chia sẻ của máy, không có thì chỉ cách mở trình duyệt thật
  if (inAppBrowser) {
    const f = new File([blob], name, { type: mime })
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: name }) } catch (e) { if ((e as Error).name !== 'AbortError') throw new Error('inAppSave') } return }
    throw new Error('inAppSave')
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export const printPage = async (name: string) => { if (isApp) { await Native.print({ name }); return } if (inAppBrowser || typeof window.print !== 'function') throw new Error('inAppSave'); const old = document.title; document.title = clean(name); try { window.print() } finally { document.title = old } }
export const openUrl = (url: string) => { if (isApp) Native.open({ url }).catch(() => {}); else window.open(url, '_blank', 'noopener') }

let ac: AudioContext | null = null
/** Tiếng gõ gỗ ngắn khi chấm xong một bài; nốt trầm khi cần xem lại. */
export function beep(good: boolean) {
  try {
    ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume()
    const n = ac.currentTime
    for (const [f, d, g] of good ? [[880, 0, 0.16], [1320, 0.07, 0.12]] : [[330, 0, 0.18]]) { const o = ac.createOscillator(), a = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f, n + d); a.gain.setValueAtTime(0, n + d); a.gain.linearRampToValueAtTime(g, n + d + 0.004); a.gain.exponentialRampToValueAtTime(0.0008, n + d + 0.14); o.connect(a).connect(ac.destination); o.start(n + d); o.stop(n + d + 0.16) }
    navigator.vibrate?.(good ? 30 : [40, 60, 40])
  } catch { /* máy không có âm thanh */ }
}
