import type { ButtonHTMLAttributes, ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Minus, Plus, X } from 'lucide-preact'
import { t } from '../i18n'
import { useBack } from './back'

type BtnProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'icon'> & { kind?: 'main' | 'plain' | 'quiet' | 'bad'; icon?: ComponentChildren; busy?: boolean }
export const Btn = ({ kind = 'plain', icon, busy, children, class: c, ...p }: BtnProps) =>
  <button type="button" {...p} class={`btn btn-${kind}${children ? '' : ' btn-icon'} ${c ?? ''}`} disabled={busy || (p.disabled as boolean)} aria-busy={busy}>{busy ? <span class="spin" /> : icon}{children && <span>{children}</span>}</button>

export function Field({ label, children, wide }: { label: string; children: ComponentChildren; wide?: boolean }) { return <label class={`field${wide ? ' wide' : ''}`}><span>{label}</span>{children}</label> }

/** Ô chữ: gõ thoải mái, chỉ ghi khi rời ô hoặc Enter; luôn đồng bộ lại về giá trị chuẩn. */
export function Text({ value, onSave, ...p }: { value: string; onSave: (v: string) => void } & Record<string, any>) {
  const [draft, setDraft] = useState<string | null>(null)
  return <input type="text" autocomplete="off" {...p} value={draft ?? value}
    onFocus={e => setDraft(e.currentTarget.value)}
    onInput={e => setDraft(e.currentTarget.value)}
    onBlur={e => { const s = e.currentTarget.value; setDraft(null); if (e.currentTarget.value !== value) e.currentTarget.value = value; if (s !== value) onSave(s) }}
    onKeyDown={e => { if (e.key === 'Enter' && !e.isComposing) e.currentTarget.blur() }} />
}
export function Num({ value, min = 0, max = Infinity, onSave, ...p }: { value: number; min?: number; max?: number; onSave: (v: number) => void } & Record<string, any>) {
  return <Text inputMode="decimal" {...p} value={String(value).replace('.', ',')} onSave={s => { const clean = s.trim().replace(',', '.'); if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(clean)) { const n = parseFloat(clean); if (isFinite(n)) onSave(Math.max(min, Math.min(max, n))) } }} />
}
export function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  const c = (n: number) => onChange(Math.max(min, Math.min(max, n)))
  return <div class="stepper"><button type="button" aria-label={t('less')} disabled={value <= min} onClick={() => c(value - 1)}><Minus size={16} /></button><Text aria-label={label} inputMode="numeric" value={String(value)} onSave={s => { const clean = s.trim(); if (/^[+-]?\d+$/.test(clean)) c(parseInt(clean, 10)) }} /><button type="button" aria-label={t('more')} disabled={value >= max} onClick={() => c(value + 1)}><Plus size={16} /></button></div>
}
export const Switch = ({ on, onChange, children, disabled }: { on: boolean; onChange: (v: boolean) => void; children: ComponentChildren; disabled?: boolean }) =>
  <label class="switch"><span>{children}</span><input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={e => onChange(e.currentTarget.checked)} /><i /></label>
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, ComponentChildren][]; onChange: (v: T) => void; label?: string }) {
  return <div class="seg" role="radiogroup" aria-label={label}>{options.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={k === value} onClick={() => onChange(k)}>{l}</button>)}</div>
}
export function Modal({ title, onClose, children, wide, foot }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean; foot?: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null)
  // bôi đen chữ rồi thả chuột ra ngoài không được tính là bấm ra ngoài; hộp thoại nhập liệu lớn chỉ đóng bằng nút
  const outside = useRef(false)
  useBack(onClose)
  useEffect(() => { const d = ref.current!; if (d.showModal) d.showModal(); else d.setAttribute('open', ''); return () => d.close?.() }, [])
  return <dialog ref={ref} class={`modal${wide ? ' wide' : ''}`} onCancel={e => { e.preventDefault(); onClose() }} onPointerDown={e => { outside.current = e.target === ref.current }} onClick={e => { if (!wide && outside.current && e.target === ref.current) onClose() }}>
    <div class="modal-in"><header><h2>{title}</h2><Btn kind="quiet" icon={<X size={20} />} aria-label={t('close')} onClick={onClose} /></header><div class="modal-body">{children}</div>{foot && <footer>{foot}</footer>}</div></dialog>
}
/** Bấm lần đầu để hỏi, bấm lần nữa mới làm. */
export function Danger({ label, ask, onDo, icon }: { label?: string; ask: string; onDo: () => void; icon?: ComponentChildren }) {
  const [on, set] = useState(false)
  useEffect(() => { if (!on) return; const h = setTimeout(() => set(false), 3500); return () => clearTimeout(h) }, [on])
  return <Btn kind={on ? 'bad' : 'quiet'} icon={on ? undefined : icon} aria-label={on ? ask : label ?? ask} onClick={e => { e.stopPropagation(); on ? onDo() : set(true) }}>{on ? ask : label}</Btn>
}
export function pickFile(accept: string, multiple: boolean, cb: (f: File[]) => void, capture = false) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; if (capture) i.setAttribute('capture', 'environment')
  i.style.display = 'none'; document.body.append(i); i.onchange = () => { const f = Array.from(i.files ?? []); i.remove(); if (f.length) cb(f) }; i.addEventListener('cancel', () => i.remove()); i.click()
}
/** Vùng nhận file kéo thả. */
export function useDrop(cb: (f: File[]) => void) {
  const [over, set] = useState(false)
  return { over, props: { onDragOver: (e: DragEvent) => { e.preventDefault(); set(true) }, onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as Element).contains(e.relatedTarget as Node)) set(false) }, onDrop: (e: DragEvent) => { e.preventDefault(); set(false); const f = Array.from(e.dataTransfer?.files ?? []); if (f.length) cb(f) } } }
}
export const fmt = (n: number, d = 2) => n.toLocaleString('vi-VN', { maximumFractionDigits: d })
/** Dấu hiệu nhận diện: chữ F ghép từ các ô tô. */
export const Mark = ({ size = 28 }: { size?: number }) => <svg width={size} height={size * 4 / 3} viewBox="0 0 30 40" aria-hidden="true">{[0, 1, 2, 3].flatMap(r => [0, 1, 2].map(c => { const on = c === 0 || r === 0 || (r === 2 && c === 1); return <circle cx={5 + c * 10} cy={5 + r * 10} r={on ? 4.2 : 3.4} fill={on ? 'currentColor' : 'none'} stroke="currentColor" stroke-width={on ? 0 : 1.3} opacity={on ? 1 : 0.45} /> }))}</svg>
