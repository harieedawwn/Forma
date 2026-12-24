import { useEffect, useRef } from 'preact/hooks'
/** Nút Back của điện thoại đóng lớp trên cùng (hộp thoại, camera, xem bài) thay vì rời trang. */
const stack: { close: () => void }[] = []
let timer = 0
const marked = () => (history.state as any)?.forma === 1
function sync() {
  clearTimeout(timer)
  timer = window.setTimeout(() => { if (stack.length && !marked()) history.pushState({ forma: 1 }, ''); else if (!stack.length && marked()) history.back() }, 60)
}
addEventListener('popstate', () => { if (stack.length && !marked()) { stack[stack.length - 1].close(); sync() } })
export function useBack(close: () => void) {
  const f = useRef(close); f.current = close
  useEffect(() => { const me = { close: () => f.current() }; stack.push(me); sync(); return () => { const i = stack.indexOf(me); if (i >= 0) stack.splice(i, 1); sync() } }, [])
}
