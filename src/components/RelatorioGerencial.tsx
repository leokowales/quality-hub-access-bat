import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, Ban, Bug, Check, CircleHelp, ClipboardCheck, Clock3, Code2, Download, FileText, Info, Search, Settings, ShieldCheck, SlidersHorizontal, Sun, Tags, Target, Moon, UserRoundX, Users, X } from 'lucide-react'
import type { ManagementDetail, ManagementIssue } from '../services/management'
import { managementDate, managementDay } from '../services/management'
import { managementIndicators } from '../services/managementIndicators'
import { managementDefectAttention } from '../services/managementDefectAttention'
import { managementGovernance } from '../services/managementGovernance'
import { consultarRegistrosGerenciais } from '../services/managementGovernanceRecords'
import { useConsultaRecurso } from '../services/useConsultaRecurso'
import { calcularPrazoSprint } from '../services/prazoSprint'
import { corSeveridade, corStatusDefeito } from '../services/rotDefectAnalysis'
import themeCss from '../styles/patterns/QualityHubTheme.css?raw'
import reportCss from '../styles/pages/RelatorioGerencial.css?raw'
import rotCss from '../styles/pages/RelatorioROT.css?raw'
import mountainUrl from '../assets/rot-montanhas.jpg?url'
import logoUrl from '../assets/ntt-data.png?url'
import '../styles/pages/RelatorioROT.css'
import '../styles/pages/RelatorioGerencial.css'

type ContextId = 'panorama' | 'execution' | 'management' | 'teams'
type ComponentId = 'indicators' | 'executive' | 'executionStatus' | 'trend' | 'defects' | 'records' | 'attention' | 'governance' | 'teams'
type Dimension = 'status' | 'cause' | 'priority' | 'reporter' | 'team'
type TeamSort = 'priority' | 'name' | 'scenarios' | 'execution' | 'approval' | 'failed' | 'defects' | 'data'
const contextLabels: Record<ContextId, string> = { panorama: 'Panorama executivo', execution: 'Execução e resultados', management: 'Gestão e acompanhamento', teams: 'Detalhamento por equipe' }
const componentLabels: Record<ComponentId, string> = { indicators: 'Indicadores consolidados', executive: 'Síntese executiva', executionStatus: 'Execução por status', trend: 'Evolução diária', defects: 'Panorama de defeitos', records: 'Riscos, ações e decisões', attention: 'Atenções operacionais', governance: 'Governança e qualidade dos dados', teams: 'Tabela de acompanhamento por time' }
const contextComponents: Record<ContextId, ComponentId[]> = { panorama: ['indicators', 'executive'], execution: ['executionStatus', 'trend', 'defects'], management: ['records', 'attention', 'governance'], teams: ['teams'] }
const defaultContexts: ContextId[] = ['panorama', 'execution', 'management', 'teams']
const defaultComponents = Object.keys(componentLabels) as ComponentId[]
const compositionKey = 'qualityhub.rgq.composition.v2'
const loadComposition = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(compositionKey) || 'null') as { contexts?: string[]; included?: string[] } | null
    const contexts = saved?.contexts?.filter((id): id is ContextId => id in contextLabels) ?? []
    const included = saved?.included?.flatMap(id => ({ context: ['indicators', 'executive', 'records'], quality: ['indicators'], execution: ['executionStatus', 'trend'], teams: ['teams'], control: ['defects', 'attention', 'governance'], trend: ['executionStatus', 'trend'], defects: ['defects'], governance: ['attention', 'governance'] } as Record<string, ComponentId[]>)[id] ?? [id as ComponentId]).filter((id): id is ComponentId => id in componentLabels) ?? []
    return { contexts: [...new Set([...contexts, ...defaultContexts.filter(id => !contexts.includes(id))])], included: included.length ? [...new Set(included)] : defaultComponents }
  } catch { return { contexts: defaultContexts, included: defaultComponents } }
}
const dimensions: [Dimension, string][] = [['status', 'Status'], ['cause', 'Causa raiz'], ['priority', 'Prioridade'], ['reporter', 'Relator'], ['team', 'Time']]
const number = (value: number | null) => value === null ? '—' : value.toLocaleString('pt-BR')
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
const field = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : 'Não informado'
const asDataUri = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Não foi possível incorporar as imagens.')
  const blob = await response.blob()
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Falha ao incorporar imagens.')); reader.readAsDataURL(blob) })
}

