import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { AlertTriangle, ArrowDownAZ, ArrowRight, ArrowUpDown, CheckCircle2, ChevronDown, CircleAlert, Filter, RotateCcw, Search, Users, X } from 'lucide-react'
import type { ManagementIssue } from '../services/management'
import { managementIndicators } from '../services/managementIndicators'

type TeamEntry = [string, string]
type SortField = 'default' | 'name' | 'stories' | 'scenarios' | 'execution' | 'approval' | 'automation' | 'defects' | 'failed' | 'attention' | 'unavailable'
type SortDirection = 'asc' | 'desc'
type ExecutionFilter = 'none' | 'partial' | 'complete' | 'unavailable'
type ApprovalFilter = 'failed' | 'without-failures' | 'complete' | 'not-executed' | 'unavailable'
type AutomationFilter = 'none' | 'with' | 'complete' | 'unavailable'
type AttentionFilter = 'with' | 'without' | 'unavailable'
type Filters = {
  teams: string[] | null
  execution: ExecutionFilter[]
  approval: ApprovalFilter[]
  automation: AutomationFilter[]
  attention: AttentionFilter[]
}

type Props = {
  teams: TeamEntry[]
  items: ManagementIssue[]
  onSelectTeam: (id: string) => void
}

const emptyFilters = (): Filters => ({
  teams: null,
  execution: [],
  approval: [],
  automation: [],
  attention: [],
})

const format = (value: number) => value.toLocaleString('pt-BR')
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
const matchesAny = <T extends string>(selected: T[], predicates: Record<T, boolean>) => selected.length === 0 || selected.some(value => predicates[value])

const indicatorOptions = {
  execution: [['none', 'Sem execução'], ['partial', 'Parcial'], ['complete', 'Completa'], ['unavailable', 'Indisponível']] as [ExecutionFilter, string][],
  approval: [['failed', 'Com falhas'], ['without-failures', 'Sem falhas, com execução'], ['complete', '100%'], ['not-executed', 'Sem testes executados'], ['unavailable', 'Indisponível']] as [ApprovalFilter, string][],
  automation: [['none', 'Sem automação'], ['with', 'Com automação'], ['complete', 'Completa'], ['unavailable', 'Indisponível']] as [AutomationFilter, string][],
  attention: [['with', 'Com atenção'], ['without', 'Sem atenção'], ['unavailable', 'Indisponível']] as [AttentionFilter, string][],
}

function attentionFor(row: ReturnType<typeof managementIndicators>) {
  if (!row.available) return { id: 'unavailable', label: 'Resultados indisponíveis', tone: 'muted' }
  if (row.problems.length > 0) return { id: 'unavailable', label: 'Dados de teste incompletos', tone: 'muted' }
  if (!row.counts.total) return row.linkedScenarios > 0
    ? { id: 'attention', label: 'Execução não informada', tone: 'warning' }
    : { id: 'unavailable', label: 'Sem cenários identificados', tone: 'muted' }
  if (row.counts.failed > 0) return { id: 'attention', label: `${format(row.counts.failed)} cenário${row.counts.failed === 1 ? '' : 's'} falhado${row.counts.failed === 1 ? '' : 's'}`, tone: 'danger' }
  if ((row.execution ?? 0) === 0) return { id: 'attention', label: 'Cenários sem execução', tone: 'warning' }
  return { id: 'healthy', label: 'Nenhum cenário falhado', tone: 'success' }
}

function MetricCell({ value, detail, color }: { value: number | null; detail: string; color: string }) {
  return <div className="qh-team-comparison-metric" style={{ '--metric-color': color } as CSSProperties}>
    <strong>{percent(value)}</strong>
    <span><i style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} /></span>
    <small>{detail}</small>
  </div>
}

