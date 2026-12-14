import AtencoesDefeitosGerenciais from './AtencoesDefeitosGerenciais'
import DetalhesJiraGerencial from './DetalhesJiraGerencial'
import { managementDefectAttention } from '../services/managementDefectAttention'
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Info, Bug, Layers3 } from 'lucide-react'
import type { ManagementDetail, ManagementIssue } from '../services/management'
import { managementIndicators, managementRole } from '../services/managementIndicators'
import { managementNeighbours } from '../services/managementHierarchy'
import { managementSla } from '../services/managementSla'
import { formatarTempoUtil } from '../services/calculoSla'
import { corStatusDefeito, corSeveridade, destaqueDefeitos } from '../services/rotDefectAnalysis'
import '../styles/pages/DefeitosGerenciais.css'

type FilterOption = { value: string; label: string }
function DefectMultiSelect({ label, options, selected, onChange }: { label: string; options: FilterOption[]; selected: string[] | null; onChange: (values: string[] | null) => void }) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const selectedValues = selected ?? options.map(option => option.value)
  const allLabel = label === 'Status' ? 'Todos os status' : label === 'Time' ? 'Todos os times' : 'Todos'
  const selectedLabel = selectedValues.length === options.length ? allLabel : selectedValues.length === 0 ? 'Nenhum selecionado' : selectedValues.length === 1 ? options.find(option => option.value === selectedValues[0])?.label || '1 selecionado' : `${selectedValues.length} selecionados`
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const details = detailsRef.current
      if (details?.open && !details.contains(event.target as Node)) details.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  function toggle(value: string) { onChange(selectedValues.includes(value) ? selectedValues.filter(item => item !== value) : [...selectedValues, value]) }
  return <div className="qh-manager-multi-filter"><span>{label}</span><details ref={detailsRef}><summary>{selectedLabel}</summary><div className="qh-manager-team-options" onWheel={event => event.stopPropagation()}><div className="qh-manager-team-bulk-actions"><button type="button" onClick={() => onChange(options.map(option => option.value))}>Selecionar todos</button><button type="button" onClick={() => onChange([])}>Desmarcar todos</button></div><div className="qh-manager-team-list">{options.map(option => <label key={option.value}><input type="checkbox" checked={selectedValues.includes(option.value)} onChange={() => toggle(option.value)} />{option.label}</label>)}</div></div></details></div>
}

