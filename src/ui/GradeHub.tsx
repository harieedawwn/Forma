import { Camera, ListChecks, QrCode, SquareCheck, Users } from 'lucide-preact'
import type { Exam } from '../core/types'
import { dialog, exams, go, newExam, saveExam } from '../store/state'
import { t } from '../i18n'
import { Btn } from './kit'
import { Classes } from './Classes'
import { Sheets } from './Sheets'

export function GradeHub({ tab, id }: { tab: 'grade' | 'classes' | 'sheets'; id: string }) {
  const list = exams.value
  const gradeOnly = () => {
    const e: Exam = { ...newExam(t('exam.new')) }
    saveExam(e)
    go(`/e/${e.id}/de`)
  }
  return <div class="hub">
    <header class="hub-bar">
      <nav class="hub-tabs" aria-label={t('nav.grade')}>
        <a href="#/cham" aria-current={tab === 'grade' ? 'page' : undefined}><Camera size={17} /><span>{t('nav.grade')}</span></a>
        <a href="#/lop" aria-current={tab === 'classes' ? 'page' : undefined}><Users size={17} /><span>{t('nav.classes')}</span></a>
        <a href="#/mau" aria-current={tab === 'sheets' ? 'page' : undefined}><SquareCheck size={17} /><span>{t('nav.sheets')}</span></a>
      </nav>
      {tab === 'grade' && <div class="hub-actions">
        <Btn kind="quiet" icon={<ListChecks size={17} />} onClick={gradeOnly}>{t('home.gradeOnly')}</Btn>
        <Btn kind="quiet" icon={<QrCode size={17} />} onClick={() => { dialog.value = 'receive' }}>{t('home.receive')}</Btn>
      </div>}
    </header>
    <div class="hub-body">
      {tab === 'classes' ? <Classes id={id} /> : tab === 'sheets' ? <Sheets id={id} /> : <GradeList list={list} onGradeOnly={gradeOnly} />}
    </div>
  </div>
}

function GradeList({ list, onGradeOnly }: { list: Exam[]; onGradeOnly: () => void }) {
  if (!list.length) {
    return <div class="blank">
      <p>{t('grade.empty')}</p>
      <div class="drop-more">
        <Btn kind="main" icon={<ListChecks size={18} />} onClick={onGradeOnly}>{t('home.gradeOnly')}</Btn>
        <Btn onClick={() => go('/')}>{t('nav.build')}</Btn>
      </div>
    </div>
  }
  return <div class="grade-list-wrap">
    <ul class="grade-list">{list.map(e => {
      const codeCount = Object.keys(e.codes).length
      const qCount = e.struct.n1 + e.struct.n2 + e.struct.n3
      return <li key={e.id}>
        <a href={`#/e/${e.id}/cham`}>
          <div class="grade-meta">
            <b>{e.name}</b>
            <small>
              {new Date(e.at).toLocaleDateString('vi-VN')}
              {e.subject && ` · ${e.subject}`}
              {codeCount > 0 && ` · ${t('n.codes', { n: codeCount })}`}
              {qCount > 0 && ` · ${t('n.questions', { n: qCount })}`}
            </small>
          </div>
          <span class="grade-go"><Camera size={17} /><span>{t('grade.open')}</span></span>
        </a>
      </li>
    })}</ul>
  </div>
}
