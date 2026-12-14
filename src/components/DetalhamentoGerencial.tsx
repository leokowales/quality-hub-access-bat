import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { BookOpen, BookX, Bug, CalendarDays, ChevronDown, ChevronRight, CircleHelp, Code2, Database, ExternalLink, FileCheck2, Flag, FlaskConical, Layers, PenLine, Search, ShieldCheck, Tags, Unlink, UserX, Users, Workflow, X, Zap } from 'lucide-react'
import type { ManagementDetail, ManagementIssue } from '../services/management'
import { managementDate } from '../services/management'
import { managementIndicators, managementRole, managementTestSummary } from '../services/managementIndicators'
import { managementHierarchy } from '../services/managementHierarchy'
import { managementGovernance } from '../services/managementGovernance'
import { corStatusDefeito } from '../services/rotDefectAnalysis'
import EscopoGerencial from './EscopoGerencial'
import DetalhesJiraGerencial from './DetalhesJiraGerencial'
import '../styles/pages/DetalhamentoGerencial.css'

type Props = { detail: ManagementDetail; items: ManagementIssue[]; governanceItems: ManagementIssue[]; focus: string; initialRole: string; onFocus: (focus: string) => void }
const groups = ['Demandas', 'Planos com lacunas', 'Planos cancelados', 'Planos com falhas', 'Sem responsável informado', 'Sem status informado', 'Histórias sem plano recebido', 'Defeitos sem US ou plano recebido', 'TPs sem responsável', 'TPs sem relator', 'TPs sem categorias', 'TPs sem mapeamento de CT', 'TPs sem status do mapeamento', 'TPs sem quarter', 'TPs sem prioridade', 'Defeitos sem responsável', 'Defeitos sem relator', 'Defeitos sem categorias', 'Defeitos sem desenvolvedor', 'Defeitos sem causa raiz recebida', 'Defeitos sem prioridade', 'TPs sem cenários', 'TPs com dados de cenários indisponíveis']
const icons: Record<string, typeof FileCheck2> = { initiative: Zap, epic: Layers, story: BookOpen, test_plan: FileCheck2, bug: Bug }
function IssueIcon({ item, size = 17 }: { item: ManagementIssue; size?: number }) { const Icon = icons[managementRole(item)] ?? FileCheck2; return <Icon size={size} className={`is-${managementRole(item)}`} /> }
const format = (value: number) => value.toLocaleString('pt-BR')
function attentionIcon(target: string) {
  if (target.includes('categorias')) return Tags
  if (target.includes('status do mapeamento')) return Workflow
  if (target.includes('mapeamento de CT')) return UserX
  if (target.includes('responsável')) return UserX
  if (target.includes('relator')) return PenLine
  if (target.includes('quarter')) return CalendarDays
  if (target.includes('prioridade')) return Flag
  if (target.includes('dados de cenários')) return Database
  if (target.includes('cenários')) return FlaskConical
  if (target.includes('desenvolvedor')) return Code2
  if (target.includes('causa raiz')) return CircleHelp
  if (target.startsWith('Histórias sem plano')) return BookX
  if (target.startsWith('Defeitos sem US')) return Unlink
  return FileCheck2
}
function propertyValue(value: unknown): string {
  if (value == null || value === '') return 'Não informado'
  if (Array.isArray(value)) return value.length ? value.map(propertyValue).join(', ') : 'Não informado'
  if (typeof value === 'object') {
    const item = value as Record<string, unknown>
    if (item.name || item.value) return propertyValue(item.name ?? item.value)
    const values = Object.values(item).filter(entry => entry != null && entry !== '')
    return values.length ? values.map(propertyValue).join(', ') : 'Não informado'
  }
  return String(value)
}
const quarterValue = (quarters: string[] | undefined) => propertyValue(quarters?.map(value => value.includes(':') ? value.split(':').slice(1).join(':') : value))

