import { Home } from 'lucide-react'

function Metric({ icon: Icon, label, value, tone, detail }: {
  icon: typeof Home
  label: string
  value: string
  tone: string
  detail: string
}) {
  return (
    <article className="metric-card">
      <span className={`metric-icon ${tone}`}><Icon size={20} /></span>
      <div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div>
    </article>
  )
}

export default Metric