export default function ComparacaoTimesGerencial({ teams, items, onSelectTeam }: Props) {
  const cardRef = useRef<HTMLElement>(null)
  const [openMenu, setOpenMenu] = useState<'filters' | 'sort' | null>(null)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [draft, setDraft] = useState<Filters>(emptyFilters)
  const [sortField, setSortField] = useState<SortField>('default')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      const card = cardRef.current
      const target = event.target as Node | null
      if (!card || !target) return

      const element = target instanceof Element ? target : target.parentElement
      const clickedIndicator = element?.closest('.qh-team-indicator-select')

      card.querySelectorAll<HTMLDetailsElement>('.qh-team-indicator-select[open]').forEach(details => {
        if (details !== clickedIndicator) details.removeAttribute('open')
      })

      if (!card.contains(target) || !element?.closest('.qh-team-comparison-popover')) {
        setOpenMenu(null)
      }
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [])

  const rows = useMemo(() => teams.map(([id, name]) => {
    const indicators = managementIndicators(items.filter(item => item.team_id === id))
    return { id, name, indicators, attention: attentionFor(indicators) }
  }), [teams, items])

  const filtered = useMemo(() => rows.filter(row => {
    const d = row.indicators
    if (!row.name.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR'))) return false
    if (filters.teams !== null && !filters.teams.includes(row.id)) return false
    if (!matchesAny(filters.execution, { unavailable: d.execution === null, none: d.execution === 0, partial: d.execution !== null && d.execution > 0 && d.execution < 100, complete: d.execution === 100 })) return false
    if (!matchesAny(filters.approval, { unavailable: d.approval === null, failed: d.counts.failed > 0, 'without-failures': d.counts.passed + d.counts.failed > 0 && d.counts.failed === 0, complete: d.approval === 100, 'not-executed': d.counts.passed + d.counts.failed === 0 })) return false
    if (!matchesAny(filters.automation, { unavailable: d.automation === null, none: d.automation === 0, with: d.automation !== null && d.automation > 0, complete: d.automation === 100 })) return false
    if (!matchesAny(filters.attention, { with: row.attention.id === 'attention', without: row.attention.id === 'healthy', unavailable: row.attention.id === 'unavailable' })) return false
    return true
  }).sort((a, b) => {
    if (sortField === 'default') return rows.indexOf(a) - rows.indexOf(b)
    const av = sortField === 'name' ? a.name : sortField === 'stories' ? a.indicators.stories : sortField === 'scenarios' ? a.indicators.scenarioCount : sortField === 'execution' ? a.indicators.execution : sortField === 'approval' ? a.indicators.approval : sortField === 'automation' ? a.indicators.automation : sortField === 'defects' ? a.indicators.bugs.length : sortField === 'failed' ? a.indicators.counts.failed : sortField === 'attention' ? (a.attention.id === 'attention' ? 1 : 0) : (a.attention.id === 'unavailable' ? 1 : 0)
    const bv = sortField === 'name' ? b.name : sortField === 'stories' ? b.indicators.stories : sortField === 'scenarios' ? b.indicators.scenarioCount : sortField === 'execution' ? b.indicators.execution : sortField === 'approval' ? b.indicators.approval : sortField === 'automation' ? b.indicators.automation : sortField === 'defects' ? b.indicators.bugs.length : sortField === 'failed' ? b.indicators.counts.failed : sortField === 'attention' ? (b.attention.id === 'attention' ? 1 : 0) : (b.attention.id === 'unavailable' ? 1 : 0)
    if (sortField === 'name') return (String(av).localeCompare(String(bv), 'pt-BR')) * (sortDirection === 'asc' ? 1 : -1)
    if (av === null && bv === null) return 0
    if (av === null) return 1
    if (bv === null) return -1
    return (Number(av) - Number(bv)) * (sortDirection === 'asc' ? 1 : -1)
  }), [rows, query, filters, sortField, sortDirection])

  const filteredIds = new Set(filtered.map(row => row.id))
  const total = managementIndicators(items.filter(item => filteredIds.has(item.team_id)))
  const activeFilters = (filters.teams !== null ? 1 : 0) + [filters.execution, filters.approval, filters.automation, filters.attention].filter(value => value.length > 0).length
  const clearFilters = () => { const clean = emptyFilters(); setFilters(clean); setDraft(clean); setQuery('') }
  const chooseSort = (field: SortField, direction: SortDirection) => { setSortField(field); setSortDirection(direction); setOpenMenu(null) }
  const toggleHeaderSort = (field: SortField) => { setSortDirection(sortField === field && sortDirection === 'asc' ? 'desc' : 'asc'); setSortField(field) }
  const resetSort = () => { setSortField('default'); setSortDirection('asc'); setOpenMenu(null) }
  const sortLabel = sortField === 'default' ? 'Ordenar' : sortField === 'name' ? 'Nome' : sortField === 'stories' ? 'Histórias' : sortField === 'scenarios' ? 'Cenários' : sortField === 'execution' ? 'Execução' : sortField === 'approval' ? 'Aprovação' : sortField === 'automation' ? 'Automação' : sortField === 'defects' ? 'Defeitos' : sortField === 'failed' ? 'Falhas' : sortField === 'attention' ? 'Atenções' : 'Indisponíveis'

  const indicatorSelector = <K extends keyof Pick<Filters, 'execution' | 'approval' | 'automation' | 'attention'>>(label: string, key: K) => {
    const selected = draft[key] as string[]
    const options = indicatorOptions[key] as [string, string][]
    return <details className="qh-team-indicator-select">
      <summary><span><strong>{label}</strong><small>{selected.length === 0 ? 'Todos' : `${selected.length} selecionado${selected.length === 1 ? '' : 's'}`}</small></span><ChevronDown size={14} /></summary>
      <div>{options.map(([value, optionLabel]) => <label key={value}><input type="checkbox" checked={selected.includes(value)} onChange={() => setDraft(current => ({ ...current, [key]: selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value] }))} />{optionLabel}</label>)}</div>
    </details>
  }

  const renderRow = (row: typeof rows[number]) => {
    const d = row.indicators
    const AttentionIcon = row.attention.tone === 'success' ? CheckCircle2 : row.attention.tone === 'danger' ? AlertTriangle : CircleAlert
    return <tr key={row.id}>
      <td><button type="button" onClick={() => onSelectTeam(row.id)} title={row.name}><span>{row.name}</span><ArrowRight size={13} /></button></td>
      <td>{format(d.stories)}</td>
      <td>{d.scenarioCount === null ? '—' : format(d.scenarioCount)}</td>
      <td><MetricCell value={d.execution} color="#3da2ff" detail={d.execution === null ? 'Resultados indisponíveis' : `${format(d.counts.passed + d.counts.failed)} de ${format(d.counts.total)}`} /></td>
      <td><MetricCell value={d.approval} color="#25c997" detail={d.approval === null ? (d.available ? 'Sem testes executados' : 'Resultados indisponíveis') : `${format(d.counts.passed)} de ${format(d.counts.passed + d.counts.failed)}`} /></td>
      <td><MetricCell value={d.automation} color="#9a6df2" detail={d.automation === null ? 'Resultados indisponíveis' : `${format(d.counts.automated)} de ${format(d.automationBase)}`} /></td>
      <td>{format(d.bugs.length)}</td>
      <td><span className={`qh-team-comparison-attention is-${row.attention.tone}`}><AttentionIcon size={13} />{row.attention.label}</span></td>
    </tr>
  }

  return <section ref={cardRef} className="qh-v3-card qh-team-comparison-card">
    <header className="qh-team-comparison-header">
      <span className="qh-team-comparison-icon"><Users size={18} /></span>
      <div><h3>Comparação dos times</h3><p>Desempenho e qualidade por equipe</p></div>
      <strong>{format(teams.length)} times</strong>
    </header>
    <div className="qh-team-comparison-toolbar">
      <label className="qh-team-comparison-search"><Search size={15} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar time..." aria-label="Buscar time" />{query && <button type="button" onClick={() => setQuery('')} aria-label="Limpar busca"><X size={13} /></button>}</label>
      <details className="qh-team-comparison-popover" open={openMenu === 'filters'}><summary onClick={event => { event.preventDefault(); setOpenMenu(current => current === 'filters' ? null : 'filters') }}><Filter size={14} />Filtros{activeFilters > 0 && <b>{activeFilters}</b>}</summary>
        <div className="qh-team-comparison-filter-panel">
          <header><strong>Filtros avançados</strong><button type="button" onClick={() => setOpenMenu(null)} aria-label="Fechar filtros"><X size={15} /></button></header>
          <div className="qh-team-comparison-filter-grid">
            <fieldset><legend>Times</legend><div className="qh-team-filter-actions"><button type="button" onClick={() => setDraft(value => ({ ...value, teams: teams.map(([id]) => id) }))}>Selecionar todos</button><button type="button" onClick={() => setDraft(value => ({ ...value, teams: [] }))}>Limpar</button></div><div className="qh-team-filter-list">{teams.map(([id, name]) => <label key={id}><input type="checkbox" checked={draft.teams === null || draft.teams.includes(id)} onChange={() => setDraft(value => { const selected = value.teams ?? teams.map(([teamId]) => teamId); return { ...value, teams: selected.includes(id) ? selected.filter(teamId => teamId !== id) : [...selected, id] } })} />{name}</label>)}</div></fieldset>
            <fieldset><legend>Indicadores</legend><div className="qh-team-indicator-grid">{indicatorSelector('Execução', 'execution')}{indicatorSelector('Aprovação', 'approval')}{indicatorSelector('Automação', 'automation')}{indicatorSelector('Ponto de atenção', 'attention')}</div></fieldset>
          </div>
          <footer><button type="button" onClick={() => { const clean = emptyFilters(); setDraft(clean); setFilters(clean) }}>Limpar filtros</button><button type="button" className="is-primary" onClick={() => { setFilters(draft); setOpenMenu(null) }}>Aplicar filtros</button></footer>
        </div>
      </details>
      <details className="qh-team-comparison-popover is-sort" open={openMenu === 'sort'}><summary onClick={event => { event.preventDefault(); setOpenMenu(current => current === 'sort' ? null : 'sort') }}><ArrowDownAZ size={14} />{sortLabel}</summary><div className="qh-team-comparison-sort-panel"><button type="button" className="qh-team-sort-reset" disabled={sortField === 'default'} onClick={resetSort}><RotateCcw size={13} />Restaurar ordem padrão</button>{([['name', 'Nome'], ['stories', 'Histórias'], ['scenarios', 'Cenários'], ['execution', 'Execução'], ['approval', 'Aprovação'], ['automation', 'Automação'], ['defects', 'Defeitos'], ['failed', 'Cenários falhados'], ['attention', 'Atenções primeiro'], ['unavailable', 'Indisponíveis primeiro']] as [SortField, string][]).map(([field, label]) => <div key={field}><span>{label}</span><button type="button" onClick={() => chooseSort(field, 'asc')}>↑</button><button type="button" onClick={() => chooseSort(field, 'desc')}>↓</button></div>)}</div></details>
      {activeFilters > 0 && <button type="button" className="qh-team-comparison-clear" onClick={clearFilters}><X size={13} />Limpar filtros</button>}
      <span className="qh-team-comparison-found">{format(filtered.length)} de {format(teams.length)} times</span>
    </div>
    {activeFilters > 0 && <div className="qh-team-comparison-chips"><span>{activeFilters} filtro{activeFilters === 1 ? '' : 's'} ativo{activeFilters === 1 ? '' : 's'}</span><button type="button" onClick={clearFilters}>Remover todos<X size={12} /></button></div>}
    <div className="qh-team-comparison-table" role="region" aria-label="Comparação dos times">
      <table><thead><tr><th><button type="button" onClick={() => toggleHeaderSort('name')}>Time<ArrowUpDown size={12} /></button></th><th><button type="button" onClick={() => toggleHeaderSort('stories')}>Histórias<ArrowUpDown size={12} /></button></th><th><button type="button" onClick={() => toggleHeaderSort('scenarios')}>Cenários<ArrowUpDown size={12} /></button></th><th><button type="button" onClick={() => toggleHeaderSort('execution')}>Execução<ArrowUpDown size={12} /></button></th><th><button type="button" onClick={() => toggleHeaderSort('approval')}>Aprovação<ArrowUpDown size={12} /></button></th><th><button type="button" onClick={() => toggleHeaderSort('automation')}>Automação<ArrowUpDown size={12} /></button></th><th><button type="button" onClick={() => toggleHeaderSort('defects')}>Defeitos<ArrowUpDown size={12} /></button></th><th>Ponto de atenção</th></tr></thead><tbody>{filtered.length > 0 ? filtered.map(renderRow) : <tr><td colSpan={8} className="qh-team-comparison-empty">Nenhum time corresponde aos filtros selecionados.</td></tr>}</tbody></table>
    </div>
    <div className="qh-team-comparison-total">
      <div><span>{activeFilters > 0 || query ? 'Total filtrado' : 'Total consolidado'}</span><strong>{format(total.stories)} histórias · {total.scenarioCount === null ? '—' : format(total.scenarioCount)} cenários</strong></div>
      <MetricCell value={total.execution} color="#3da2ff" detail={total.execution === null ? 'Resultados indisponíveis' : `${format(total.counts.passed + total.counts.failed)} de ${format(total.counts.total)}`} />
      <MetricCell value={total.approval} color="#25c997" detail={total.approval === null ? 'Sem testes executados' : `${format(total.counts.passed)} de ${format(total.counts.passed + total.counts.failed)}`} />
      <MetricCell value={total.automation} color="#9a6df2" detail={total.automation === null ? 'Resultados indisponíveis' : `${format(total.counts.automated)} de ${format(total.automationBase)}`} />
      <div className="qh-team-comparison-total-footer"><span>{format(total.bugs.length)} defeitos associados</span>{total.counts.failed > 0 && <strong><AlertTriangle size={13} />{format(total.counts.failed)} cenários falhados</strong>}</div>
    </div>
    <footer className="qh-team-comparison-caption"><span>Percentuais calculados a partir dos totais</span><span>{format(Math.min(filtered.length, 10))} de {format(filtered.length)} times na área visível</span></footer>
  </section>
}