function MultiSelectFilter({ label, options, selected, onChange }: { label: string; options: string[]; selected: string[] | null; onChange: (values: string[]) => void }) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const selectedValues = selected ?? options
  const summary = selectedValues.length === options.length ? label === 'Status' ? 'Todos os status' : 'Todos os tipos' : selectedValues.length === 0 ? `Nenhum ${label.toLocaleLowerCase('pt-BR')}` : selectedValues.length === 1 ? selectedValues[0] : `${selectedValues.length} selecionados`
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const details = detailsRef.current
      if (details?.open && !details.contains(event.target as Node)) details.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  function toggle(value: string) { onChange(selectedValues.includes(value) ? selectedValues.filter(item => item !== value) : [...selectedValues, value]) }
  return <div className="qh-manager-multi-filter"><span>{label}</span><details ref={detailsRef}><summary>{summary}</summary><div className="qh-manager-team-options" onWheel={event => event.stopPropagation()}><div className="qh-manager-team-bulk-actions"><button type="button" onClick={() => onChange([...options])}>Selecionar todos</button><button type="button" onClick={() => onChange([])}>Desmarcar todos</button></div><div className="qh-manager-team-list">{options.map(option => <label key={option}><input type="checkbox" checked={selectedValues.includes(option)} onChange={() => toggle(option)} />{option}</label>)}</div></div></details></div>
}

