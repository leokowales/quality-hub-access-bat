import type { LucideIcon } from 'lucide-react'
import { Crosshair, Info } from 'lucide-react'

export type EscopoGerencialItem = {
  Icon: LucideIcon
  label: string
  count: number | string
  target: string
}

type Props = {
  title: string
  items: EscopoGerencialItem[]
  infoLabel: string
  info: string
  onSelect: (target: string) => void
}

const format = (value: number) => value.toLocaleString('pt-BR')

export default function EscopoGerencial({ title, items, infoLabel, info, onSelect }: Props) {
  return <section className="qh-v3-card qh-management-cockpit-scope" aria-label={title}>
    <div className="qh-management-cockpit-scope-heading">
      <span className="qh-management-cockpit-scope-mark" aria-hidden="true"><Crosshair size={18} strokeWidth={1.8} /></span>
      <h3>{title}</h3>
      <span className="qh-management-cockpit-scope-info" tabIndex={0} aria-label={infoLabel}>
        <Info size={15} aria-hidden="true" />
        <span role="tooltip" className="qh-management-cockpit-scope-panel"><span className="qh-management-cockpit-scope-note">{info}</span></span>
      </span>
    </div>
    {items.map(({ Icon, label, count, target }) => <button type="button" key={label} onClick={() => onSelect(target)}>
      <Icon size={21} />
      <span><strong>{typeof count === 'number' ? format(count) : count}</strong><small>{label}</small></span>
    </button>)}
  </section>
}
