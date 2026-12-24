/** Nén và giải nén: dùng sẵn của trình duyệt, máy cũ (iPhone trước iOS 16.4) thì dùng pako. */
import pako from 'pako'
const pipe = async (u: Uint8Array, s: unknown) => new Uint8Array(await new Response(new Response(u as BodyInit).body!.pipeThrough(s as any)).arrayBuffer())
const native = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
export const deflate = async (u: Uint8Array) => { if (native) try { return await pipe(u, new CompressionStream('deflate')) } catch { /* xuống pako */ } return pako.deflate(u) }
export const gz = async (u: Uint8Array) => { if (native) try { return await pipe(u, new CompressionStream('gzip')) } catch { /* xuống pako */ } return pako.gzip(u) }
/** Chặn gói nén độc hại: nội dung bung ra không quá 300 MB. */
export const ungz = async (u: Uint8Array) => {
  if (u.length > 18 && ((u[u.length - 4] | u[u.length - 3] << 8 | u[u.length - 2] << 16 | u[u.length - 1] << 24) >>> 0) > 3e8) throw new Error('badPack')
  return native ? pipe(u, new DecompressionStream('gzip')) : pako.ungzip(u)
}
