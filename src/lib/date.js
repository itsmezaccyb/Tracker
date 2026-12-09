export const ymd = (d = new Date()) => {
  const z = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`
}
export const today = () => ymd()
export const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d) }
export const pretty = (s) => {
  if (s === today()) return 'Today'
  if (s === addDays(today(), -1)) return 'Yesterday'
  return parse(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}
export const short = (s) => parse(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
