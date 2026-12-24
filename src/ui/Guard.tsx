import { Component, type ComponentChildren } from 'preact'
import { t } from '../i18n'
import { Btn } from './kit'
import { go } from '../store/state'
/** Một màn hình hỏng thì chỉ màn hình đó báo lỗi, app và dữ liệu vẫn còn. */
export class Guard extends Component<{ children: ComponentChildren; at: string }, { bad: boolean }> {
  state = { bad: false }
  componentDidCatch(e: unknown) { console.error(e); this.setState({ bad: true }) }
  componentDidUpdate(prev: { at: string }) { if (prev.at !== this.props.at && this.state.bad) this.setState({ bad: false }) }
  render() {
    if (!this.state.bad) return this.props.children
    return <div class="blank"><p>{t('crash')}</p><div class="drop-more"><Btn kind="main" onClick={() => location.reload()}>{t('crash.reload')}</Btn><Btn onClick={() => { go('/'); this.setState({ bad: false }) }}>{t('crash.home')}</Btn></div></div>
  }
}