export default function DetalhamentoGerencial({ detail, items, governanceItems, focus, initialRole, onFocus }: Props) {
  const tableRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [typesSelected, setTypesSelected] = useState<string[] | null>(() => initialRole ? [...new Set(items.filter(item => managementRole(item) === initialRole).map(item => item.issue_type))] : null)
  const [statusesSelected, setStatusesSelected] = useState<string[] | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [windowStart, setWindowStart] = useState(0)
  useEffect(() => {
    if (!selectedKey) return
    const dialog = document.querySelector<HTMLElement>('.qh-manager-detail-properties')
    dialog?.setAttribute('role', 'dialog')
    dialog?.setAttribute('aria-modal', 'true')
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedKey(null) }
    const closeOutside = (event: PointerEvent) => { if (!(event.target as Element).closest('.qh-manager-detail-properties, .qh-jira-detail-dialog')) setSelectedKey(null) }
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOutside)
    return () => { document.removeEventListener('keydown', closeOnEscape); document.removeEventListener('pointerdown', closeOutside) }
  }, [selectedKey])
  const all = detail.snapshot.issues
  const byKey = useMemo(() => new Map(all.map(item => [item.key, item])), [all])
  const relationsByKey = useMemo(() => {
    const related = new Map<string, Set<string>>()
    const connect = (left: string, right: string) => {
      if (!related.has(left)) related.set(left, new Set())
      related.get(left)!.add(right)
    }
    for (const relation of detail.snapshot.relationships) {
      connect(relation.origem, relation.destino)
      connect(relation.destino, relation.origem)
    }
    for (const item of all) if (item.parent_key) {
      connect(item.key, item.parent_key)
      connect(item.parent_key, item.key)
    }
    return related
  }, [all, detail.snapshot.relationships])
  const neighboursByKey = useMemo(() => new Map(all.map(item => [item.key, [...(relationsByKey.get(item.key) ?? [])].map(key => byKey.get(key)).filter((related): related is ManagementIssue => Boolean(related))])), [all, byKey, relationsByKey])
  const typeOptions = useMemo(() => [...new Set(items.map(item => item.issue_type))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [items])
  const statusOptions = useMemo(() => [...new Set(items.map(item => item.status || 'Não informado'))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [items])
  const selectedTypes = typesSelected ?? typeOptions
  const selectedStatuses = statusesSelected ?? statusOptions
  const filteredByFacets = useMemo(() => items.filter(item => selectedTypes.includes(item.issue_type) && selectedStatuses.includes(item.status || 'Não informado')), [items, selectedStatuses, selectedTypes])
  const tree = useMemo(() => managementHierarchy(all, filteredByFacets, query), [all, filteredByFacets, query])
  const visible = useMemo(() => tree.rows.filter(row => !row.ancestors.some(key => collapsed.has(key))), [collapsed, tree.rows])
  const rowHeight = 36
  const windowSize = 100
  const safeWindowStart = Math.min(windowStart, Math.max(0, visible.length - windowSize))
  const renderedVisible = useMemo(() => visible.slice(safeWindowStart, safeWindowStart + windowSize), [safeWindowStart, visible])
  const remainingRows = Math.max(0, visible.length - safeWindowStart - renderedVisible.length)
  const filteredItems = useMemo(() => tree.rows.filter(row => !row.context).map(row => row.item), [tree.rows])
  const scopeKeys = new Set(items.map(item => item.key))
  const selected = selectedKey ? byKey.get(selectedKey) : undefined
  const d = useMemo(() => managementIndicators(filteredItems), [filteredItems])
  const governance = useMemo(() => managementGovernance(governanceItems), [governanceItems])
  const hasLinkedRole = (item: ManagementIssue, role: string) => {
    return (neighboursByKey.get(item.key) ?? []).some(other => managementRole(other) === role)
  }
  const storiesWithoutPlans = governanceItems.filter(item => managementRole(item) === 'story' && !hasLinkedRole(item, 'test_plan'))
  const bugsWithoutTraceability = governance.bugs.filter(item => !hasLinkedRole(item, 'story') && !hasLinkedRole(item, 'test_plan'))
  const attention = [
    ['TPs sem responsável', 'Test Plans sem responsável', governance.plansWithoutOwner.length],
    ['TPs sem relator', 'Test Plans sem relator', governance.plansWithoutReporter.length],
    ['TPs sem categorias', 'Test Plans sem categorias', governance.plansWithoutCategories.length],
    ['TPs sem mapeamento de CT', 'Test Plans sem responsável pelo mapeamento de CT', governance.plansWithoutMappingOwner.length],
    ['TPs sem status do mapeamento', 'Test Plans sem status do mapeamento', governance.plansWithoutMappingStatus.length],
    ['TPs sem quarter', 'Test Plans sem quarter', governance.plansWithoutQuarter.length],
    ['TPs sem prioridade', 'Test Plans sem prioridade', governance.plansWithoutPriority.length],
    ['TPs sem cenários', 'Test Plans sem cenários identificados', governance.plansWithoutScenarios.length],
    ['TPs com dados de cenários indisponíveis', 'Test Plans com dados de cenários indisponíveis ou inconsistentes', governance.plansWithUnavailableScenarios.length],
    ['Defeitos sem responsável', 'Defeitos sem responsável', governance.bugsWithoutOwner.length],
    ['Defeitos sem relator', 'Defeitos sem relator', governance.bugsWithoutReporter.length],
    ['Defeitos sem categorias', 'Defeitos sem categorias', governance.bugsWithoutCategories.length],
    ['Defeitos sem desenvolvedor', 'Defeitos sem desenvolvedor', governance.bugsWithoutDeveloper.length],
    ['Defeitos sem causa raiz recebida', 'Defeitos concluídos sem causa raiz', governance.bugsWithoutCause.length],
    ['Defeitos sem prioridade', 'Defeitos sem prioridade', governance.bugsWithoutPriority.length],
    ['Histórias sem plano recebido', 'Histórias sem Test Plan recebido', storiesWithoutPlans.length],
    ['Defeitos sem US ou plano recebido', 'Defeitos sem US ou Test Plan recebido', bugsWithoutTraceability.length],
  ].filter(([, , count]) => Number(count) > 0) as [string, string, number][]
  const neighbours = selected ? neighboursByKey.get(selected.key) ?? [] : []
  const plans = neighbours.filter(item => managementRole(item) === 'test_plan')
  const bugs = neighbours.filter(item => managementRole(item) === 'bug')
  let epic: ManagementIssue | undefined
  if (selected) {
    let parent = selected.parent_key
    const seen = new Set([selected.key])
    while (parent && byKey.has(parent) && !seen.has(parent)) {
      seen.add(parent)
      const item = byKey.get(parent)!
      if (managementRole(item) === 'epic') { epic = item; break }
      parent = item.parent_key
    }
  }
  function resetTableViewport() { setWindowStart(0); if (tableRef.current) tableRef.current.scrollTop = 0 }
  function toggle(key: string) { setCollapsed(old => { const next = new Set(old); if (next.has(key)) next.delete(key); else next.add(key); return next }) }
  function resetTree() { setQuery(''); setTypesSelected(null); setStatusesSelected(null); setCollapsed(new Set()); resetTableViewport() }
  function changeFocus(target: string) { resetTree(); setSelectedKey(null); onFocus(target) }
  function filterFromScope(target: string) {
    const targetRole = ({ 'Épicos': 'epic', 'Histórias': 'story', 'Planos de teste': 'test_plan', 'Defeitos associados': 'bug' } as Record<string, string>)[target]
    setQuery('')
    setStatusesSelected(null)
    setCollapsed(new Set())
    resetTableViewport()
    setTypesSelected(targetRole ? [...new Set(items.filter(item => managementRole(item) === targetRole).map(item => item.issue_type))] : null)
  }
  function select(item: ManagementIssue) { setSelectedKey(item.key) }
  const statusBadge = (item: ManagementIssue) => <span className="qh-manager-detail-status" style={{ '--status-color': corStatusDefeito(item.status || '') } as CSSProperties}>{item.status || 'Não informado'}</span>
  const relation = (item: ManagementIssue) => item.key === detail.scope.root_key ? 'Raiz' : item.parent_key ? `Filho de ${item.parent_key}` : item.origin === 'related' ? 'Vínculo explícito' : 'Escopo consultado'
  const scopeMetrics = [[Users, 'Times', d.teamCount, 'Demandas'], [Layers, 'Épicos', d.epics, 'Épicos'], [BookOpen, 'Histórias', d.stories, 'Histórias'], [FileCheck2, 'Planos de teste', d.plans.length, 'Planos de teste'], [FlaskConical, 'Cenários', d.scenarioCount === null ? '—' : d.scenarioCount, 'Planos de teste'], [Bug, 'Defeitos', d.bugs.length, 'Defeitos associados']] as const
  const scopeItems = scopeMetrics.map(([Icon, label, count, target]) => ({ Icon, label, count, target }))
  let jiraUrl: string | null = null
  try { const url = new URL(selected?.url ?? ''); if (url.protocol === 'https:' && !url.username && !url.password) jiraUrl = url.href } catch { /* Sem URL válida no snapshot. */ }

  return <>
    <EscopoGerencial title={`Escopo ${detail.scope.mode === 'demand' ? 'da iniciativa' : 'do acompanhamento'}`} items={scopeItems} infoLabel={`Informações do escopo filtrado: ${format(d.items.length)} demandas`} info={`Indicadores calculados a partir das ${format(d.items.length)} demandas que correspondem aos filtros atuais da tabela. Itens exibidos apenas como contexto hierárquico não entram nos totais.`} onSelect={filterFromScope} />
    <section className="qh-v3-card qh-manager-governance-attention"><div className="qh-v3-sectiontitle"><div className="qh-manager-governance-heading"><span><ShieldCheck size={18} /></span><div><h3>Jiras que exigem atenção</h3><p>Selecione uma pendência para filtrar a tabela de governança.</p></div></div><span>{attention.reduce((total, item) => total + item[2], 0)} ocorrências</span></div><div>{attention.map(([target, label, count]) => { const AttentionIcon = attentionIcon(target); return <button type="button" key={target} className={focus === target ? 'is-active' : ''} onClick={() => changeFocus(target)}><AttentionIcon size={16} /><span><strong>{label}</strong><small>{target === 'Histórias sem plano recebido' || target === 'Defeitos sem US ou plano recebido' ? 'Revisar rastreabilidade recebida na coleta' : 'Revisar preenchimento no Jira'}</small></span><b>{format(count)}</b><ChevronRight size={15} /></button> })}</div></section>
    <div className="qh-manager-detail">
    <div className="qh-v3-card qh-manager-detail-main qh-manager-governance-list">
      <div className="qh-v3-sectiontitle"><div className="qh-manager-governance-heading"><span><Layers size={18} /></span><div><h3>Rastreabilidade e governança</h3><p>Demandas, planos e defeitos no contexto da iniciativa.</p></div></div></div>
      <div className="qh-manager-detail-filters"><label><span className="qh-manager-detail-search"><Search size={15} /><input aria-label="Buscar demanda na hierarquia" placeholder="Chave ou resumo" value={query} onChange={event => { setQuery(event.target.value); setCollapsed(new Set()); resetTableViewport() }} /></span></label><MultiSelectFilter label="Tipo" options={typeOptions} selected={typesSelected} onChange={values => { setTypesSelected(values); setCollapsed(new Set()); resetTableViewport() }} /><MultiSelectFilter label="Status" options={statusOptions} selected={statusesSelected} onChange={values => { setStatusesSelected(values); setCollapsed(new Set()); resetTableViewport() }} /><label>Recorte<select value={focus} onChange={event => changeFocus(event.target.value)}>{groups.map(group => <option key={group} value={group}>{group === 'Demandas' ? 'Todos' : group}</option>)}</select></label><button type="button" className="qh-manager-detail-clear" onClick={() => changeFocus('Demandas')}>Limpar filtros</button></div>
      <div className={`qh-manager-detail-content${selected ? ' has-properties' : ''}`}><div ref={tableRef} className="qh-manager-detail-table" role="region" aria-label="Hierarquia e relações" onScroll={event => { const nextStart = Math.max(0, Math.floor(event.currentTarget.scrollTop / rowHeight) - 20); setWindowStart(current => current === nextStart ? current : nextStart) }}><table><thead><tr>{['Demanda', 'Tipo', 'Time', 'Status', 'Relação', 'Detalhes'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{safeWindowStart > 0 && <tr className="qh-manager-detail-spacer-row" aria-hidden="true"><td colSpan={6} style={{ height: safeWindowStart * rowHeight }} /></tr>}{renderedVisible.map(row => {
        const item = row.item, links = neighboursByKey.get(item.key) ?? []
        const linkedPlans = managementRole(item) === 'story' ? links.filter(plan => managementRole(plan) === 'test_plan' && scopeKeys.has(plan.key) && plan.parent_key !== item.key) : []
        return <Fragment key={item.key}><tr key={item.key} className={`${row.context ? 'is-context ' : ''}${selectedKey === item.key ? 'is-selected' : ''}`} onClick={() => select(item)}><td><div className="qh-manager-detail-demand" style={{ paddingLeft: `${Math.min(row.depth, 8) * 16}px` }}>{row.children > 0 || linkedPlans.length > 0 ? <button type="button" className="qh-manager-detail-expand" aria-label={`${collapsed.has(item.key) ? 'Expandir' : 'Recolher'} ${item.key}`} aria-expanded={!collapsed.has(item.key)} onClick={event => { event.stopPropagation(); toggle(item.key) }}>{collapsed.has(item.key) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</button> : <span className="qh-manager-detail-spacer" />}<IssueIcon item={item} /><button type="button" className="qh-manager-detail-name" onClick={() => select(item)} title={`${item.key} · ${item.summary}`}><strong>{item.key}</strong><span>{item.summary}</span></button></div></td><td>{item.issue_type}</td><td title={item.team_name}>{item.team_name}</td><td>{statusBadge(item)}</td><td>{relation(item)}{row.context && <small>Contexto do recorte</small>}</td><td><button type="button" className="qh-manager-detail-link" onClick={() => select(item)}>{links.length ? `Ver relações (${links.length})` : 'Ver propriedades'}</button></td></tr>{!collapsed.has(item.key) && linkedPlans.map(plan => <tr key={`linked-${item.key}-${plan.key}`} className={`qh-manager-detail-linked ${selectedKey === plan.key ? 'is-selected' : ''}`} onClick={() => select(plan)}><td><div className="qh-manager-detail-demand" style={{ paddingLeft: `${Math.min(row.depth + 1, 8) * 16}px` }}><span className="qh-manager-detail-spacer" /><IssueIcon item={plan} /><button type="button" className="qh-manager-detail-name" onClick={() => select(plan)} title={`${plan.key} · ${plan.summary}`}><strong>{plan.key}</strong><span>{plan.summary}</span></button></div></td><td>{plan.issue_type}</td><td title={plan.team_name}>{plan.team_name}</td><td>{statusBadge(plan)}</td><td>Vínculo com {item.key}<small>Pai no Jira: {plan.parent_key || 'não informado'}</small></td><td><button type="button" className="qh-manager-detail-link" onClick={() => select(plan)}>Ver propriedades</button></td></tr>)}</Fragment>
      })}{remainingRows > 0 && <tr className="qh-manager-detail-spacer-row" aria-hidden="true"><td colSpan={6} style={{ height: remainingRows * rowHeight }} /></tr>}</tbody></table>{!visible.length && <p className="qh-manager-detail-empty">Nenhuma demanda neste recorte.</p>}</div>
    {selected && <aside className="qh-v3-card qh-manager-detail-properties" aria-label={`Propriedades de ${selected.key}`}><header><strong>Propriedades</strong><button type="button" aria-label="Fechar propriedades" onClick={() => setSelectedKey(null)}><X size={16} /></button></header><div className="qh-manager-detail-property-title"><IssueIcon item={selected} size={21} /><div><strong>{selected.key}</strong><p>{selected.summary}</p></div></div><section className="qh-manager-detail-jira-information"><h3>Informações</h3><dl><dt>Tipo</dt><dd>{selected.issue_type}</dd><dt>Status</dt><dd>{statusBadge(selected)}</dd><dt>Time</dt><dd>{selected.team_name}</dd><dt>Responsável</dt><dd>{propertyValue(selected.assignee)}</dd><dt>Relator</dt><dd>{propertyValue(selected.reporter)}</dd><dt>Categorias</dt><dd>{propertyValue(selected.categories)}</dd>{managementRole(selected) === 'test_plan' && <><dt>Mapeamento de CT</dt><dd>{propertyValue(selected.jira_fields?.test_case_mapping_owner)}</dd><dt>Status mapeamento</dt><dd>{propertyValue(selected.jira_fields?.mapping_status)}</dd><dt>Quarter</dt><dd>{quarterValue(selected.quarters)}</dd><dt>Prioridade</dt><dd>{propertyValue(selected.priority)}</dd></>}{managementRole(selected) === 'bug' && <><dt>Desenvolvedor</dt><dd>{propertyValue(selected.jira_fields?.developer)}</dd><dt>Causa raiz</dt><dd>{propertyValue(selected.jira_fields?.root_cause)}</dd><dt>Prioridade</dt><dd>{propertyValue(selected.priority)}</dd></>}</dl></section><section className="qh-manager-detail-relations"><h3>Relações</h3><dl><dt>Épico pai</dt><dd>{epic ? <button type="button" onClick={() => select(epic!)}>{epic.key} · {epic.summary}</button> : 'Não informado'}</dd><dt>Planos vinculados</dt><dd>{plans.length ? plans.map(item => <button type="button" key={item.key} onClick={() => select(item)}>{item.key} · {item.summary}</button>) : 'Nenhum vínculo recebido'}</dd><dt>Defeitos vinculados</dt><dd>{bugs.length ? bugs.map(item => <button type="button" key={item.key} onClick={() => select(item)}>{item.key} · {item.summary}</button>) : 'Nenhum vínculo recebido'}</dd></dl></section>{managementRole(selected) === 'test_plan' && <div className="qh-manager-detail-test-data"><strong>Dados de teste</strong><p>{managementTestSummary(selected)}</p></div>}{jiraUrl && <a href={jiraUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} />Ver no Jira</a>}<section className="qh-manager-detail-collection"><strong>Dados da última coleta</strong><dl><dt>Coleta realizada em</dt><dd>{managementDate(detail.snapshot.collected_at)}</dd><dt>Estado da coleta</dt><dd>{detail.snapshot.complete ? 'Completa' : 'Parcial'}</dd><dt>Origem</dt><dd>Dados salvos do acompanhamento</dd></dl></section><details><summary>Outras propriedades recebidas</summary><pre>{JSON.stringify(selected.jira_fields ?? {}, null, 2)}</pre></details></aside>}
      </div>
      <p className="qh-manager-detail-note">Planos vinculados também aparecem abaixo da história para rastreabilidade; a filiação original no Jira é preservada. Itens de contexto não entram nos indicadores.</p>
    </div>
  </div>
  {selected && <DetalhesJiraGerencial item={selected} all={all} relationships={detail.snapshot.relationships} collectedAt={detail.snapshot.collected_at} complete={detail.snapshot.complete} onSelect={select} onClose={() => setSelectedKey(null)} />}
  </>
}
