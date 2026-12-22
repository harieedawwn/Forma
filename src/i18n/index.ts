import vi from './vi.json'
export type TKey = keyof typeof vi
/** Mọi chữ trên giao diện nằm trong vi.json. {ten} là chỗ điền giá trị. */
export const t = (k: TKey, v?: Record<string, string | number>): string => { const s: string = vi[k] ?? k; return v ? s.replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? '')) : s }
