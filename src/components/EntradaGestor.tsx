import { useEffect, useState } from 'react'
import { readManagementNavigation, saveManagementNavigation } from '../services/managementNavigation'
import { ClipboardCheck, Plus, Settings2, Search, FileText, RotateCcw, Info, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useConsultaRecurso } from '../services/useConsultaRecurso'
import { listManagement, getManagement, transitionManagement, refreshManagement, managementDate, managementDay, managementStates } from '../services/management'
import type { ManagementSummary, ManagementDetail, ManagementUpdate } from '../services/management'
import NovoAcompanhamento from './NovoAcompanhamento'
import ConferenciaGerencial from './ConferenciaGerencial'
import CockpitGerencial from './CockpitGerencial'
import '../styles/pages/Gestao.css'
import '../styles/pages/CentralRevisaoNovaIteracao.css'

type Props = { secao: 'inicio' | 'central-revisao'; novo: boolean; onNovo: () => void; onVoltar: () => void; onConfigurar: () => void; onInicio: () => void; onCentral: () => void }
let cachedActiveDetail: ManagementDetail | null = null

function TimesResumo({ item }: { item: ManagementSummary }) {
  const [open, setOpen] = useState(false)
  const teams = item.available_teams.filter(team => item.scope.selected_team_ids == null || item.scope.selected_team_ids.includes(team.id))
  return <div className="qh-management-team-summary">
    <span title={teams.slice(0, 2).map(team => team.name).join(', ')}>{teams.slice(0, 2).map(team => team.name).join(', ') || 'Indisponível'}</span>
    {teams.length > 2 && <button type="button" className="qh-management-more-teams" onClick={() => setOpen(true)} aria-label={`Ver os ${teams.length} times de ${item.name}`}>+{teams.length - 2} times</button>}
    {open && <div className="qh-management-dialog" role="dialog" aria-modal="true" aria-label={`Times de ${item.name}`} onKeyDown={event => { if (event.key === 'Escape') setOpen(false) }}><section className="qh-settings-block"><h3>Times envolvidos</h3><p>{item.name} · {teams.length} times</p><ul className="qh-management-team-summary-list">{teams.map(team => <li key={team.id}>{team.name}</li>)}</ul><button type="button" autoFocus onClick={() => setOpen(false)}>Fechar</button></section></div>}
  </div>
}