export default function RelatorioGerencial({ detail, items, team, close }: { detail: ManagementDetail; items: ManagementIssue[]; team: string; close: () => void }) {
  const selectedTeams = team ? team.split('|') : []
  const initialComposition = useMemo(() => loadComposition(), [])
  const [contextOrder, setContextOrder] = useState<ContextId[]>(initialComposition.contexts)
  const [included, setIncluded] = useState<ComponentId[]>(initialComposition.included)
  const [composition, setComposition] = useState(false)
  const [dimension, setDimension] = useState<Dimension>('status')
  const [theme, setTheme] = useState<'dark' | 'light'>(() => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
  const [error, setError] = useState('')
  const [teamQuery, setTeamQuery] = useState('')
  const [teamDataFilter, setTeamDataFilter] = useState<'all' | 'complete' | 'partial'>('all')
  const [teamAttentionFilter, setTeamAttentionFilter] = useState<'all' | 'failed' | 'defects' | 'none'>('all')
  const [teamSort, setTeamSort] = useState<TeamSort>('priority')
  const [teamSortDirection, setTeamSortDirection] = useState<'asc' | 'desc'>('asc')
  const reportRef = useRef<HTMLElement>(null)
  useEffect(() => { localStorage.setItem(compositionKey, JSON.stringify({ contexts: contextOrder, included })) }, [contextOrder, included])
  useEffect(() => {
    if (!composition) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.('.rgq-composition-anchor')) setComposition(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setComposition(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [composition])
  const d = managementIndicators(items)
  const attention = managementDefectAttention(items, detail.snapshot.collected_at)
  const governance = managementGovernance(items)
  const recordsQuery = useConsultaRecurso(detail.id, consultarRegistrosGerenciais, detail.version)
  const records = recordsQuery.dados?.registros ?? []
  const teams = [...new Set(items.map(item => item.team_name).filter(Boolean))]
  const scopeLabel = team === '__none__' ? 'Nenhum time selecionado' : selectedTeams.length === 0 ? 'Todos os times do recorte' : selectedTeams.length === 1 ? teams[0] || 'Time selecionado' : `${selectedTeams.length} times selecionados`
  const history = useMemo(() => [...new Map([...(detail.history || []), detail.snapshot].map(snapshot => [snapshot.collected_at, snapshot])).values()].filter(snapshot => Number.isFinite(Date.parse(snapshot.collected_at))).sort((a, b) => Date.parse(a.collected_at) - Date.parse(b.collected_at)), [detail])
  const daily = [...new Map(history.map(snapshot => [managementDay(snapshot.collected_at), snapshot])).values()].map(snapshot => ({ day: managementDay(snapshot.collected_at), d: managementIndicators(selectedTeams.length > 0 ? snapshot.issues.filter(item => selectedTeams.includes(item.team_id)) : snapshot.issues), complete: snapshot.complete }))
  const previousIndicators = daily.at(-2)?.d
  const openRecords = records.filter(record => record.status !== 'concluido')
  const impactRecord = [...records].find(record => record.impacto?.trim())
  const decisionRecord = [...records].find(record => record.decisao_solicitada?.trim())
  const teamRows = [...new Map(items.filter(item => item.team_id && item.team_id !== '__unassigned__').map(item => [item.team_id, item.team_name || item.team_id])).entries()].map(([id, name]) => ({ id, name, indicators: managementIndicators(items.filter(item => item.team_id === id)) })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const teamsWithEvidence = teamRows.filter(row => row.indicators.scenarioCount !== null || row.indicators.bugs.length > 0)
  const priorityTeamSort = (a: typeof teamRows[number], b: typeof teamRows[number]) => b.indicators.counts.failed - a.indicators.counts.failed || b.indicators.bugs.length - a.indicators.bugs.length || (a.indicators.execution ?? 101) - (b.indicators.execution ?? 101) || a.name.localeCompare(b.name, 'pt-BR')
  const orderedTeamRows = [...teamRows].sort((a, b) => {
    if (teamSort === 'priority') return priorityTeamSort(a, b)
    const value = (row: typeof teamRows[number]) => teamSort === 'name' ? row.name : teamSort === 'scenarios' ? row.indicators.scenarioCount : teamSort === 'execution' ? row.indicators.execution : teamSort === 'approval' ? row.indicators.approval : teamSort === 'failed' ? row.indicators.counts.failed : teamSort === 'defects' ? row.indicators.bugs.length : row.indicators.complete ? 1 : 0
    const av = value(a), bv = value(b)
    if (teamSort === 'name') return String(av).localeCompare(String(bv), 'pt-BR') * (teamSortDirection === 'asc' ? 1 : -1)
    if (av === null && bv === null) return a.name.localeCompare(b.name, 'pt-BR')
    if (av === null) return 1
    if (bv === null) return -1
    return ((Number(av) - Number(bv)) * (teamSortDirection === 'asc' ? 1 : -1)) || a.name.localeCompare(b.name, 'pt-BR')
  })
  const visibleTeamIds = new Set(orderedTeamRows.filter(row => {
    if (!row.name.toLocaleLowerCase('pt-BR').includes(teamQuery.trim().toLocaleLowerCase('pt-BR'))) return false
    if (teamDataFilter === 'complete' && !row.indicators.complete) return false
    if (teamDataFilter === 'partial' && row.indicators.complete) return false
    if (teamAttentionFilter === 'failed' && row.indicators.counts.failed === 0) return false
    if (teamAttentionFilter === 'defects' && row.indicators.bugs.length === 0) return false
    if (teamAttentionFilter === 'none' && (row.indicators.counts.failed > 0 || row.indicators.bugs.length > 0)) return false
    return true
  }).map(row => row.id))
  const series = [{ key: 'passed', name: 'Aprovados', color: '#17c784' }, { key: 'remaining', name: 'Restantes', color: '#3288f6' }, { key: 'failed', name: 'Falhados', color: '#f04455' }] as const
  const count = (point: typeof daily[number], key: typeof series[number]['key']) => !point.d.available ? null : key === 'remaining' ? point.d.counts.not_run + point.d.counts.in_progress : point.d.counts[key]
  const max = Math.max(1, ...daily.flatMap(point => series.map(({ key }) => count(point, key) ?? 0)))
  const x = (index: number) => daily.length === 1 ? 300 : 35 + index * 530 / Math.max(1, daily.length - 1)
  const y = (value: number) => 125 - value * 100 / max
  const distribution = (key: Dimension) => {
    const entries = new Map<string, number>()
    for (const bug of d.bugs) {
      const label = key === 'status' ? field(bug.status) : key === 'cause' ? field(bug.jira_fields?.root_cause) : key === 'priority' ? field(bug.priority) : key === 'reporter' ? field(bug.reporter) : field(bug.team_name)
      entries.set(label, (entries.get(label) || 0) + 1)
    }
    return [...entries].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
  }
  const moveContext = (id: ContextId, offset: number) => setContextOrder(current => { const from = current.indexOf(id), to = from + offset; if (to < 0 || to >= current.length) return current; const next = [...current]; [next[from], next[to]] = [next[to], next[from]]; return next })
  const toggleTeamSort = (field: TeamSort) => { setTeamSortDirection(current => teamSort === field && current === 'asc' ? 'desc' : 'asc'); setTeamSort(field) }
  const exportHtml = async () => {
    setError('')
    try {
      if (!reportRef.current) return
      const [logo, mountain] = await Promise.all([asDataUri(logoUrl), asDataUri(mountainUrl)])
      const clone = reportRef.current.cloneNode(true) as HTMLElement
      clone.querySelectorAll('[data-rgq-logo]').forEach(image => image.setAttribute('src', logo))
      clone.querySelectorAll<HTMLElement>('[data-rgq-team-row]').forEach(row => { row.hidden = false })
      clone.querySelectorAll<HTMLElement>('[data-rgq-team-count]').forEach(counter => { counter.textContent = `${teamRows.length} times` })
      clone.querySelectorAll<HTMLElement>('[data-rgq-tab]').forEach(button => button.setAttribute('onclick', "const root=this.closest('[data-rgq-analysis]');root.querySelectorAll('[data-rgq-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b===this)));root.querySelectorAll('[data-rgq-panel]').forEach(p=>p.hidden=p.dataset.rgqPanel!==this.dataset.rgqTab)"))
      const doc = document.implementation.createHTMLDocument('RGQ — Relatório gerencial de qualidade')
      const charset = doc.createElement('meta'); charset.setAttribute('charset', 'utf-8'); doc.head.append(charset)
      const viewport = doc.createElement('meta'); viewport.name = 'viewport'; viewport.content = 'width=device-width, initial-scale=1'; doc.head.append(viewport)
      const style = doc.createElement('style'); style.textContent = `${themeCss}\n${rotCss.replaceAll('../../assets/rot-montanhas.jpg', mountain)}\n${reportCss}`; doc.head.append(style)
      doc.documentElement.dataset.theme = theme; doc.body.dataset.theme = theme; doc.body.className = 'rot-export rgq-export'; doc.body.append(clone)
      const blob = new Blob(['<!doctype html>\n', doc.documentElement.outerHTML], { type: 'text/html;charset=utf-8' })
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `RGQ-${detail.id}.html`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível exportar o relatório.') }
  }
  const attentionPanel = <section className="rgq-panel rgq-operational-attention"><div className="rgq-section-heading"><div><h3>Pontos que exigem acompanhamento</h3><p>Condições objetivas identificadas nos defeitos do recorte.</p></div><strong>{attention.length} grupos</strong></div><div className="rgq-attention-list">{attention.map(group => { const Icon = group.id === 'sla' ? Clock3 : group.id === 'team' ? Users : group.id === 'canceled' ? Ban : group.id === 'missing-categories' ? Tags : group.id === 'missing-developer' ? Code2 : group.id === 'missing-cause' ? CircleHelp : group.id === 'missing-owner' ? UserRoundX : Info; return <div key={group.id}><Icon size={15} aria-hidden="true" /><span><strong>{group.title}</strong><small>{group.description}</small></span></div> })}{attention.length === 0 && <p className="rgq-empty-state">Nenhuma condição de atenção encontrada nos defeitos recebidos.</p>}</div></section>
  const executed = d.counts.passed + d.counts.failed
  const executionChange = previousIndicators?.execution != null && d.execution != null ? d.execution - previousIndicators.execution : null
  const failureChange = previousIndicators?.available && d.available ? d.counts.failed - previousIndicators.counts.failed : null
  const executivePanel = <section className="rgq-executive" aria-label="Síntese executiva"><div className="rgq-executive-heading"><div><h2>Situação, impacto e decisão</h2></div><small>Última coleta e registros gerenciais.</small></div><div className="rgq-executive-flow">
    <article className="is-situation"><strong>Situação atual</strong><p>{d.available ? `${number(executed)} de ${number(d.counts.total)} cenários executados (${percent(d.execution)}), com ${number(d.counts.failed)} falhados e ${number(d.counts.not_run + d.counts.in_progress)} restantes.` : 'Resultados de execução indisponíveis para uma síntese quantitativa.'}</p><small>{d.bugs.length} defeitos · {attention.length} condições de atenção</small></article>
    <article className="is-change"><strong>O que mudou</strong><p>{executionChange === null ? 'Ainda não há duas referências comparáveis.' : `Execução ${executionChange >= 0 ? 'avançou' : 'recuou'} ${percent(Math.abs(executionChange))}; cenários falhados ${failureChange === null ? 'sem comparação disponível' : failureChange > 0 ? `aumentaram em ${number(failureChange)}` : failureChange < 0 ? `reduziram em ${number(Math.abs(failureChange))}` : 'permaneceram estáveis'}.`}</p><small>Comparação entre coletas salvas.</small></article>
    <article className="is-impact"><strong>Impacto registrado</strong><p>{impactRecord?.impacto?.trim() || 'Impacto gerencial ainda não registrado.'}</p><small>{impactRecord?.marco_afetado ? `Marco afetado: ${impactRecord.marco_afetado}` : 'Nenhum marco ou entrega afetada informado.'}</small></article>
    <article className="is-decision"><strong>Decisão ou apoio solicitado</strong><p>{decisionRecord?.decisao_solicitada?.trim() || 'Nenhuma decisão gerencial solicitada nesta atualização.'}</p><small>{decisionRecord?.responsavel ? `Responsável: ${decisionRecord.responsavel}` : 'Sem responsável informado.'}</small></article>
  </div></section>
  const recordsPanel = <section className="rgq-panel rgq-management-records-report"><div className="rgq-section-heading"><div><h3>Riscos, ações e decisões</h3><p>Registros abertos que contextualizam os indicadores e orientam atuação.</p></div><strong>{openRecords.length} em acompanhamento</strong></div>{recordsQuery.status === 'carregando' ? <p>Consultando registros gerenciais…</p> : recordsQuery.status === 'erro' ? <p>Registros gerenciais indisponíveis nesta prévia.</p> : openRecords.length ? <div className="rgq-record-list">{openRecords.slice(0, 6).map(record => <article key={record.id}><header><span className={`is-${record.tipo}`}>{record.tipo.replaceAll('_', ' ')}</span><strong>{record.titulo}</strong><b>{record.status.replaceAll('_', ' ')}</b></header>{record.descricao && <p>{record.descricao}</p>}<dl><div><dt>Responsável</dt><dd>{record.responsavel || 'Não informado'}</dd></div><div><dt>Prazo</dt><dd>{record.prazo ? record.prazo.split('-').reverse().join('/') : 'Não informado'}</dd></div><div><dt>Impacto</dt><dd>{record.impacto || 'Não registrado'}</dd></div><div><dt>Decisão</dt><dd>{record.decisao_solicitada || 'Não solicitada'}</dd></div></dl></article>)}</div> : <p className="rgq-empty-state">Nenhum risco, ação ou decisão em aberto foi registrado.</p>}{openRecords.length > 6 && <p className="rgq-governance-note">Exibindo 6 registros prioritários de {openRecords.length}. O histórico completo permanece no Cockpit.</p>}</section>
  const teamsPanel = <section className="rgq-panel rgq-teams-panel"><div className="rgq-section-heading"><div><h3>Acompanhamento por time</h3><p>Ordem inicial priorizada por falhas, defeitos e menor execução.</p></div><strong data-rgq-team-count>{visibleTeamIds.size} de {teamRows.length}</strong></div><div className="rgq-team-summary"><span><strong>{teamRows.length}</strong>Total no escopo</span><span><strong>{teamsWithEvidence.length}</strong>Com evidência</span><span><strong>{teamRows.length - teamsWithEvidence.length}</strong>Sem evidência quantitativa</span><span><strong>{visibleTeamIds.size}</strong>Exibidos</span></div><div className="rgq-team-controls" data-rgq-export-control><label><Search size={14} aria-hidden="true" /><input type="search" value={teamQuery} onChange={event => setTeamQuery(event.target.value)} placeholder="Buscar time..." aria-label="Buscar time" />{teamQuery && <button type="button" onClick={() => setTeamQuery('')} aria-label="Limpar busca"><X size={13} /></button>}</label><select aria-label="Filtrar situação dos dados" value={teamDataFilter} onChange={event => setTeamDataFilter(event.target.value as typeof teamDataFilter)}><option value="all">Todos os dados</option><option value="complete">Dados completos</option><option value="partial">Dados parciais</option></select><select aria-label="Filtrar pontos de atenção" value={teamAttentionFilter} onChange={event => setTeamAttentionFilter(event.target.value as typeof teamAttentionFilter)}><option value="all">Todas as situações</option><option value="failed">Com falhas</option><option value="defects">Com defeitos</option><option value="none">Sem falhas ou defeitos</option></select><button type="button" onClick={() => { setTeamQuery(''); setTeamDataFilter('all'); setTeamAttentionFilter('all'); setTeamSort('priority'); setTeamSortDirection('asc') }}>Limpar filtros</button></div>{teamRows.length ? <div className="rgq-team-table" role="region" aria-label="Acompanhamento por time"><table><thead><tr>{([['name', 'Time'], ['scenarios', 'Cenários'], ['execution', 'Execução'], ['approval', 'Aprovação'], ['failed', 'Falhados'], ['defects', 'Defeitos'], ['data', 'Dados']] as [TeamSort, string][]).map(([key, label]) => <th key={key} aria-sort={teamSort === key ? teamSortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}><button type="button" onClick={() => toggleTeamSort(key)}>{label}<ArrowUpDown size={11} /></button></th>)}</tr></thead><tbody>{orderedTeamRows.map(row => <tr key={row.id} data-rgq-team-row hidden={!visibleTeamIds.has(row.id)}><td>{row.name}</td><td>{number(row.indicators.scenarioCount)}</td><td>{percent(row.indicators.execution)}</td><td>{percent(row.indicators.approval)}</td><td>{row.indicators.available ? number(row.indicators.counts.failed) : '—'}</td><td>{number(row.indicators.bugs.length)}</td><td><span className={row.indicators.complete ? 'is-complete' : 'is-partial'}>{row.indicators.complete ? 'Completos' : 'Parciais'}</span></td></tr>)}</tbody></table>{visibleTeamIds.size === 0 && <p className="rgq-team-empty">Nenhum time corresponde aos filtros selecionados.</p>}</div> : <p className="rgq-empty-state">Nenhum time foi recebido neste recorte.</p>}</section>
  const governancePanel = <section className="rgq-panel rgq-data-governance"><div className="rgq-section-heading"><div><span>GOVERNANÇA DOS DADOS</span><h3><ShieldCheck size={16} aria-hidden="true" />Governança e qualidade dos dados</h3><p>Lacunas de cadastro e rastreabilidade no recorte.</p></div></div><div className="rgq-governance-groups">{[
    ['Planos de teste', [['Planos sem responsável', governance.plansWithoutOwner.length], ['Planos sem cenários', governance.plansWithoutScenarios.length], ['Planos com dados indisponíveis', governance.plansWithUnavailableScenarios.length]]],
    ['Defeitos', [['Defeitos sem responsável', governance.bugsWithoutOwner.length], ['Defeitos sem prioridade', governance.bugsWithoutPriority.length], ['Concluídos sem causa raiz', governance.bugsWithoutCause.length]]],
  ].map(([title, rows]) => <div key={String(title)}><h4>{title}</h4>{(rows as [string, number][]).map(([label, value]) => <div key={label}><span>{label}</span><strong className={value > 0 ? 'has-pending' : 'is-clear'}>{number(value)}</strong></div>)}</div>)}</div><p className="rgq-governance-note"><Info size={13} aria-hidden="true" />Pendências de cadastro e rastreabilidade são evidências de governança; não representam, isoladamente, impacto no negócio.</p></section>
  const kpiPanel = <div className="rgq-kpis">{[['Cenários de testes', d.scenarioCount === null ? '—' : number(d.scenarioCount), 'Total considerado'], ['Aprovados', d.available ? number(d.counts.passed) : '—', 'Cenários aprovados'], ['Falhados', d.available ? number(d.counts.failed) : '—', 'Cenários falhados'], ['Restantes', d.available ? number(d.counts.not_run + d.counts.in_progress) : '—', 'Em andamento e não executados'], ['Aprovação', percent(d.approval), 'Aprovados entre executados'], ['Automação', percent(d.automation), 'Base com tipo informado'], ['Defeitos', number(d.bugs.length), 'Defeitos associados']].map(([label, value, note], index) => { const Icon = [ClipboardCheck, Check, X, Clock3, Target, Settings, Bug][index]; return <article className={`rgq-kpi rgq-kpi-${index}`} key={label}><div className="rgq-kpi-icon" aria-hidden="true"><Icon size={15} /></div><div className="rgq-kpi-content"><span>{label}</span><strong>{value}</strong><small>{note}</small></div>{index === 0 && d.execution !== null && <div className="rgq-kpi-execution"><div style={{ background: `conic-gradient(#18b78a ${Math.max(0, Math.min(100, d.execution))}%, #dce8f5 0)` }}><span>{percent(d.execution)}</span></div><small>Execução</small></div>}</article> })}</div>
  const dashboards = <section className="rgq-panorama" aria-label={'Dashboards de execu\u00e7\u00e3o'}><article className="rgq-panel"><h3>Execução de testes por status</h3><p>Distribuição dos cenários considerados</p>{([['Aprovados', d.counts.passed, '#17c784'], ['Não executados', d.counts.not_run, '#94a3b8'], ['Em andamento', d.counts.in_progress, '#3288f6'], ['Falhados', d.counts.failed, '#f04455']] as const).map(([label, value, color]) => <div className="rgq-status-row" key={label}><span>{label}</span><i><b style={{ width: `${d.counts.total ? value / d.counts.total * 100 : 0}%`, background: color }} /></i><strong>{d.available ? number(value) : '—'}</strong><small>{d.available && d.counts.total ? percent(value / d.counts.total * 100) : '—'}</small></div>)}</article><article className="rgq-panel rgq-rot-dashboard"><h3>Evolução diária da execução</h3><p>Última coleta salva de cada dia · {daily.length} referências</p><svg className="rgq-chart" viewBox="0 0 600 155" role="img" aria-label="Evolução diária de testes"><defs>{series.map(({ key, color }) => <linearGradient key={key} id={`rgq-gradient-${key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".23" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient>)}</defs>{[0, 1, 2, 3].map(tick => <g key={tick}><line x1="35" x2="565" y1={125 - tick * 100 / 3} y2={125 - tick * 100 / 3} stroke="#52627a" strokeOpacity=".4" /><text x="29" y={129 - tick * 100 / 3} textAnchor="end" fill="#a8bad2" fontSize="9">{number(Math.round(max * tick / 3))}</text></g>)}{series.flatMap(({ key }) => { const groups: { index: number; value: number }[][] = []; daily.forEach((point, index) => { const value = count(point, key); if (value === null) return; if (index === 0 || count(daily[index - 1], key) === null) groups.push([]); groups[groups.length - 1].push({ index, value }) }); return groups.filter(group => group.length > 1).map((group, index) => <path key={`${key}-${index}`} d={`M ${x(group[0].index)} 125 ${group.map(point => `L ${x(point.index)} ${y(point.value)}`).join(' ')} L ${x(group[group.length - 1].index)} 125 Z`} fill={`url(#rgq-gradient-${key})`} />) })}{series.map(({ key, name, color }) => <g key={key}>{daily.map((point, index) => { const value = count(point, key), previous = index ? count(daily[index - 1], key) : null; return value === null ? null : <g key={point.day}>{previous !== null && <line x1={x(index - 1)} y1={y(previous)} x2={x(index)} y2={y(value)} stroke={color} strokeWidth="2" />}<circle cx={x(index)} cy={y(value)} r="3" fill={color}><title>{`${point.day}: ${value} ${name}`}</title></circle></g> })}</g>)}{daily.map((point, index) => <text key={point.day} x={x(index)} y="146" textAnchor="middle" fill="#a8bad2" fontSize="9">{point.day.slice(8, 10)}/{point.day.slice(5, 7)}</text>)}</svg><div className="rgq-legend">{series.map(item => <span key={item.key}><i style={{ background: item.color }} />{item.name}</span>)}</div>{daily.some(point => !point.complete || !point.d.complete) && <small>Há coletas com dados parciais; compare a cobertura antes de interpretar as variações.</small>}</article></section>
  const defectsPanel = <section className="rgq-panel rgq-rot-defects rgq-defect-panorama" data-rgq-analysis><div className="rgq-defect-panorama-header"><div><h3>Situação atual dos defeitos</h3><p>Total e distribuição no recorte selecionado.</p></div><div className="rgq-tabs">{dimensions.map(([key, label]) => <button type="button" key={key} data-rgq-tab={key} aria-pressed={dimension === key} onClick={() => setDimension(key)}>{label}</button>)}</div></div><div className="rgq-defect-distribution">{dimensions.map(([key, label]) => <div key={key} data-rgq-panel={key} hidden={dimension !== key}><div className="rgq-distribution-head"><span>{label}</span><span>Quantidade</span><span>Participação</span></div>{distribution(key).map(([name, value], index) => <div className="rgq-distribution-row" key={name}><span><i style={{ background: key === 'status' ? corStatusDefeito(name) : key === 'priority' ? corSeveridade(name) : ['#3288f6', '#f7ad36', '#f04455', '#9864df', '#35c98c'][index % 5] }} />{name}</span><div><b style={{ width: `${d.bugs.length ? value / d.bugs.length * 100 : 0}%`, background: key === 'status' ? corStatusDefeito(name) : key === 'priority' ? corSeveridade(name) : ['#3288f6', '#f7ad36', '#f04455', '#9864df', '#35c98c'][index % 5] }} /></div><strong>{number(value)}</strong><small>{percent(d.bugs.length ? value / d.bugs.length * 100 : null)}</small></div>)}{!d.bugs.length && <p>Não há defeitos no recorte.</p>}</div>)}</div></section>
  const [executionStatusPanel, trendPanel] = dashboards.props.children as React.ReactNode[]
  const componentPanels: Record<ComponentId, React.ReactNode> = { indicators: kpiPanel, executive: executivePanel, executionStatus: executionStatusPanel, trend: trendPanel, defects: defectsPanel, records: recordsPanel, attention: attentionPanel, governance: governancePanel, teams: teamsPanel }
  const renderContext = (id: ContextId) => {
    const contextComponentIds = id === 'management' ? contextComponents.management.filter(component => component === 'records') : contextComponents[id]
    const active = contextComponentIds.filter(component => included.includes(component))
    if (id === 'execution') {
      const sidebar = contextComponents.management.filter(component => component !== 'records' && included.includes(component))
      if (!active.length && !sidebar.length) return null
      return <section className="rgq-context rgq-context-execution" data-rgq-context={id} key={id}><div className="rgq-results-workspace"><div className="rgq-context-content">{active.map(component => <div className={`rgq-component rgq-component-${component}`} key={component}>{componentPanels[component]}</div>)}</div>{sidebar.length > 0 && <aside className="rgq-results-sidebar" aria-label="Acompanhamento e governança">{sidebar.map(component => <div className={`rgq-component rgq-component-${component}`} key={component}>{componentPanels[component]}</div>)}</aside>}</div></section>
    }
    if (!active.length) return null
    return <section className={`rgq-context rgq-context-${id}`} data-rgq-context={id} key={id}><div className="rgq-context-content">{active.map(component => <div className={`rgq-component rgq-component-${component}`} key={component}>{componentPanels[component]}</div>)}</div></section>
  }
  const deadline = calcularPrazoSprint({ iteracao_id: detail.id, inicio: detail.scope.planned_start, fim: detail.scope.planned_end, atualizado_em: null })
  const dateLabel = (date: string | null) => date ? date.split('-').reverse().join('/') : ''
  const period = detail.scope.planned_start && detail.scope.planned_end ? `${dateLabel(detail.scope.planned_start)} \u2013 ${dateLabel(detail.scope.planned_end)}` : 'N\u00e3o definido'
  const hero = (exported = false) => <header className={`rot-hero rot-hero-horizontal${exported ? ' rgq-export-hero' : ''}`} data-rgq-hero><div className="rot-hero-identidades"><div className="rot-logo-slot rot-logo-ntt"><img data-rgq-logo src={logoUrl} alt="NTT DATA" /></div></div><div className="rot-hero-informacoes"><div className="rot-hero-eyebrow">{'RGQ \u00b7 RELAT\u00d3RIO GERENCIAL DE QUALIDADE'}</div><h1>{detail.name}</h1><div className="rot-hero-subtitulo">{scopeLabel} <span className="rot-hero-separador">|</span> {detail.scope.extent === 'project' ? 'Projeto completo' : 'Sprint selecionada'} <span className="rot-hero-separador">|</span> {'Per\u00edodo:'} {period}</div><div className="rot-hero-frase"><i aria-hidden="true" />{'\u201cQualidade n\u00e3o \u00e9 um ato. \u00c9 um h\u00e1bito.\u201d'}</div></div><div className="rot-hero-status"><div className="rot-hero-atualizacao"><span className="rot-hero-calendar" aria-hidden="true" /><div><small>{'\u00daltima atualiza\u00e7\u00e3o'}</small><strong>{managementDate(detail.snapshot.collected_at)}</strong></div></div><span className={`rot-hero-status-pill rot-hero-status-${deadline.estadoPrazo}`}><span aria-hidden="true">{'\u25cf'}</span>{deadline.statusPrazo}</span><small className="rot-hero-restante">{deadline.estadoPrazo === 'atraso' ? `${deadline.textoPrazo} de atraso` : deadline.textoPrazo}</small></div></header>
  return <div className="rot-overlay rgq-overlay" data-theme={theme}>
    <div className="rot-toolbar rgq-toolbar"><strong><FileText size={17} />Pré-visualização <small>RGQ</small></strong><div><button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button><span className="rgq-composition-anchor"><button type="button" onClick={() => setComposition(open => !open)} aria-expanded={composition} aria-controls="rgq-composition-panel"><SlidersHorizontal size={15} />Composição</button>{composition && <section className="rgq-composition" id="rgq-composition-panel" aria-label="Composição do relatório"><div className="rgq-composition-intro"><h3>Composição da prévia</h3><p>Reordene os contextos e selecione individualmente os componentes.</p></div><div className="rgq-composition-contexts">{contextOrder.map((context, index) => <fieldset key={context}><legend><span>{contextLabels[context]}</span><span><button type="button" aria-label={`Mover ${contextLabels[context]} para cima`} disabled={index === 0} onClick={() => moveContext(context, -1)}><ArrowUp size={13} /></button><button type="button" aria-label={`Mover ${contextLabels[context]} para baixo`} disabled={index === contextOrder.length - 1} onClick={() => moveContext(context, 1)}><ArrowDown size={13} /></button></span></legend>{contextComponents[context].map(component => <label key={component}><input type="checkbox" checked={included.includes(component)} onChange={() => setIncluded(current => current.includes(component) ? current.filter(item => item !== component) : [...current, component])} />{componentLabels[component]}</label>)}</fieldset>)}</div><div className="rgq-composition-note"><strong>Leitura gerencial</strong><p>Os componentes visíveis se reorganizam automaticamente.</p><small>As preferências ficam salvas neste navegador.</small></div></section>}</span><button type="button" onClick={() => void exportHtml()}><Download size={15} />Exportar HTML</button><button type="button" onClick={close}><ArrowLeft size={15} />Voltar ao Cockpit</button></div></div>
    {error && <p className="rgq-error" role="alert">{error}</p>}
    <div className="rgq-preview">{hero()}<div className="rgq-surface">
      <main ref={reportRef} className="rot-report rgq-report" data-theme={theme}>{hero(true)}<div className="rgq-report-body">{(!detail.snapshot.complete || !d.complete) && <div className="rgq-coverage">Dados parciais: {detail.snapshot.complete ? `${d.problems.length} plano(s) possuem dados de teste insuficientes ou inconsistentes.` : 'a coleta do Jira está incompleta.'} Base atual: {number(d.validPlans + d.emptyPlans + d.linkedPlans)} de {number(d.plans.length)} planos classificados; os indicadores representam somente os dados recebidos.</div>}{contextOrder.map(renderContext)}</div></main>
    </div></div>
  </div>
}
