import { useEffect, useState, useMemo } from 'react'
import {
  BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts'

// ── Colours ────────────────────────────────────────────────────────────────
const C = {
  blue: '#378ADD',
  darkBlue: '#0C447C',
  teal: '#1D9E75',
  amber: '#EF9F27',
  bg: '#f0f4f8',
  card: '#ffffff',
  text: '#1a2a3a',
  muted: '#6b7c93',
}

// ── Helpers ────────────────────────────────────────────────────────────────
function formatPace(seconds) {
  if (!seconds || seconds <= 0) return '—'
  const m = Math.floor(seconds / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return `${m}:${s} /km`
}

function formatDuration(min) {
  if (!min) return '—'
  const total = Math.round(min)
  if (total >= 60) {
    const h = Math.floor(total / 60)
    const m = total % 60
    return m > 0 ? `${h}h ${m}m` : `${h}h`
  }
  return `${total}m`
}

function isoWeek(dateStr) {
  const d = new Date(dateStr)
  const jan1 = new Date(d.getFullYear(), 0, 1)
  const week = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7)
  return `${d.getFullYear()}-S${String(week).padStart(2, '0')}`
}

function isoMonth(dateStr) {
  const d = new Date(dateStr)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function filterByPeriod(activities, period) {
  if (period === 'todo') return activities
  const now = new Date()
  const months = period === '3m' ? 3 : 24
  const cutoff = new Date(now.getFullYear(), now.getMonth() - months, now.getDate())
  return activities.filter(a => new Date(a.date) >= cutoff)
}

function groupBy(activities, period) {
  const byWeek = period === '3m'
  const groups = {}
  for (const a of activities) {
    const key = byWeek ? isoWeek(a.date) : isoMonth(a.date)
    if (!groups[key]) groups[key] = []
    groups[key].push(a)
  }
  return Object.entries(groups)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, acts]) => {
      const totalKm = acts.reduce((s, a) => s + a.distance_km, 0)
      const paces = acts.filter(a => a.pace_seconds > 0).map(a => a.pace_seconds)
      const hrs = acts.filter(a => a.avg_hr).map(a => a.avg_hr)
      return {
        label,
        km: Math.round(totalKm * 10) / 10,
        pace: paces.length ? Math.round(paces.reduce((s, p) => s + p, 0) / paces.length) : null,
        hr: hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : null,
        runs: acts.length,
      }
    })
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Sidebar({ page, setPage, authStatus, onConnectClick }) {
  return (
    <div style={{
      width: 200,
      minHeight: '100vh',
      background: C.darkBlue,
      display: 'flex',
      flexDirection: 'column',
      padding: '28px 0',
      flexShrink: 0,
    }}>
      <div style={{ padding: '0 24px 32px', color: '#fff', fontWeight: 700, fontSize: 18 }}>
        🏃 Garmin Hub
      </div>
      <NavItem
        label="Running Hub"
        active={page === 'running'}
        onClick={() => setPage('running')}
      />
      <div style={{ flex: 1 }} />
      {/* Auth status + connect button at bottom of sidebar */}
      <div style={{ padding: '0 16px 8px' }}>
        {authStatus?.authenticated ? (
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', padding: '8px 8px', lineHeight: 1.4 }}>
            <span style={{ display: 'block', color: 'rgba(255,255,255,0.35)', marginBottom: 2 }}>Conectado como</span>
            {authStatus.username}
          </div>
        ) : (
          <button
            onClick={onConnectClick}
            style={{
              width: '100%',
              padding: '10px 0',
              background: C.blue,
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              fontFamily: 'inherit',
              cursor: 'pointer',
            }}
          >
            Conectar Garmin
          </button>
        )}
      </div>
    </div>
  )
}

