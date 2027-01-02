import { House, Utensils, Dumbbell, TrendingUp, Grid3x3, GraduationCap } from 'lucide-react'
import { useEffect } from 'react'

export function Sheet({ title, onClose, children, right }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key) }
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h3>
          <span>{title}</span>
          {right ?? <button className="btn ghost sm" onClick={onClose}>Close</button>}
        </h3>
        {children}
      </div>
    </div>
  )
}

export function Ring({ value, max, size = 190, stroke = 18, color = 'var(--accent)', children }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = max > 0 ? Math.min(value / max, 1) : 0
  const over = max > 0 && value > max
  return (
    <div className="ringwrap" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--card2)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={over ? 'var(--danger)' : color}
          strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .6s' }}
        />
      </svg>
      <div className="center">{children}</div>
    </div>
  )
}

export function MacroBar({ label, value, target, color }) {
  const pct = target ? Math.min((value / target) * 100, 100) : 0
  return (
    <div>
      <div className="row between small" style={{ marginBottom: 6 }}>
        <b>{label}</b>
        <span className="muted">{Math.round(value)} / {target ?? '–'}g</span>
      </div>
      <div className="bar"><i style={{ width: `${pct}%`, background: color }} /></div>
    </div>
  )
}

export function Field({ label, children }) {
  return <div><label>{label}</label>{children}</div>
}

export function Num({ value, onChange, ...p }) {
  return (
    <input
      inputMode="decimal" type="number" step="any" value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? '' : e.target.value)} {...p}
    />
  )
}

// Simple SVG line chart. points: [{x: 'YYYY-MM-DD', y: number}]
export function LineChart({ points, goal, height = 180, color = 'var(--accent)', trend }) {
  if (!points?.length) return <div className="empty">No data yet</div>
  const W = 340, H = height, P = 26
  const ys = points.map((p) => p.y).concat(goal ? [goal] : []).concat((trend ?? []).map((p) => p.y))
  let min = Math.min(...ys), max = Math.max(...ys)
  if (max - min < 4) { min -= 2; max += 2 }
  const pad = (max - min) * 0.1; min -= pad; max += pad
  const t0 = new Date(points[0].x).getTime()
  const t1 = new Date(points[points.length - 1].x).getTime()
  const X = (s) => P + (t1 === t0 ? (W - 2 * P) / 2 : ((new Date(s).getTime() - t0) / (t1 - t0)) * (W - 2 * P))
  const Y = (v) => 8 + (1 - (v - min) / (max - min)) * (H - 28)
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }}>
      {[max - pad, (max + min) / 2, min + pad].map((v) => (
        <g key={v}>
          <line x1={P} x2={W - 4} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeDasharray="2 4" />
          <text x={0} y={Y(v) + 4} fontSize="10" fill="var(--muted)">{Math.round(v)}</text>
        </g>
      ))}
      {goal ? (
        <g>
          <line x1={P} x2={W - 4} y1={Y(goal)} y2={Y(goal)} stroke="var(--protein)" strokeDasharray="6 4" />
          <text x={W - 6} y={Y(goal) - 5} fontSize="10" fill="var(--protein)" textAnchor="end">goal {goal}</text>
        </g>
      ) : null}
      {trend?.length > 1 && <path d={path(trend)} fill="none" stroke="var(--muted)" strokeWidth="2" opacity="0.6" />}
      <path d={path(points)} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r="3" fill={color} />)}
    </svg>
  )
}

export function Bars({ data, target, height = 120 }) {
  // data: [{label, value}]
  const max = Math.max(target || 0, ...data.map((d) => d.value), 1)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height, position: 'relative' }}>
      {target ? <div style={{ position: 'absolute', left: 0, right: 0, bottom: `${(target / max) * (height - 18) + 18}px`, borderTop: '1px dashed var(--muted)', opacity: 0.5 }} /> : null}
      {data.map((d, i) => (
        <div key={i} style={{ flex: 1, textAlign: 'center' }}>
          <div style={{
            height: `${(d.value / max) * (height - 18)}px`, minHeight: d.value ? 4 : 0, borderRadius: 6,
            background: d.dim ? 'var(--muted)' : target && d.value > target * 1.05 ? 'var(--fat)' : 'var(--accent)', opacity: d.value ? (d.dim ? 0.35 : 1) : 0.2,
          }} />
          <div className="small muted" style={{ marginTop: 4, fontSize: 11 }}>{d.label}</div>
        </div>
      ))}
    </div>
  )
}

export const Icons = { today: House, food: Utensils, train: Dumbbell, progress: TrendingUp, habits: Grid3x3, study: GraduationCap }