export default function DefeitosGerenciais({ detail, items, initialAttention = '' }: { detail: ManagementDetail; items: ManagementIssue[]; initialAttention?: string }) {
  const [statusesSelected, setStatusesSelected] = useState<string[] | null>(null)
  const [defectTeamsSelected, setDefectTeamsSelected] = useState<string[] | null>(null)
  const [slasSelected, setSlasSelected] = useState<string[] | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<ManagementIssue | null>(null)
  const [attentionId, setAttentionId] = useState(initialAttention)
  const [dimension, setDimension] = useState('status')
  const [pagination, setPagination] = useState({ filter: '', page: 1 })
  const d = managementIndicators(items)
  const teams = [...new Map(d.bugs.map(item => [item.team_id, item.team_name])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
  const statusOptions = d.statuses.map(([name]) => ({ value: name, label: name }))
  const teamOptions = teams.map(([id, name]) => ({ value: id || '__sem_time__', label: name || 'Sem time informado' }))
  const concentration = teams.map(([id, name]) => ({ id, name, count: d.bugs.filter(item => item.team_id === id).length })).sort((a, b) => b.count - a.count)
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const fieldText = (value: unknown): string => typeof value === 'string' && value.trim() ? value.trim() : 'Não informado'
  const distribution = dimension === 'status' ? d.statuses : Object.entries(d.bugs.reduce<Record<string, number>>((counts, item) => {
    const raw = dimension === 'cause' ? item.jira_fields?.root_cause : dimension === 'reporter' ? item.reporter : item.priority
    const label = dimension === 'cause' && !raw ? 'Sem causa raiz' : fieldText(raw)
    counts[label] = (counts[label] || 0) + 1
    return counts
  }, {})).sort((a, b) => b[1] - a[1])
  const chartColors = ['#2f86f6', '#f7ad36', '#f04e63', '#9864df', '#35c98c', '#94a3b8', '#0ea5e9', '#e879f9']
  const analysisRows = dimension === 'team' ? concentration.map(({ id, name, count }) => ({ id: id || '__sem_time__', name: name || 'Sem time informado', count })) : distribution.map(([name, count]) => ({ id: name, name, count }))
  const knownDistribution = distribution.filter(([name]) => name !== 'Não informado')
  const highlight = dimension === 'team'
    ? (analysisRows.length ? { tom: 'info', titulo: 'Maior concentração por time', valor: analysisRows[0].name, detalhe: `${analysisRows[0].count} defeitos (${(analysisRows[0].count / d.bugs.length * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%)` } : null)
    : dimension !== 'status' && (!knownDistribution.length || (dimension !== 'cause' && distribution[0]?.[0] === 'Não informado')) ? null
    : destaqueDefeitos(dimension === 'cause' ? 'causa' : dimension === 'priority' ? 'severidade' : dimension === 'reporter' ? 'relator' : 'status', Object.fromEntries(distribution))
  const displayHighlight = dimension === 'status' && highlight?.titulo === 'Bugs cancelados' ? { ...highlight, tom: 'info' } : highlight
  const percent = (count: number) => `${(count / Math.max(1, d.bugs.length) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
  const slaFor = (item: ManagementIssue) => managementSla(item, detail.snapshot.collected_at)
  const slaOptions = [...new Set(d.bugs.map(item => slaFor(item).label))].map(label => ({ value: label, label }))
  const activeStatuses = statusesSelected ?? statusOptions.map(option => option.value)
  const activeTeams = defectTeamsSelected ?? teamOptions.map(option => option.value)
  const activeSlas = slasSelected ?? slaOptions.map(option => option.value)
  const attentions = managementDefectAttention(items, detail.snapshot.collected_at)
  const attention = attentions.find(group => group.id === attentionId)
  const visible = d.bugs.filter(item => (!attention || attention.keys.includes(item.key)) && activeSlas.includes(slaFor(item).label) && activeStatuses.includes(item.status || 'Sem status informado') && activeTeams.includes(item.team_id || '__sem_time__') && normalize(`${item.key} ${item.summary}`).includes(normalize(query)))
  const isOpen = (item: ManagementIssue) => ['aberto', 'aberta', 'open', 'reopened', 'reaberto'].includes(normalize(item.status || '').trim())
  const ordered = [...visible].sort((a, b) => {
    const openOrder = Number(isOpen(b)) - Number(isOpen(a))
    if (openOrder) return openOrder
    const remaining = (item: ManagementIssue) => {
      const sla = slaFor(item)
      return !sla.closed && sla.minutosPrevistos !== null && sla.minutosConsumidos !== null ? sla.minutosPrevistos - sla.minutosConsumidos : Number.POSITIVE_INFINITY
    }
    return remaining(a) - remaining(b) || a.key.localeCompare(b.key, 'pt-BR', { numeric: true })
  })
  const filterKey = JSON.stringify([statusesSelected, defectTeamsSelected, query, slasSelected, attentionId])
  const totalPages = Math.max(1, Math.ceil(visible.length / 10))
  const page = Math.min(pagination.filter === filterKey ? pagination.page : 1, totalPages)
  const pageItems = ordered.slice((page - 1) * 10, page * 10)
  const changePage = (next: number) => setPagination({ filter: filterKey, page: next })
  const stories = (item: ManagementIssue) => managementNeighbours(item, detail.snapshot.issues, detail.snapshot.relationships).filter(other => managementRole(other) === 'story')
  return <div className="qh-manager-defects">
    {selected && <DetalhesJiraGerencial item={selected} all={detail.snapshot.issues} relationships={detail.snapshot.relationships} collectedAt={detail.snapshot.collected_at} complete={detail.snapshot.complete} defectSla={{ label: slaFor(selected).label, situation: slaFor(selected).situation, consumed: formatarTempoUtil(slaFor(selected).minutosConsumidos).replace(/ úteis$/, ''), expected: formatarTempoUtil(slaFor(selected).minutosPrevistos) }} onSelect={setSelected} onClose={() => setSelected(null)} />}
    <section className="qh-v3-card qh-manager-analysis"><div className="qh-manager-analysis-header"><div className="qh-manager-analysis-title"><span><Bug size={18} aria-hidden="true" /></span><div><h3>Análise de defeitos</h3><p className="qh-manager-defects-caption">Total e distribuição dos defeitos em diferentes visões.</p></div></div><div className="qh-manager-defects-tabs" role="group" aria-label="Distribuir defeitos por">{[['status', 'Status'], ['cause', 'Causa raiz'], ['priority', 'Prioridade'], ['reporter', 'Relator'], ['team', 'Time']].map(([id, label]) => <button key={id} type="button" aria-pressed={dimension === id} onClick={() => setDimension(id)}>{label}</button>)}</div></div><div className="qh-manager-analysis-content"><div className="qh-manager-analysis-overview"><div><strong>{d.bugs.length.toLocaleString('pt-BR')}</strong><small>Defeitos</small></div>{displayHighlight && <aside className={`qh-manager-analysis-highlight is-${displayHighlight.tom}`}><div className="qh-manager-analysis-highlight-icon">{displayHighlight.tom === 'info' ? <Info size={16} /> : <AlertTriangle size={16} />}</div><div><span>{displayHighlight.titulo}</span><strong>{displayHighlight.valor}</strong><small>{displayHighlight.detalhe}</small></div></aside>}</div><div className="qh-manager-analysis-distribution"><div className="qh-manager-analysis-head"><span>{[['status', 'Status'], ['cause', 'Causa raiz'], ['priority', 'Prioridade'], ['reporter', 'Relator'], ['team', 'Time']].find(([id]) => id === dimension)?.[1]}</span><span>Quantidade</span><span>Participação</span></div><div className="qh-manager-defects-bars qh-manager-analysis-bars">{analysisRows.map(({ id, name, count }, index) => <div className="qh-manager-analysis-row" key={id}><button type="button" disabled={dimension !== 'status' && dimension !== 'team'} onClick={() => dimension === 'team' ? setDefectTeamsSelected(defectTeamsSelected?.length === 1 && defectTeamsSelected[0] === id ? null : [id]) : setStatusesSelected(statusesSelected?.length === 1 && statusesSelected[0] === name ? null : [name])} aria-pressed={dimension === 'team' ? defectTeamsSelected?.length === 1 && defectTeamsSelected[0] === id : dimension === 'status' && statusesSelected?.length === 1 && statusesSelected[0] === name} title={name}><span className="qh-manager-analysis-label"><i style={{ background: dimension === 'status' ? corStatusDefeito(name) : dimension === 'priority' ? corSeveridade(name) : chartColors[index % chartColors.length] }} />{name}</span><span className="qh-manager-defects-bar-track"><i style={{ width: `${count / Math.max(1, d.bugs.length) * 100}%`, background: dimension === 'status' ? corStatusDefeito(name) : dimension === 'priority' ? corSeveridade(name) : chartColors[index % chartColors.length] }} /></span></button><strong>{count}</strong><span>{percent(count)}</span></div>)}</div>{!d.bugs.length && <p>Nenhum defeito neste recorte.</p>}</div></div></section>
    <section className="qh-v3-card qh-manager-governance-attention qh-manager-defect-attention-card"><AtencoesDefeitosGerenciais groups={attentions} activeId={attentionId} onSelect={group => { setAttentionId(group.id); setStatusesSelected(null); setDefectTeamsSelected(null); setSlasSelected(null); setQuery('') }} /></section>
    <section className="qh-v3-card qh-manager-defects-list-card"><div className="qh-v3-sectiontitle"><div className="qh-manager-defects-list-heading"><span><Layers3 size={18} /></span><div><h3>Defeitos associados</h3><p>Defeitos no contexto da iniciativa e dos filtros selecionados.</p></div></div><span>{visible.length} de {d.bugs.length}</span></div><div className="qh-manager-defects-filters"><DefectMultiSelect label="Status" options={statusOptions} selected={statusesSelected} onChange={setStatusesSelected} /><DefectMultiSelect label="Time" options={teamOptions} selected={defectTeamsSelected} onChange={setDefectTeamsSelected} /><DefectMultiSelect label="SLA" options={slaOptions} selected={slasSelected} onChange={setSlasSelected} /><label>Buscar defeito<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Chave ou resumo" /></label><button type="button" className="qh-manager-defects-clear" onClick={() => { setStatusesSelected(null); setDefectTeamsSelected(null); setSlasSelected(null); setQuery(''); setAttentionId('') }}>Limpar filtros</button></div>
      {attention && <p className="qh-manager-attention-filter">{attention.title}<button type="button" className="qh-management-cockpit-link" onClick={() => setAttentionId('')}>Limpar destaque</button></p>}<div className="qh-manager-defects-table"><table><thead><tr>{['Chave', 'Resumo', 'Time', 'Status', 'Prioridade', 'Situação do SLA', 'História relacionada'].map(label => <th key={label}>{label}</th>)}<th aria-label="Detalhes" /></tr></thead><tbody>{pageItems.map(item => <tr key={item.key}><td>{item.key}</td><td className="qh-manager-defect-summary-cell"><span>{item.summary}</span></td><td>{item.team_name || 'Sem time informado'}</td><td><i style={{ background: corStatusDefeito(item.status || '') }} />{item.status || 'Sem status informado'}</td><td>{item.priority || 'Não informada'}</td><td><span className={`qh-manager-sla is-${slaFor(item).situation}`} title={`Consumido: ${formatarTempoUtil(slaFor(item).minutosConsumidos)}; previsto: ${formatarTempoUtil(slaFor(item).minutosPrevistos)}`}>{slaFor(item).label}</span></td><td>{stories(item).map(story => story.key).join(', ') || 'Sem vínculo explícito recebido'}</td><td><button type="button" className="qh-manager-defect-view" aria-label={`Ver detalhes de ${item.key}`} title={`Ver detalhes de ${item.key}`} onClick={() => setSelected(item)} /></td></tr>)}</tbody></table>{!visible.length && <p>Nenhum defeito encontrado neste filtro.</p>}</div>
      {visible.length > 0 && <nav className="qh-manager-pagination" aria-label="Paginacão de defeitos"><span>{(page - 1) * 10 + 1}–{Math.min(page * 10, visible.length)} de {visible.length} defeitos</span><div><button type="button" disabled={page === 1} onClick={() => changePage(page - 1)}>Anterior</button><span aria-live="polite">Página {page} de {totalPages}</span><button type="button" disabled={page === totalPages} onClick={() => changePage(page + 1)}>Próxima</button></div></nav>}
    </section>
  </div>
}