function LoginModal({ onClose, onSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const submit = (e) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d.detail || 'Error al iniciar sesión')
        onSuccess(d.username)
      })
      .catch(e => { setError(e.message); setLoading(false) })
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#fff',
          borderRadius: 16,
          padding: '32px 36px',
          width: 360,
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 18, color: C.text, marginBottom: 6 }}>
          Conectar Garmin
        </div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 24 }}>
          Las credenciales se usan solo para obtener el token OAuth y no se almacenan.
        </div>
        <form onSubmit={submit}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6 }}>
            Email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            style={{
              width: '100%', padding: '9px 12px', borderRadius: 8,
              border: '1px solid #d0d9e4', fontSize: 14, fontFamily: 'inherit',
              marginBottom: 16, outline: 'none', boxSizing: 'border-box',
            }}
          />
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6 }}>
            Contraseña
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
            style={{
              width: '100%', padding: '9px 12px', borderRadius: 8,
              border: '1px solid #d0d9e4', fontSize: 14, fontFamily: 'inherit',
              marginBottom: error ? 12 : 24, outline: 'none', boxSizing: 'border-box',
            }}
          />
          {error && (
            <div style={{ fontSize: 13, color: '#c0392b', background: '#fff0f0', borderRadius: 8, padding: '8px 12px', marginBottom: 16 }}>
              {error}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 1, padding: '10px 0', borderRadius: 8,
                border: '1px solid #d0d9e4', background: '#fff',
                fontSize: 14, fontWeight: 500, fontFamily: 'inherit', cursor: 'pointer', color: C.muted,
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{
                flex: 1, padding: '10px 0', borderRadius: 8,
                border: 'none', background: loading ? '#aac5e8' : C.darkBlue,
                fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: loading ? 'default' : 'pointer', color: '#fff',
              }}
            >
              {loading ? 'Conectando…' : 'Conectar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function NavItem({ label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        padding: '12px 24px',
        background: active ? 'rgba(255,255,255,0.15)' : 'transparent',
        border: 'none',
        borderLeft: active ? `3px solid ${C.blue}` : '3px solid transparent',
        color: active ? '#fff' : 'rgba(255,255,255,0.65)',
        fontSize: 15,
        fontFamily: 'inherit',
        fontWeight: active ? 600 : 400,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
}

function KpiCard({ label, value, color }) {
  return (
    <div style={{
      background: C.card,
      borderRadius: 16,
      padding: '20px 24px',
      flex: 1,
      minWidth: 0,
      boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
    }}>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 8, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {label}
      </div>
      <div style={{ fontSize: 26, fontWeight: 700, color: color || C.text }}>
        {value}
      </div>
    </div>
  )
}

function ChartCard({ title, children }) {
  return (
    <div style={{
      background: C.card,
      borderRadius: 16,
      padding: '24px',
      boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
      marginBottom: 24,
    }}>
      <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 20, color: C.text }}>
        {title}
      </div>
      {children}
    </div>
  )
}

const PaceTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13 }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ color: p.color }}>
          {p.name}: {formatPace(p.value)}
        </div>
      ))}
    </div>
  )
}

function ChartsTab({ grouped, period }) {
  const xLabel = period === '3m' ? 'Semana' : 'Mes'

  return (
    <div>
      <ChartCard title={`Kilómetros por ${xLabel.toLowerCase()}`}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={grouped} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} unit=" km" />
            <Tooltip formatter={v => [`${v} km`, 'Kilómetros']} />
            <Bar dataKey="km" fill={C.blue} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title={`Evolución del ritmo por ${xLabel.toLowerCase()}`}>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={grouped} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis
              reversed
              tick={{ fontSize: 11 }}
              tickFormatter={v => formatPace(v).replace(' /km', '')}
              domain={['auto', 'auto']}
            />
            <Tooltip content={<PaceTooltip />} />
            <Line
              type="monotone"
              dataKey="pace"
              name="Ritmo"
              stroke={C.teal}
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title={`Frecuencia cardíaca media por ${xLabel.toLowerCase()}`}>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={grouped} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} unit=" bpm" />
            <Tooltip formatter={v => [`${v} bpm`, 'FC media']} />
            <ReferenceLine y={150} stroke={C.amber} strokeDasharray="4 4" label={{ value: '150 bpm', position: 'insideTopRight', fontSize: 11, fill: C.amber }} />
            <Line
              type="monotone"
              dataKey="hr"
              name="FC media"
              stroke={C.amber}
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title={`Número de carreras por ${xLabel.toLowerCase()}`}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={grouped} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip formatter={v => [v, 'Carreras']} />
            <Bar dataKey="runs" fill={C.darkBlue} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  )
}

