import AtencoesDefeitosGerenciais from './AtencoesDefeitosGerenciais'
import { managementDefectAttention } from '../services/managementDefectAttention'
import { readManagementNavigation, saveManagementNavigation } from '../services/managementNavigation'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, Bug, CalendarDays, CheckCircle2, Eye, FileCheck2, FlaskConical, Layers, Link2, Play, RefreshCw, ShieldCheck, Users } from 'lucide-react'
import type { ManagementDetail, ManagementIssue } from '../services/management'
import { managementDate, saveManagementPeriod } from '../services/management'
import { managementIndicators, managementRole, managementMetricsProblem, cancelledManagementPlan } from '../services/managementIndicators'
import { managementGovernance } from '../services/managementGovernance'
import { calcularPrazoSprint } from '../services/prazoSprint'
import { corStatusDefeito } from '../services/rotDefectAnalysis'
import DefeitosGerenciais from './DefeitosGerenciais'
import EvolucaoGerencial from './EvolucaoGerencial'
import DetalhamentoGerencial from './DetalhamentoGerencial'
import RelatorioGerencial from './RelatorioGerencial'
import EscopoGerencial from './EscopoGerencial'
import ComparacaoTimesGerencial from './ComparacaoTimesGerencial'
import RegistrosGerenciais from './RegistrosGerenciais'
import '../styles/pages/Cockpit.css'
import '../styles/pages/CockpitGerencial.css'

type Props = { detail: ManagementDetail; busy: boolean; onVoltar: () => void; onConferir: () => void; onUpdate: () => void; onComplete: () => void; onPeriodSaved: (value: ManagementDetail) => void }
const format = (value: number) => value.toLocaleString('pt-BR')
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

