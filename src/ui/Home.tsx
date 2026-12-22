import { useState } from 'preact/hooks'
import { BookOpen, FileUp, ListChecks, QrCode, Trash2, FileText } from 'lucide-preact'
import type { Exam } from '../core/types'
import { importDoc } from '../store/doc'
import { dialog, exams, go, newExam, removeExam, saveExam, toast } from '../store/state'
import { sampleDocx } from '../core/sample'
import { t } from '../i18n'
import { Btn, Danger, Mark, pickFile, useDrop } from './kit'
import { docError } from './TabDe'
import { mergePack } from './Qr'
import { gunzip } from '../core/pack'

export function Home() {
  const [busy, setBusy] = useState(false)
  const take = async (fs: File[]) => { const f = fs[0]; setBusy(true); try { if (/\.forma$/i.test(f.name)) { mergePack(await gunzip(new Uint8Array(await f.arrayBuffer()))); toast(t('receive.done', { n: '' }), 'ok') } else { const e = await importDoc(f); go(`/e/${e.id}/de`) } } catch (x) { docError(x) } finally { setBusy(false) } }
  const d = useDrop(take), list = exams.value
  const only = () => { const e: Exam = { ...newExam(t('exam.new')) }; saveExam(e); go(`/e/${e.id}/de`) }
  const sample = async () => {
    setBusy(true)
    try {
      const e = await importDoc(new File([await sampleDocx() as BlobPart], `${t('sample.name')}.docx`))
      saveExam({ ...e, subject: t('exam.subjectPh') })
      go(`/e/${e.id}/de`)
    } catch (x) { docError(x) } finally { setBusy(false) }
  }
  return <div class={`home${list.length ? '' : ' first'}`}>
    <section class={`drop${d.over ? ' over' : ''}`} {...d.props}>
      <div class="drop-mark"><Mark size={54} /></div>
      <h1><span class="mouse-only">{t('home.drop')}</span><span class="touch-only">{t('home.start')}</span></h1>
      <Btn kind="main" class="hero" busy={busy} icon={<FileUp size={22} />} onClick={() => pickFile('.docx,.pdf,.forma', false, take)}>{t('home.pick')}</Btn>
      <div class="drop-more"><Btn icon={<BookOpen size={18} />} onClick={() => go('/kho')}>{t('bank.fromBank')}</Btn><Btn icon={<ListChecks size={18} />} onClick={only}>{t('home.gradeOnly')}</Btn><Btn icon={<QrCode size={18} />} onClick={() => { dialog.value = 'receive' }}>{t('home.receive')}</Btn><Btn icon={<FileText size={18} />} onClick={sample}>{t('home.sample')}</Btn></div>
    </section>
    {list.length > 0 && <section class="exams"><ul>{list.map(e => { const n = Object.keys(e.codes).length; return <li key={e.id}><a href={`#/e/${e.id}/${n && !e.docName ? 'cham' : 'de'}`}><b>{e.name}</b><small>{new Date(e.at).toLocaleDateString('vi-VN')}{n > 0 && `, ${t('n.codes', { n })}`}{e.struct.n1 + e.struct.n2 + e.struct.n3 > 0 && `, ${t('n.questions', { n: e.struct.n1 + e.struct.n2 + e.struct.n3 })}`}</small></a><Danger icon={<Trash2 size={17} />} ask={t('sure')} onDo={() => removeExam(e.id)} /></li> })}</ul></section>}
  </div>
}
