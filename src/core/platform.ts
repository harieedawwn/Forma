/** Khác biệt giữa web và APK: lưu file, chia sẻ, in. */
import { Capacitor, registerPlugin } from '@capacitor/core'
export const isApp = Capacitor.isNativePlatform()
const Native = registerPlugin<{ print(o: { name: string }): Promise<void>; open(o: { url: string }): Promise<void> }>('FormaNative')
const clean = (n: string) => n.replace(/[\\/:*?"<>|#%&{}$!'@+`=\n\r\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)

export async function saveFile(name: string, data: Uint8Array | Blob, mime: string): Promise<void> {
  name = clean(name); const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mime })
  if (isApp) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const b64 = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = no; r.readAsDataURL(blob) })
    const f = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache })
    try { await Share.share({ title: name, files: [f.uri] }) } catch { /* người dùng đóng bảng chia sẻ */ }
    return
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export const printPage = async (name: string) => { if (isApp) { await Native.print({ name }); return } const old = document.title; document.title = clean(name); try { window.print() } finally { document.title = old } }
export const openUrl = (url: string) => { if (isApp) Native.open({ url }).catch(() => {}); else window.open(url, '_blank', 'noopener') }
export const inAppBrowser = /Zalo|FBAN|FBAV|Messenger|Instagram|TikTok/i.test(navigator.userAgent)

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