export default function CockpitGerencial({ detail, busy, onVoltar, onConferir, onUpdate, onComplete, onPeriodSaved }: Props) {
  const periodRef = useRef<HTMLDivElement>(null)
  const coverageRef = useRef<HTMLDetailsElement>(null)
  const teamFilterRef = useRef<HTMLDetailsElement>(null)
  const [confirmComplete, setConfirmComplete] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [periodOpen, setPeriodOpen] = useState(false)
  const [periodStart, setPeriodStart] = useState(detail.scope.planned_start || '')
  const [periodEnd, setPeriodEnd] = useState(detail.scope.planned_end || '')
  const [periodError, setPeriodError] = useState('')
  const [periodBusy, setPeriodBusy] = useState(false)
  useEffect(() => {
    if (!periodOpen) return
    const closeOutside = (event: PointerEvent) => { if (periodRef.current && !periodRef.current.contains(event.target as Node)) setPeriodOpen(false) }
    const closeEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setPeriodOpen(false) }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeEscape)
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', closeEscape) }
  }, [periodOpen])
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const filter = teamFilterRef.current
      if (filter?.open && !filter.contains(event.target as Node)) filter.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  const [attentionId, setAttentionId] = useState('')
  const [teamsSelected, updateTeamsSelected] = useState<string[] | null>(() => {
    const saved = readManagementNavigation(`${detail.id}:team`)
    if (!saved) return null
    try {
      const parsed = JSON.parse(saved)
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.selected)) return parsed.selected.filter((value: unknown) => typeof value === 'string')
      return Array.isArray(parsed) && parsed.length > 0 ? parsed.filter(value => typeof value === 'string') : null
    }
    catch { return [saved] }
  })
  function setTeamsSelected(values: string[]) { updateTeamsSelected(values); saveManagementNavigation(`${detail.id}:team`, JSON.stringify({ selected: values })) }
  const [view, updateView] = useState(() => { const saved = readManagementNavigation(`${detail.id}:view`); return ['geral', 'evolucao', 'detalhes', 'defeitos', 'registros'].includes(saved) ? saved : 'geral' })
  function setView(value: string) { if (value !== 'detalhes') setDetailRole(''); updateView(value); saveManagementNavigation(`${detail.id}:view`, value) }
  const [focus, updateFocus] = useState(() => readManagementNavigation(`${detail.id}:focus`) || 'Demandas')
  function setFocus(value: string) { updateFocus(value); saveManagementNavigation(`${detail.id}:focus`, value) }
  const [detailRole, setDetailRole] = useState('')
  const all = detail.snapshot.issues
  const eligible = all.filter(item => !cancelledManagementPlan(item))
  const teams = [...new Map(eligible.map(item => [item.team_id, item.team_name])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
  const selectedTeamIds = teamsSelected ?? teams.map(([id]) => id)
  function toggleTeam(value: string) { setTeamsSelected(selectedTeamIds.includes(value) ? selectedTeamIds.filter(id => id !== value) : [...selectedTeamIds, value]) }
  const team = teamsSelected === null ? '' : teamsSelected.length === 0 ? '__none__' : teamsSelected.join('|')
  const scopedItems = teamsSelected === null ? all : all.filter(item => teamsSelected.includes(item.team_id))
  const d = managementIndicators(scopedItems)
  const items = d.items
  const linked = (item: ManagementIssue, role: string) => {
    const related = new Set<string>()
    for (const relation of detail.snapshot.relationships || []) {
      if (relation.origem === item.key) related.add(relation.destino)
      if (relation.destino === item.key) related.add(relation.origem)
    }
    if (item.parent_key) related.add(item.parent_key)
    for (const other of all) if (other.parent_key === item.key) related.add(other.key)
    return all.some(other => related.has(other.key) && managementRole(other) === role)
  }
  const governance = managementGovernance(scopedItems)
  const unassigned = items.filter(item => !item.assignee?.trim())
  const missingStatus = items.filter(item => !item.status?.trim())
  const storiesWithoutPlans = items.filter(item => managementRole(item) === 'story' && !linked(item, 'test_plan'))
  const bugsWithoutTraceability = d.bugs.filter(item => !linked(item, 'story') && !linked(item, 'test_plan'))
  const governanceAttentionTotal = governance.plansWithoutOwner.length + governance.plansWithoutReporter.length + governance.plansWithoutCategories.length + governance.plansWithoutMappingOwner.length + governance.plansWithoutMappingStatus.length + governance.plansWithoutQuarter.length + governance.plansWithoutPriority.length + governance.plansWithoutScenarios.length + governance.plansWithUnavailableScenarios.length + governance.bugsWithoutOwner.length + governance.bugsWithoutReporter.length + governance.bugsWithoutCategories.length + governance.bugsWithoutDeveloper.length + governance.bugsWithoutCause.length + governance.bugsWithoutPriority.length
  const traceabilityAttentionTotal = storiesWithoutPlans.length + bugsWithoutTraceability.length
  const visibleTeams = teams.filter(([id]) => teamsSelected === null || teamsSelected.includes(id))
  const teamSelectionLabel = selectedTeamIds.length === teams.length ? 'Todos selecionados' : selectedTeamIds.length === 0 ? 'Nenhum selecionado' : selectedTeamIds.length === 1 ? teams.find(([id]) => id === selectedTeamIds[0])?.[1] || '1 time selecionado' : `${selectedTeamIds.length} times selecionados`
  const value = (field: keyof typeof d.counts) => d.available ? d.counts[field].toLocaleString('pt-BR') : '—'
  const plannedDate = (value: string | null) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : null
  const start = plannedDate(detail.scope.planned_start), end = plannedDate(detail.scope.planned_end)
  const periodLabel = start && end ? `${start} a ${end}` : start ? `Início: ${start}` : end ? `Fim: ${end}` : 'Sem período informado'
  const deadline = calcularPrazoSprint({ iteracao_id: detail.id, inicio: detail.scope.planned_start, fim: detail.scope.planned_end, atualizado_em: null })
  async function savePeriod(clear = false) {
    const startValue = clear ? '' : periodStart, endValue = clear ? '' : periodEnd
    if ((!startValue && endValue) || (startValue && !endValue) || (startValue && endValue < startValue)) { setPeriodError('Informe in\u00edcio e fim v\u00e1lidos ou deixe os dois campos vazios.'); return }
    setPeriodBusy(true); setPeriodError('')
    try { const saved = await saveManagementPeriod(detail, startValue || null, endValue || null); setPeriodOpen(false); onPeriodSaved(saved) }
    catch (error) { setPeriodError(error instanceof Error ? error.message : 'N\u00e3o foi poss\u00edvel salvar o per\u00edodo.') }
    finally { setPeriodBusy(false) }
  }
  const root = all.find(item => item.key === detail.scope.root_key)
  function showDetails(next = 'Demandas') {
    const nextRole = ({ 'Épicos': 'epic', 'Histórias': 'story', 'Planos de teste': 'test_plan', 'Defeitos associados': 'bug' } as Record<string, string>)[next] || ''
    setDetailRole(nextRole)
    setFocus(nextRole ? 'Demandas' : next)
    setView('detalhes')
  }
  const scope = [[Users, 'Times', d.teamCount, 'Demandas'], [Layers, 'Épicos', d.epics, 'Épicos'], [BookOpen, 'Histórias', d.stories, 'Histórias'], [FileCheck2, 'Planos de teste', d.plans.length, 'Planos de teste'], [FlaskConical, 'Cenários', d.scenarioCount === null ? '—' : d.scenarioCount, 'Planos de teste'], [Bug, 'Defeitos', d.bugs.length, 'Defeitos associados']] as const
  const scopeItems = scope.map(([Icon, label, count, target]) => ({ Icon, label, count, target }))
  const scopeTitle = `Escopo ${root && managementRole(root) === 'initiative' ? 'da iniciativa' : 'do acompanhamento'}`
  const scopeInfo = `${d.items.length} demandas: ${d.items.filter(item => managementRole(item) === 'initiative').length} ${d.items.filter(item => managementRole(item) === 'initiative').length === 1 ? 'iniciativa' : 'iniciativas'} · ${d.tasks} tarefas · ${d.other} outros tipos, além dos tipos acima.${d.unassigned > 0 ? ` ${d.unassigned} demandas sem time informado (não contam como time).` : ''}${d.cancelledPlans.length > 0 ? ` ${d.cancelledPlans.length} planos cancelados desconsiderados.` : ''}`
  const distribution = [['passed', 'Aprovados'], ['failed', 'Falhados'], ['in_progress', 'Em andamento'], ['not_run', 'Não executados']] as const
  const governanceFocus: Record<string, ManagementIssue[]> = { 'TPs sem responsável': governance.plansWithoutOwner, 'TPs sem relator': governance.plansWithoutReporter, 'TPs sem categorias': governance.plansWithoutCategories, 'TPs sem mapeamento de CT': governance.plansWithoutMappingOwner, 'TPs sem status do mapeamento': governance.plansWithoutMappingStatus, 'TPs sem quarter': governance.plansWithoutQuarter, 'TPs sem prioridade': governance.plansWithoutPriority, 'Defeitos sem responsável': governance.bugsWithoutOwner, 'Defeitos sem relator': governance.bugsWithoutReporter, 'Defeitos sem categorias': governance.bugsWithoutCategories, 'Defeitos sem desenvolvedor': governance.bugsWithoutDeveloper, 'Defeitos sem causa raiz recebida': governance.bugsWithoutCause, 'Defeitos sem prioridade': governance.bugsWithoutPriority, 'TPs sem cenários': governance.plansWithoutScenarios, 'TPs com dados de cenários indisponíveis': governance.plansWithUnavailableScenarios }
  const detailItems = governanceFocus[focus] ?? (focus === 'Sem responsável informado' ? unassigned : focus === 'Sem status informado' ? missingStatus : focus === 'Histórias sem plano recebido' ? storiesWithoutPlans : focus === 'Defeitos sem US ou plano recebido' ? bugsWithoutTraceability : focus === 'Planos com falhas' ? d.plans.filter(item => managementIndicators([item]).counts.failed > 0) : focus === 'Planos cancelados' ? d.cancelledPlans : focus === 'Planos com lacunas' ? d.plans.filter(item => managementMetricsProblem(item) !== null) : items)
  const quality = [[Play, 'Execução', percent(d.execution), d.execution !== null ? `${format(d.counts.passed + d.counts.failed)} de ${format(d.counts.total)} cenários` : d.available ? 'Sem cenários com resultados' : 'Resultados indisponíveis'], [CheckCircle2, 'Aprovação', percent(d.approval), d.approval !== null ? `${format(d.counts.passed)} de ${format(d.counts.passed + d.counts.failed)} executados` : d.available ? 'Nenhum teste executado' : 'Resultados indisponíveis'], [Layers, 'Automação', percent(d.automation), d.available ? `${value('automated')} automatizados · ${value('manual')} manuais${d.linkedScenarios ? ` · ${format(d.linkedScenarios)} sem tipo` : ''}` : 'Resultados indisponíveis']] as const
  return <section className="qh-v3 qh-management-cockpit" aria-label="Cockpit gerencial">
    <header className="qh-v3-titlebar qh-manager-header"><div className="qh-manager-header-heading"><div className="qh-v3-eyebrow">QUALIDADE / ACOMPANHAMENTO ATIVO</div><div className="qh-manager-header-title"><h2>{detail.name}</h2><button type="button" className="qh-manager-report" onClick={() => setReportOpen(true)}><Eye size={14} />Pré-visualizar RGQ</button></div><p>{detail.scope.root_key || 'Por times'}{root ? ` · ${root.issue_type}` : ''} · {detail.scope.extent === 'project' ? 'Projeto completo' : `Sprint ${detail.scope.sprint_id}`}</p></div><div className="qh-management-cockpit-actions qh-v3-header-actions"><div className={`qh-v3-prazo-grupo is-${deadline.estadoPrazo}`}><span className={`qh-v3-active qh-v3-prazo-status is-${deadline.estadoPrazo}`} title="Estado do prazo planejado">{deadline.statusPrazo}</span>{deadline.estadoPrazo === 'agendada' ? <span className="qh-v3-prazo-agendado">{deadline.textoPrazo}</span> : deadline.estadoPrazo !== 'indefinido' && <div className={`qh-v3-sprint-progress is-${deadline.estadoPrazo}`} aria-label="Progresso do período planejado"><div className="qh-v3-progress-track" role="progressbar" aria-label="Tempo planejado transcorrido" aria-valuemin={0} aria-valuemax={100} aria-valuenow={deadline.percentualTempo}><span style={{ width: `${deadline.percentualTempo}%` }} /></div><span>{deadline.textoPrazo}</span></div>}</div><div className="qh-manager-period-wrap qh-v3-periodo" ref={periodRef}><button type="button" className="qh-v3-periodo-trigger" title="Consultar ou editar período planejado" aria-label="Consultar ou editar período planejado" disabled={busy || periodBusy} aria-expanded={periodOpen} onClick={() => { setPeriodStart(detail.scope.planned_start || ''); setPeriodEnd(detail.scope.planned_end || ''); setPeriodError(''); setPeriodOpen(!periodOpen) }}><CalendarDays size={17} /></button>{periodOpen && <div className="qh-manager-period-editor"><strong>Período planejado</strong><p>{periodLabel}</p><p>Informativo; não filtra os dados coletados.</p><label>Início planejado<input type="date" value={periodStart} onChange={event => setPeriodStart(event.target.value)} /></label><label>Fim previsto<input type="date" value={periodEnd} onChange={event => setPeriodEnd(event.target.value)} /></label>{periodError && <p role="alert">{periodError}</p>}<div><button type="button" disabled={periodBusy} onClick={() => void savePeriod()}>{periodBusy ? 'Salvando...' : 'Salvar período'}</button><button type="button" disabled={periodBusy} onClick={() => void savePeriod(true)}>Sem período</button><button type="button" disabled={periodBusy} onClick={() => setPeriodOpen(false)}>Cancelar</button></div></div>}</div><div className="qh-manager-sync qh-v3-sync-panel"><span className="qh-v3-sync-info"><span className="qh-manager-sync-date"><small>Última coleta</small><strong>{managementDate(detail.snapshot.collected_at)}</strong></span></span><button type="button" disabled={busy} onClick={onUpdate}><RefreshCw size={14} />{busy ? 'Consultando...' : 'Atualizar dados'}</button></div></div></header>
    <div className="qh-manager-collection-line"><div className="qh-management-cockpit-metadata">{!d.complete ? <details key={team} ref={coverageRef} className="qh-management-cockpit-coverage"><summary><span className="qh-management-cockpit-base-badge">{d.problems.length > 0 ? 'Test plan sem dados de teste' : 'Cobertura dos dados'}</span>Ver cobertura dos dados</summary><div className="qh-management-cockpit-coverage-panel"><strong>Cobertura dos dados de testes</strong><p>{d.validPlans} de {d.plans.length} planos com resultados de execução · {d.emptyPlans} sem cenários vinculados · {d.linkedPlans} com cenários considerados não executados por padrão · {d.missingPlans} sem informação suficiente · {Math.max(0, d.problems.length - d.linkedPlans - d.missingPlans)} inconsistentes. {d.cancelledPlans.length} planos cancelados desconsiderados. Os percentuais usam os {format(d.counts.total)} cenários com resultados; não representam o total da iniciativa.</p><button type="button" className="qh-management-cockpit-link" onClick={event => { const disclosure = event.currentTarget.closest('details'); if (disclosure) disclosure.open = false; showDetails('Planos com lacunas') }}>Conferir planos com lacunas<ArrowRight size={14} /></button>{d.linkedScenarios > 0 && <p>Há ainda {d.linkedScenarios} cenários cujo resumo de resultados não foi retornado pela coleta.</p>}{d.validPlans > 0 && <details><summary>Totais conhecidos de {d.validPlans} planos (parciais)</summary><p>{d.counts.total} cenários · {d.counts.passed} aprovados · {d.counts.failed} falhados · {d.counts.in_progress} em andamento · {d.counts.not_run} não executados. Estes valores não representam o total do recorte.</p></details>}</div></details> : <small>{format(d.items.length)} demandas consideradas{d.cancelledPlans.length > 0 && ` · ${d.cancelledPlans.length} planos cancelados desconsiderados`}</small>}</div></div>
    {!detail.snapshot.complete && <div className="qh-v3-query-strip" role="status">Coleta parcial. Totais limitados aos dados recebidos. <button type="button" onClick={onConferir}>Conferir partes indisponíveis</button></div>}
    <div className="qh-manager-view-toolbar"><div className="qh-v3-dashboard-tabs" role="tablist" aria-label="Visão do dashboard gerencial">{[['geral', 'Visão geral'], ['evolucao', 'Evolução diária'], ['detalhes', 'Governança'], ['defeitos', 'Defeitos'], ['registros', 'Registros gerenciais']].map(([id, label]) => <button type="button" key={id} id={`gestao-tab-${id}`} role="tab" aria-selected={view === id} aria-controls="gestao-dashboard-panel" className={view === id ? 'active' : ''} onClick={() => setView(id)}>{label}</button>)}</div><div className="qh-manager-team-filter"><span>Time</span><details ref={teamFilterRef}><summary>{teamSelectionLabel}</summary><div className="qh-manager-team-options" onWheel={event => event.stopPropagation()}><div className="qh-manager-team-bulk-actions"><button type="button" onClick={() => setTeamsSelected(teams.map(([id]) => id))}>Selecionar todos</button><button type="button" onClick={() => setTeamsSelected([])}>Desmarcar todos</button></div><div className="qh-manager-team-list">{teams.map(([id, name]) => <label key={id}><input type="checkbox" checked={selectedTeamIds.includes(id)} onChange={() => toggleTeam(id)} />{name}</label>)}</div></div></details></div></div>
    <div id="gestao-dashboard-panel" role="tabpanel" aria-labelledby={`gestao-tab-${view}`} className="qh-management-cockpit-panel">
      {(view === 'geral' || view === 'evolucao' || view === 'defeitos' || view === 'registros') && (
        <EscopoGerencial title={scopeTitle} items={scopeItems} infoLabel={`Informações do escopo: ${format(d.items.length)} demandas`} info={scopeInfo} onSelect={showDetails} />
      )}
      {view === 'registros' ? <RegistrosGerenciais followupId={detail.id} referencia={detail.version} /> : view === 'defeitos' ? <DefeitosGerenciais detail={detail} key={`${team}:${attentionId}`} initialAttention={attentionId} items={scopedItems} /> : view === 'evolucao' ? <EvolucaoGerencial detail={detail} team={team} onCoverage={!d.complete ? () => { const target = coverageRef.current; if (target) { target.open = true; target.scrollIntoView({ behavior: 'smooth', block: 'center' }); target.querySelector('summary')?.focus() } } : undefined} /> : view === 'detalhes' ? <DetalhamentoGerencial key={detailRole} detail={detail} items={detailItems} governanceItems={scopedItems} focus={focus} initialRole={detailRole} onFocus={setFocus} /> : <>
        <div className="qh-management-cockpit-overview"><section className="qh-v3-card qh-manager-overview-feature is-quality"><div className="qh-manager-overview-feature-title"><span><CheckCircle2 size={18} /></span><h3>Qualidade dos testes</h3></div><div className="qh-management-cockpit-quality">{quality.map(([Icon, label, number, note]) => <div key={label} className="qh-v3-kpi"><div className="qh-v3-kpi-icon"><Icon size={20} /></div><div className="qh-v3-kpi-content"><span className="qh-v3-kpi-title">{label}</span><strong className="qh-v3-kpi-value">{number}</strong><small className="qh-v3-kpi-description">{note}</small></div></div>)}</div><div className="qh-management-cockpit-scenarios"><h4>{d.available ? `Distribuição dos ${value('total')} cenários considerados` : 'Distribuição dos cenários'}</h4>{d.available && d.counts.total > 0 ? <div className="qh-management-cockpit-stack" role="img" aria-label={distribution.map(([key, label]) => `${d.counts[key]} ${label}`).join(', ')}>{distribution.map(([key, label]) => <span key={key} className={`is-${key}`} style={{ width: `${d.counts[key] / d.counts.total * 100}%` }} title={`${d.counts[key]} ${label}`} />)}</div> : <p>Distribuição indisponível: sem resultados completos ou denominador válido.</p>}<div className="qh-management-cockpit-legend">{distribution.map(([key, label]) => key === 'failed' && d.available && d.counts.failed > 0 ? <button key={key} type="button" className="qh-manager-failed-legend" title="Ver planos com falhas" onClick={() => showDetails('Planos com falhas')}><i className={`is-${key}`} /><strong>{value(key)}</strong>{label}<Eye size={14} strokeWidth={1.8} aria-hidden="true" /></button> : <span key={key}><i className={`is-${key}`} /><strong>{value(key)}</strong>{label}</span>)}</div></div></section>
        <section className="qh-v3-card qh-manager-overview-feature is-defects"><div className="qh-v3-sectiontitle"><div className="qh-manager-overview-feature-title"><span><AlertTriangle size={18} /></span><h3>Defeitos e pontos de atenção</h3></div><button className="qh-management-cockpit-link" type="button" onClick={() => { setAttentionId(''); setView('defeitos') }}>Ver detalhes<ArrowRight size={14} /></button></div><div className="qh-management-cockpit-defects"><div className="qh-manager-defects-total"><strong>{d.bugs.length}</strong><small>Total</small></div><div className="qh-management-cockpit-statuses">{d.statuses.map(([status, count]) => <div key={status} style={{ '--status-color': corStatusDefeito(status) } as CSSProperties}><strong>{format(count)}</strong><small>{status}</small></div>)}</div></div><AtencoesDefeitosGerenciais variant="compact" groups={managementDefectAttention(scopedItems, detail.snapshot.collected_at)} onSelect={group => { setAttentionId(group.id); setView('defeitos') }} /></section></div>
        <div className="qh-management-cockpit-columns qh-management-cockpit-assurance">
          <section className="qh-v3-card qh-manager-assurance-card is-governance">
            <header className="qh-manager-assurance-hero"><span className="qh-manager-assurance-icon"><ShieldCheck size={18} /></span><div><h3>Governança de qualidade</h3><p>Lacunas de governança e rastreabilidade no recorte selecionado.</p></div><div className="qh-manager-assurance-total"><strong>{format(governanceAttentionTotal + traceabilityAttentionTotal)}</strong><span>ocorrências para revisão</span></div></header>
            <div className="qh-management-governance-groups">{[
              { title: 'Planos de teste', Icon: FileCheck2, total: governance.plans.length, rows: [['Sem responsável informado', governance.plansWithoutOwner.length, 'TPs sem responsável'], ['Sem relator informado', governance.plansWithoutReporter.length, 'TPs sem relator'], ['Sem categorias', governance.plansWithoutCategories.length, 'TPs sem categorias'], ['Sem responsável pelo mapeamento de CT', governance.plansWithoutMappingOwner.length, 'TPs sem mapeamento de CT'], ['Sem status do mapeamento', governance.plansWithoutMappingStatus.length, 'TPs sem status do mapeamento'], ['Sem quarter', governance.plansWithoutQuarter.length, 'TPs sem quarter'], ['Sem prioridade', governance.plansWithoutPriority.length, 'TPs sem prioridade'], ['Sem cenários identificados', governance.plansWithoutScenarios.length, 'TPs sem cenários'], ['Dados de cenários indisponíveis ou inconsistentes', governance.plansWithUnavailableScenarios.length, 'TPs com dados de cenários indisponíveis']] },
              { title: 'Defeitos', Icon: Bug, total: governance.bugs.length, rows: [['Sem responsável informado', governance.bugsWithoutOwner.length, 'Defeitos sem responsável'], ['Sem relator informado', governance.bugsWithoutReporter.length, 'Defeitos sem relator'], ['Sem categorias', governance.bugsWithoutCategories.length, 'Defeitos sem categorias'], ['Sem desenvolvedor', governance.bugsWithoutDeveloper.length, 'Defeitos sem desenvolvedor'], ['Causa raiz não informada ou não recebida', governance.bugsWithoutCause.length, 'Defeitos sem causa raiz recebida'], ['Sem prioridade', governance.bugsWithoutPriority.length, 'Defeitos sem prioridade']] },
            ].map(group => <div key={group.title} className="qh-management-governance-group"><h4><span><group.Icon size={16} />{group.title}</span><small>{format(group.total)} no recorte</small></h4>{group.rows.filter(([, count]) => Number(count) > 0).map(([label, count, target]) => <button type="button" key={String(target)} onClick={() => showDetails(String(target))}><span>{label}</span><strong>{format(Number(count))}</strong><ArrowRight size={14} /></button>)}</div>)}
              <div className="qh-management-governance-group qh-management-governance-traceability">
                <h4><span><Link2 size={16} />Rastreabilidade</span><small>{format(traceabilityAttentionTotal)} no recorte</small></h4>
                <div className="qh-management-cockpit-trace-links">
                  <button type="button" onClick={() => showDetails('Histórias sem plano recebido')}><span className="qh-manager-trace-icon"><BookOpen size={16} /></span><span>Histórias sem plano de teste recebido</span><strong>{format(storiesWithoutPlans.length)}</strong><ArrowRight size={14} /></button>
                  <button type="button" onClick={() => showDetails('Defeitos sem US ou plano recebido')}><span className="qh-manager-trace-icon"><Bug size={16} /></span><span>Defeitos sem US ou Test Plan recebido</span><strong>{format(bugsWithoutTraceability.length)}</strong><ArrowRight size={14} /></button>
                </div>
              </div>
            </div>
            <p className="qh-management-cockpit-assurance-note">Planos cancelados são desconsiderados. Causa raiz vazia pode indicar campo não recebido; dados indisponíveis não são contados como ausência de cenários.{!detail.snapshot.complete && ' Coleta parcial: os totais podem estar incompletos.'}</p>
          </section>
        </div>
        <ComparacaoTimesGerencial teams={visibleTeams} items={scopedItems} onSelectTeam={id => setTeamsSelected([id])} />
      </>}
    </div>
    {reportOpen && <RelatorioGerencial detail={detail} items={scopedItems} team={team} close={() => setReportOpen(false)} />}
    <footer className="qh-manager-footer"><button type="button" onClick={onVoltar} disabled={busy}><ArrowLeft size={14} />Voltar à lista</button><button type="button" className="qh-manager-footer-complete" disabled={busy} onClick={() => setConfirmComplete(true)}><CheckCircle2 size={14} />Concluir acompanhamento</button></footer>
    {confirmComplete && <div className="qh-manager-confirm-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setConfirmComplete(false) }}><section className="qh-v3-card qh-manager-confirm" role="dialog" aria-modal="true" aria-labelledby="qh-complete-title" aria-describedby="qh-complete-description" onKeyDown={event => { if (event.key === 'Escape' && !busy) setConfirmComplete(false) }}><h3 id="qh-complete-title">Concluir acompanhamento?</h3><p id="qh-complete-description">O acompanhamento será movido para o histórico e poderá ser reaberto depois.</p><div><button type="button" autoFocus disabled={busy} onClick={() => setConfirmComplete(false)}>Cancelar</button><button type="button" className="qh-manager-footer-complete" disabled={busy} onClick={() => { setConfirmComplete(false); onComplete() }}>Sim, concluir</button></div></section></div>}
  </section>
}
