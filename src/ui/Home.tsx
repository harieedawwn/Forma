import { useEffect, useState } from 'preact/hooks'
import { BookOpen, FileText, FileUp, QrCode, Trash2 } from 'lucide-preact'
import { importDoc } from '../store/doc'
import { bank, dialog, exams, go, inbox, removeExam, saveExam, toast } from '../store/state'
import { sampleDocx } from '../core/sample'
import { t } from '../i18n'
import { Btn, Danger, Mark, pickFile, useDrop } from './kit'
import { docError } from './TabDe'
import { mergePack } from './Qr'
import { gunzip } from '../core/pack'

export function Home() {
  const [busy, setBusy] = useState(false)
  useEffect(() => { const f = inbox.value; if (f.length && !busy) { inbox.value = []; take(f) } }, [inbox.value])
  const take = async (fs: File[]) => {
    const f = fs[0]
    setBusy(true)
    try {
      if (/\.forma$/i.test(f.name)) {
        mergePack(await gunzip(new Uint8Array(await f.arrayBuffer())))
        toast(t('receive.done', { n: '' }), 'ok')
      } else {
        const e = await importDoc(f)
        go(`/e/${e.id}/de`)
      }
    } catch (x) {
      docError(x)
    } finally {
      setBusy(false)
    }
  }
  const d = useDrop(take), list = exams.value, bankCount = bank.value.length
  const sample = async () => {
    setBusy(true)
    try {
      const e = await importDoc(new File([await sampleDocx() as BlobPart], `${t('sample.name')}.docx`))
      saveExam({ ...e, subject: t('exam.subjectPh') })
      go(`/e/${e.id}/de`)
    } catch (x) {
      docError(x)
    } finally {
      setBusy(false)
    }
  }
  return <div class={`home${list.length ? '' : ' first'}`}>
    <section class={`drop${d.over ? ' over' : ''}`} {...d.props}>
      <div class="drop-mark"><Mark size={48} /></div>
      <h1>{t('home.buildTitle')}</h1>
      <div class="home-entries">
        <button type="button" class="entry-card entry-bank" onClick={() => go('/tao-de')}>
          <span class="entry-ico"><BookOpen size={24} /></span>
          <b>{t('home.fromBank')}</b>
          <small>{t('home.fromBankSub', { n: bankCount })}</small>
        </button>
        <button type="button" class="entry-card entry-file" disabled={busy} onClick={() => pickFile('.docx,.pdf,.forma', false, take)}>
          <span class="entry-ico">{busy ? <span class="spin" /> : <FileUp size={24} />}</span>
          <b>{t('home.importFile')}</b>
          <small>{t('home.importFileSub')}</small>
        </button>
      </div>
      <div class="drop-more">
        <Btn kind="quiet" icon={<FileText size={17} />} disabled={busy} onClick={sample}>{t('home.sample')}</Btn>
        <Btn kind="quiet" icon={<QrCode size={17} />} onClick={() => { dialog.value = 'receive' }}>{t('home.receive')}</Btn>
      </div>
    </section>
    {list.length > 0 && <section class="exams">
      <ul>{list.map(e => {
        const n = Object.keys(e.codes).length
        const qCount = e.struct.n1 + e.struct.n2 + e.struct.n3
        return <li key={e.id}>
          <a href={`#/e/${e.id}/${n && !e.docName ? 'cham' : 'de'}`}>
            <b>{e.name}</b>
            <small>{new Date(e.at).toLocaleDateString('vi-VN')}{n > 0 && `, ${t('n.codes', { n })}`}{qCount > 0 && `, ${t('n.questions', { n: qCount })}`}</small>
          </a>
          <Danger icon={<Trash2 size={17} />} ask={t('sure')} onDo={() => removeExam(e.id)} />
        </li>
      })}</ul>
    </section>}
  </div>
}
