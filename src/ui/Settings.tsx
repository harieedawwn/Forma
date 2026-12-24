import { signal } from '@preact/signals'
import { useState } from 'preact/hooks'
import { Download, FolderInput, Maximize, RefreshCw, Smartphone } from 'lucide-preact'
import type { Paper } from '../core/types'
import { gunzip, gzip } from '../core/pack'
import { bank, classes, customSheets, dialog, exams, setSettings, settings, toast, type Settings as S } from '../store/state'
import { db } from '../store/db'
import { isApp, openUrl, saveFile } from '../core/platform'
import { t } from '../i18n'
import { Btn, Field, Modal, pickFile, Seg, Stepper, Switch, Text } from './kit'
import { mergePack, saveError } from './Qr'
import { canFull, toggleFull } from './Shell'

export const SITE = 'https://harieedawwn.github.io/Forma/'
export const APK = 'https://github.com/harieedawwn/Forma/releases/latest/download/Forma.apk'
export const update = signal<null | (() => void)>(null)
let check: () => Promise<boolean> = async () => false
export const setCheck = (f: typeof check) => { check = f }

export function Settings() {
  const s = settings.value, set = (o: Partial<S>) => setSettings(o), [busy, setBusy] = useState(false)
  const backup = async () => { try { const ps = await db.all<Paper>('papers'), docs: Record<string, Uint8Array> = {}; for (const e of exams.value) if (e.docName) { const d = await db.get<ArrayBuffer>('docs', e.id); if (d) docs[e.id] = new Uint8Array(d) } await saveFile(`Forma ${new Date().toISOString().slice(0, 10)}.forma`, await gzip({ v: 1, exams: exams.value, docs, papers: ps.map(p => ({ ...p, hasImage: false })), classes: classes.value, sheets: customSheets.value, bank: bank.value }), 'application/octet-stream') } catch (x) { saveError(x) } }
  const restore = () => pickFile('.forma', false, async f => { try { const p = await gunzip(new Uint8Array(await f[0].arrayBuffer())); mergePack(p); toast(t('set.restored', { n: p.exams.length }), 'ok') } catch { toast(t('err.pack'), 'bad') } })
  const look = async () => { setBusy(true); const y = await check().catch(() => false); setBusy(false); if (!y) toast(t('up.latest'), 'ok') }
  return <Modal title={t('settings')} onClose={() => { dialog.value = null }} foot={<><small class="ver">Forma {__VERSION__}</small><Btn icon={<RefreshCw size={18} />} busy={busy} onClick={look}>{t('up.check')}</Btn></>}>
    <Field label={t('set.school')}><Text value={s.school} onSave={school => set({ school: school.trim() })} /></Field>
    <div class="field"><span>{t('set.theme')}</span><Seg label={t('set.theme')} value={s.theme} onChange={theme => set({ theme })} options={[['auto', t('set.auto')], ['light', t('set.light')], ['dark', t('set.dark')]]} /></div>
    <div class="pair"><Field label={t('set.size')}><Stepper label={t('set.size')} value={s.size} min={80} max={140} onChange={n => set({ size: n > s.size ? Math.min(140, s.size + 5) : n < s.size ? Math.max(80, s.size - 5) : n })} /></Field>
      <Field label={t('set.strict')}><input type="range" min="0" max="1" step="0.1" value={s.strict} aria-valuetext={`${Math.round(s.strict * 100)}%`} onInput={e => set({ strict: +e.currentTarget.value })} /><span class="ends"><small>{t('set.pale')}</small><small>{t('set.bold')}</small></span></Field></div>
    <Switch on={s.sound} onChange={sound => set({ sound })}>{t('set.sound')}</Switch>
    {canFull && <Switch on={s.fsAsk} onChange={fsAsk => set({ fsAsk })}>{t('set.fsAsk')}</Switch>}
    <div class="grid2">{canFull && <Btn icon={<Maximize size={18} />} onClick={() => { dialog.value = null; toggleFull() }}>{t('full')}</Btn>}<Btn icon={<Download size={18} />} onClick={backup}>{t('set.backup')}</Btn><Btn icon={<FolderInput size={18} />} onClick={restore}>{t('set.restore')}</Btn>{!isApp && <Btn icon={<Smartphone size={18} />} onClick={() => openUrl(APK)}>{t('set.apk')}</Btn>}</div>
  </Modal>
}