function ActivitiesTab({ activities }) {
  const thStyle = {
    padding: '12px 16px',
    textAlign: 'left',
    fontSize: 12,
    fontWeight: 600,
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    borderBottom: '1px solid #e2e8f0',
    whiteSpace: 'nowrap',
  }
  const tdStyle = {
    padding: '12px 16px',
    fontSize: 14,
    borderBottom: '1px solid #f0f4f8',
    color: C.text,
  }

  return (
    <div style={{ background: C.card, borderRadius: 16, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 600 }}>
          <thead>
            <tr style={{ background: '#fafbfc' }}>
              <th style={thStyle}>Actividad</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Distancia</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Duración</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ritmo</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>FC media</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Calorías</th>
            </tr>
          </thead>
          <tbody>
            {activities.map((a, i) => (
              <tr key={a.id || i} style={{ background: i % 2 === 0 ? '#fff' : '#fafbfc' }}>
                <td style={tdStyle}>
                  <div style={{ fontWeight: 500 }}>{a.name || 'Carrera'}</div>
                  <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                    {a.date ? new Date(a.date).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                  </div>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, color: C.blue }}>{a.distance_km} km</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{formatDuration(a.duration_min)}</td>
                <td style={{ ...tdStyle, textAlign: 'right', fontFamily: 'monospace' }}>{formatPace(a.pace_seconds)}</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{a.avg_hr ? `${a.avg_hr} bpm` : '—'}</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{a.calories ? `${a.calories} kcal` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Main App ───────────────────────────────────────────────────────────────
export default function App() {
  const [page, setPage] = useState('running')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [period, setPeriod] = useState('3m')
  const [tab, setTab] = useState('charts')
  const [isDemo, setIsDemo] = useState(false)
  const [authStatus, setAuthStatus] = useState(null)
  const [showLoginModal, setShowLoginModal] = useState(false)

  const loadData = (endpoint) => {
    setLoading(true)
    setError(null)
    setData(null)
    fetch(endpoint)
      .then(r => {
        if (!r.ok) return r.json().then(e => { throw new Error(e.detail || `Error ${r.status}`) })
        return r.json()
      })
      .then(d => {
        setIsDemo(!!d.is_demo)
        setData(d)
        setLoading(false)
      })
      .catch(e => { setError(e.message); setLoading(false) })
  }

  const refreshAuthStatus = () =>
    fetch('/api/auth-status')
      .then(r => r.json())
      .then(setAuthStatus)
      .catch(() => setAuthStatus({ authenticated: false, username: null }))

  useEffect(() => {
    refreshAuthStatus().then(() => loadData('/api/running'))
  }, [])

  const filteredActivities = useMemo(() => {
    if (!data) return []
    return filterByPeriod(data.activities, period)
  }, [data, period])

  const kpis = useMemo(() => {
    if (!filteredActivities.length) return { runs: 0, totalKm: 0, avgKm: 0, avgPace: 0, bestPace: 0, avgHr: 0 }
    const totalKm = filteredActivities.reduce((s, a) => s + a.distance_km, 0)
    const paces = filteredActivities.filter(a => a.pace_seconds > 0).map(a => a.pace_seconds)
    const hrs = filteredActivities.filter(a => a.avg_hr).map(a => a.avg_hr)
    return {
      runs: filteredActivities.length,
      totalKm: Math.round(totalKm * 10) / 10,
      avgKm: Math.round(totalKm / filteredActivities.length * 10) / 10,
      avgPace: paces.length ? Math.round(paces.reduce((s, p) => s + p, 0) / paces.length) : 0,
      bestPace: paces.length ? Math.min(...paces) : 0,
      avgHr: hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : 0,
    }
  }, [filteredActivities])

  const grouped = useMemo(() => groupBy(filteredActivities, period), [filteredActivities, period])

  const periodBtnStyle = (p) => ({
    padding: '7px 18px',
    borderRadius: 8,
    border: 'none',
    fontFamily: 'inherit',
    fontSize: 14,
    fontWeight: 500,
    cursor: 'pointer',
    background: period === p ? C.darkBlue : '#e8eef4',
    color: period === p ? '#fff' : C.muted,
    transition: 'all 0.15s',
  })

  const tabBtnStyle = (t) => ({
    padding: '10px 20px',
    borderRadius: '8px 8px 0 0',
    border: 'none',
    borderBottom: tab === t ? `3px solid ${C.blue}` : '3px solid transparent',
    fontFamily: 'inherit',
    fontSize: 15,
    fontWeight: tab === t ? 600 : 400,
    cursor: 'pointer',
    background: 'transparent',
    color: tab === t ? C.blue : C.muted,
  })

  const handleLoginSuccess = (username) => {
    setAuthStatus({ authenticated: true, username })
    setShowLoginModal(false)
    loadData('/api/running')
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', fontFamily: "'DM Sans', sans-serif" }}>
      <Sidebar
        page={page}
        setPage={setPage}
        authStatus={authStatus}
        onConnectClick={() => setShowLoginModal(true)}
      />
      {showLoginModal && (
        <LoginModal
          onClose={() => setShowLoginModal(false)}
          onSuccess={handleLoginSuccess}
        />
      )}

      <div style={{ flex: 1, padding: '32px 36px', overflow: 'auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 700, color: C.text }}>Running Hub</h1>
              {data && (
                <p style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>
                  {data.total_runs} carreras en total
                </p>
              )}
            </div>
            {isDemo && (
              <span style={{
                background: C.amber,
                color: '#fff',
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 20,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                alignSelf: 'flex-start',
                marginTop: 4,
              }}>
                Demo
              </span>
            )}
          </div>

          {/* Period selector */}
          <div style={{ display: 'flex', gap: 8 }}>
            {[['3m', '3 meses'], ['24m', '24 meses'], ['todo', 'Todo']].map(([p, label]) => (
              <button key={p} style={periodBtnStyle(p)} onClick={() => setPeriod(p)}>{label}</button>
            ))}
          </div>
        </div>

        {/* Loading */}
        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300, fontSize: 18, color: C.muted }}>
            <div>
              <div style={{ textAlign: 'center', marginBottom: 12, fontSize: 32 }}>⏳</div>
              Conectando con Garmin…
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div style={{ background: '#fff0f0', border: '1px solid #ffcccc', borderRadius: 16, padding: '20px 24px', color: '#c0392b', maxWidth: 600 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Error al cargar datos</div>
            <div style={{ fontSize: 14, marginBottom: 16 }}>{error}</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {!authStatus?.authenticated && (
                <button
                  onClick={() => setShowLoginModal(true)}
                  style={{
                    background: C.darkBlue, color: '#fff', border: 'none',
                    borderRadius: 8, padding: '8px 20px', fontSize: 14,
                    fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
                  }}
                >
                  Conectar Garmin
                </button>
              )}
              <button
                onClick={() => loadData('/api/demo')}
                style={{
                  background: C.amber, color: '#fff', border: 'none',
                  borderRadius: 8, padding: '8px 20px', fontSize: 14,
                  fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
                }}
              >
                Cargar datos de ejemplo
              </button>
            </div>
          </div>
        )}

        {/* Dashboard */}
        {!loading && !error && data && (
          <>
            {/* KPI row */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 28, flexWrap: 'wrap' }}>
              <KpiCard label="Total km" value={`${kpis.totalKm} km`} color={C.blue} />
              <KpiCard label="Km por carrera" value={`${kpis.avgKm} km`} color={C.teal} />
              <KpiCard label="Ritmo medio" value={formatPace(kpis.avgPace)} color={C.darkBlue} />
              <KpiCard label="Mejor ritmo" value={formatPace(kpis.bestPace)} color={C.amber} />
              <KpiCard label="FC media" value={kpis.avgHr ? `${kpis.avgHr} bpm` : '—'} color={C.text} />
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid #e2e8f0', marginBottom: 24 }}>
              <button style={tabBtnStyle('charts')} onClick={() => setTab('charts')}>
                Gráficos de evolución
              </button>
              <button style={tabBtnStyle('list')} onClick={() => setTab('list')}>
                Lista de actividades
              </button>
            </div>

            {tab === 'charts' && (
              filteredActivities.length === 0
                ? <p style={{ color: C.muted }}>No hay actividades en este período.</p>
                : <ChartsTab grouped={grouped} period={period} />
            )}
            {tab === 'list' && (
              filteredActivities.length === 0
                ? <p style={{ color: C.muted }}>No hay actividades en este período.</p>
                : <ActivitiesTab activities={filteredActivities} />
            )}
          </>
        )}
      </div>
    </div>
  )
}