export default function EntradaGestor({ secao, novo, onNovo, onVoltar, onConfigurar, onInicio, onCentral }: Props) {
  const central = secao === 'central-revisao'
  const [restoreId] = useState(() => !central && !novo ? readManagementNavigation('followup') : '')
  const restoredCache = restoreId && cachedActiveDetail?.id === restoreId ? cachedActiveDetail : null
  const [detail, setDetail] = useState<ManagementDetail | null>(restoredCache), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(Boolean(restoreId && !restoredCache))
  const consulta = useConsultaRecurso(restoring || detail ? null : 'acompanhamentos-gerenciais', listManagement)
  const [conference, setConference] = useState(false)
  const [cockpitUpdate, setCockpitUpdate] = useState<ManagementUpdate | null>(null)
  const [history, setHistory] = useState(false), [query, setQuery] = useState(''), [mode, setMode] = useState(''), [teamQuery, setTeamQuery] = useState('')
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [page, setPage] = useState(0)
  useEffect(() => {
    if (central || novo) return
    const id = restoreId
    if (!id) return
    let cancelled = false
    getManagement(id).then(value => {
      if (!cancelled && value.status === 'active') { cachedActiveDetail = value; setDetail(value) }
    }).catch(() => { if (!cancelled) { cachedActiveDetail = null; saveManagementNavigation('followup', '') } })
      .finally(() => { if (!cancelled) setRestoring(false) })
    return () => { cancelled = true }
  }, [central, novo, restoreId])
  function leaveCockpit() { cachedActiveDetail = null; saveManagementNavigation('followup', ''); setDetail(null) }
  function changed(value: ManagementDetail) { cachedActiveDetail = value.status === 'active' ? value : null; saveManagementNavigation('followup', value.status === 'active' ? value.id : ''); setDetail(value); setConference(false); setCockpitUpdate(null); consulta.tentarNovamente(); onVoltar() }
  async function cockpitAction(action: 'update' | 'complete') {
    if (!detail || busy) return
    setBusy(true); setError('')
    try {
      if (action === 'update') {
        const result = await refreshManagement(detail)
        if ('snapshot' in result) changed(result)
        else { setCockpitUpdate(result); setConference(true) }
      }
      else changed(await transitionManagement(detail, 'complete'))
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Operação indisponível.') }
    finally { setBusy(false) }
  }
  async function open(item: ManagementSummary) {
    setBusy(true); setError('')
    try { const value = await getManagement(item.id); cachedActiveDetail = value.status === 'active' ? value : null; saveManagementNavigation('followup', value.status === 'active' ? value.id : ''); setDetail(value); setConference(false) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Falha ao consultar.') }
    finally { setBusy(false) }
  }
  async function transition(item: ManagementSummary, action: 'activate' | 'reopen') {
    setBusy(true); setError('')
    try { changed(await transitionManagement(item, action)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Falha ao alterar acompanhamento.') }
    finally { setBusy(false) }
  }
  if (novo) return <NovoAcompanhamento onSaved={changed} onVoltar={() => { consulta.tentarNovamente(); onVoltar() }} onConfigurar={onConfigurar} />
  if (restoring) return <section className="qh-management qh-management-restoring" role="status"><span className="qh-management-restoring-spinner" aria-hidden="true" /><strong>Restaurando Cockpit...</strong><p>Carregando o último acompanhamento aberto.</p></section>
  if (detail?.status === 'active' && !central && !conference) return <><CockpitGerencial key={`${detail.id}:${detail.version}`} detail={detail} busy={busy} onVoltar={leaveCockpit} onConferir={() => { setCockpitUpdate(null); setConference(true) }} onUpdate={() => void cockpitAction('update')} onComplete={() => void cockpitAction('complete')} onPeriodSaved={value => { cachedActiveDetail = value; setDetail(value); consulta.tentarNovamente() }} />{error && <p role="alert">{error}</p>}</>
  if (detail) return <ConferenciaGerencial key={`${detail.id}:${detail.version}`} backLabel={detail.status === 'active' && conference ? 'Voltar ao Cockpit' : undefined} initialUpdate={cockpitUpdate} detail={detail} central={central} onChange={changed} onVoltar={() => { if (detail.status === 'active' && conference) { setConference(false); setCockpitUpdate(null) } else setDetail(null) }} onInicio={onInicio} />
  // Datas filtram criação dos registros locais, nunca compõem a busca Jira.
  const visible = (consulta.dados ?? []).filter(item => (central ? history ? item.status !== 'review' : item.status === 'review' : history ? item.status === 'completed' : item.status === 'active' || item.status === 'consolidated')
    && item.name.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')) && (!mode || item.scope.mode === mode)
    && (!teamQuery || item.available_teams.some(team => team.name.toLocaleLowerCase('pt-BR').includes(teamQuery.toLocaleLowerCase('pt-BR'))))
    && (!from || managementDay(item.created_at) >= from) && (!to || managementDay(item.created_at) <= to))
  const pages = Math.max(1, Math.ceil(visible.length / 10)), current = Math.min(page, pages - 1)
  return <section className="qh-management qh-management-list"><header className="qh-management-heading"><div><span className="hub-section-label">ACOMPANHAMENTO DE QUALIDADE</span><h2>{central ? 'Revisões de acompanhamentos' : 'Acompanhamentos'}</h2><p>{central ? 'Confira e consolide as buscas deste cliente.' : 'Consulte e gerencie os acompanhamentos do cliente selecionado.'}</p></div><button type="button" className="qh-management-new" onClick={onNovo}><Plus size={14} />Novo acompanhamento</button></header>
    <div className="qh-management-tabs" role="group" aria-label={central ? 'Revisões' : 'Acompanhamentos'}><button type="button" aria-pressed={!history} onClick={() => { setHistory(false); setPage(0) }}>{central ? 'Pendentes' : 'Ativos'}</button><button type="button" aria-pressed={history} onClick={() => { setHistory(true); setPage(0) }}>Histórico</button></div>
    <section className="qh-settings-block"><div className="qh-management-card-heading"><div><h3>{central ? history ? 'Histórico de revisões' : 'Revisões em aberto' : history ? 'Acompanhamentos concluídos' : 'Ativos e disponíveis para ativação'}</h3><p>{central ? history ? 'Consulte as revisões consolidadas deste cliente.' : 'Acompanhamentos aguardando conferência e consolidação.' : history ? 'Consulte as informações salvas ou reabra um acompanhamento.' : 'Consulte os acompanhamentos ativos ou prontos para ativar.'}</p></div><span className="qh-management-count" aria-label={`${visible.length} registros`}>{visible.length}</span></div>
      <div className="qh-management-filters"><label>Buscar acompanhamento<span className="qh-management-search"><Search size={15} aria-hidden="true" /><input value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} placeholder="Nome do acompanhamento..." /></span></label><label>Tipo<select value={mode} onChange={e => { setMode(e.target.value); setPage(0) }}><option value="">Todos os tipos</option><option value="demand">Por demanda</option><option value="teams">Por times</option></select></label><label>Time<select value={teamQuery} onChange={e => { setTeamQuery(e.target.value); setPage(0) }}><option value="">Todos os times</option>{[...new Set((consulta.dados ?? []).flatMap(item => item.available_teams.map(team => team.name)))].sort().map(name => <option key={name} value={name}>{name}</option>)}</select></label><label>Criação a partir de<input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(0) }} /></label><label>Criação até<input type="date" min={from || undefined} value={to} onChange={e => { setTo(e.target.value); setPage(0) }} /></label></div>
      {consulta.status === 'carregando' ? <p role="status">Consultando acompanhamentos...</p> : consulta.status === 'erro' ? <p role="alert">{consulta.erro}<button type="button" onClick={consulta.tentarNovamente}>Tentar novamente</button></p> : !visible.length ? <div className="qh-management-empty"><ClipboardCheck size={25} /><h4>{central ? 'Nenhuma revisão neste recorte' : 'Nenhum acompanhamento neste recorte'}</h4><p>Comece por uma demanda no Jira, sem cadastrar projetos, times ou pessoas. Para buscar por times, configure o projeto e o ID Jira dos times desejados.</p><div className="qh-management-empty-actions"><button type="button" onClick={onNovo}>Novo acompanhamento</button><button type="button" onClick={onConfigurar}><Settings2 size={15} />Configurar integração ou times</button></div></div> : <div className="qh-management-table qh-management-followup-table"><table><thead><tr><th>Nome</th><th>Tipo de acompanhamento</th><th>Times</th><th>Situação</th><th>Última atualização</th><th>Ações</th></tr></thead><tbody>{visible.slice(current * 10, current * 10 + 10).map(item => <tr key={item.id}><td><span className="qh-management-row-name"><FileText size={17} aria-hidden="true" /><strong>{item.name}</strong></span>{!item.complete && <small>Coleta parcial</small>}</td><td>{item.scope.mode === 'demand' ? 'Por demanda' : 'Por times'}</td><td><TimesResumo item={item} /></td><td><span className={`qh-management-state is-${item.status}`}>{managementStates[item.status]}</span></td><td>{managementDate(item.updated_at)}</td><td><div className="qh-management-actions"><button type="button" disabled={busy} onClick={() => void open(item)}><Search size={14} />Consultar</button>{!central && item.status === 'consolidated' && <button type="button" disabled={busy} onClick={() => void transition(item, 'activate')}>Ativar</button>}{!central && item.status === 'completed' && <button type="button" disabled={busy} onClick={() => void transition(item, 'reopen')}><RotateCcw size={14} />Reabrir</button>}</div></td></tr>)}</tbody></table></div>}
      <div className="qh-management-pagination">{!central && history && <p className="qh-management-history-note"><Info size={15} />Reabrir utiliza os dados salvos. Não atualiza o Jira automaticamente.</p>}<span>{visible.length ? `Exibindo ${current * 10 + 1}–${Math.min(current * 10 + 10, visible.length)} de ${visible.length}` : 'Nenhum registro'}</span><button type="button" aria-label="Página anterior" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft size={15} /></button><span className="qh-management-page-number">{current + 1} / {pages}</span><button type="button" aria-label="Próxima página" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}><ChevronRight size={15} /></button></div>
    </section>{!central && <aside className="qh-management-review-link"><ClipboardCheck size={22} /><div><strong>Precisa preparar outro acompanhamento?</strong><p>Acesse a Central de Revisão para preparar ou consultar suas revisões.</p></div><button type="button" onClick={onCentral}>Ir para Central de Revisão <ArrowRight size={15} /></button></aside>}{error && <p role="alert">{error}</p>}
  </section>
}
