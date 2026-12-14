import { useState } from 'react'
import { ArrowLeft, ArrowRight, Search, FolderKanban, CalendarDays, Home, ChevronRight, CheckCircle2 } from 'lucide-react'
import { API_URL, apiFetch } from '../services/api'
import { useConsultaRecurso } from '../services/useConsultaRecurso'
import { searchManagement, selectManagementTeams } from '../services/management'
import type { ManagementScope, ManagementDetail } from '../services/management'
import PreviaAcompanhamento from './PreviaAcompanhamento'

type Registry = { projetos: { id: number; chave: string }[]; times: { id: number; nome: string; jira_id?: string; projetosIds: number[] }[] }
async function registry() {
  const response = await apiFetch(`${API_URL}/configuration`)
  if (!response.ok) throw new Error('Não foi possível consultar os times configurados.')
  return response.json() as Promise<Registry>
}
type Props = { onSaved: (detail: ManagementDetail) => void; onVoltar: () => void; onConfigurar: () => void }

export default function NovoAcompanhamento({ onSaved, onVoltar, onConfigurar }: Props) {
  const [name, setName] = useState(''), [mode, setMode] = useState<'demand' | 'teams'>('demand')
  const [key, setKey] = useState(''), [teams, setTeams] = useState<string[]>([])
  const [extent, setExtent] = useState<'project' | 'sprint'>('project'), [sprint, setSprint] = useState('')
  const [plannedStart, setPlannedStart] = useState(''), [plannedEnd, setPlannedEnd] = useState('')
  const [preview, setPreview] = useState<ManagementDetail | null>(null), [selectedTeams, setSelectedTeams] = useState<string[] | null>(null), [searchedSignature, setSearchedSignature] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const config = useConsultaRecurso(mode === 'teams' ? 'times-gerenciais' : null, registry)
  const choices = (config.dados?.projetos ?? []).flatMap(project => (config.dados?.times ?? [])
    .filter(team => team.projetosIds.some(id => String(id) === String(project.id)) && team.jira_id)
    .map(team => ({ id: `${project.id}:${team.id}`, project_id: String(project.id), team_id: String(team.id), label: `${project.chave} / ${team.nome}` })))
  const scope: ManagementScope = { name, mode, root_key: mode === 'demand' ? key.trim().toUpperCase() : null,
      teams: mode === 'teams' ? choices.filter(team => teams.includes(team.id)).map(({ project_id, team_id }) => ({ project_id, team_id })) : [],
      pattern_id: 'initial', extent, sprint_id: extent === 'sprint' ? sprint : null,
      planned_start: mode === 'demand' && plannedStart ? plannedStart : null, planned_end: mode === 'demand' && plannedEnd ? plannedEnd : null }
  const currentSignature = JSON.stringify(scope)
  const previewCurrent = Boolean(preview && searchedSignature === currentSignature)
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try { setPreview(await searchManagement(scope)); setSearchedSignature(JSON.stringify(scope)); setSelectedTeams(null) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Falha ao buscar no Jira.') }
    finally { setBusy(false) }
  }
  async function continueToReview() {
    if (!preview || !previewCurrent || busy || selectedTeams?.length === 0) return
    setBusy(true); setError('')
    try { onSaved(mode === 'demand' && selectedTeams !== null ? await selectManagementTeams(preview, selectedTeams) : preview) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível aplicar o recorte.') }
    finally { setBusy(false) }
  }
  const searchButton = <button type="submit" className="qh-management-new qh-management-search-button" disabled={busy || (mode === 'demand' ? !key.trim() : !choices.some(team => teams.includes(team.id)))}>{busy ? 'Buscando no Jira...' : 'Buscar no Jira'}<ArrowRight size={14} /></button>
  return <section className="qh-management qh-management-create">
    <nav className="qh-management-breadcrumb" aria-label="Localização"><button type="button" onClick={onVoltar} disabled={busy}><Home size={13} />Central de Revisão</button><ChevronRight size={12} /><span>Novo acompanhamento</span></nav>
    <header className="qh-management-heading"><div><h2>Novo acompanhamento</h2><p>Defina a demanda e os times que deseja acompanhar.</p></div><button type="button" onClick={onVoltar} disabled={busy}><ArrowLeft size={14} />Voltar à lista</button></header>
    <form onSubmit={event => void submit(event)}><fieldset disabled={busy} className="qh-management-fields">
      <section className="qh-settings-block">
        <header className="qh-management-section-heading"><span className="qh-management-section-icon"><FolderKanban size={19} /></span><div><h3>Contexto do acompanhamento</h3><p>Escolha como deseja acompanhar as entregas.</p></div>{previewCurrent && preview?.snapshot.complete && <CheckCircle2 className="qh-management-preview-complete" size={18} aria-label="Coleta completa" />}</header>
        <div className="qh-management-choices" role="group" aria-label="Tipo de acompanhamento"><label><input type="radio" name="mode" checked={mode === 'demand'} onChange={() => setMode('demand')} />Por demanda</label><label><input type="radio" name="mode" checked={mode === 'teams'} onChange={() => setMode('teams')} />Por times</label></div>
        {mode === 'demand' ? <><div className="qh-management-demand-search"><label>Chave da iniciativa<span className="qh-management-demand-input"><Search size={15} aria-hidden="true" /><input required pattern="[A-Za-z][A-Za-z0-9_]*-[0-9]+" maxLength={80} value={key} onChange={e => setKey(e.target.value.toUpperCase())} placeholder="Ex.: ALFA-100" /></span></label>{searchButton}</div>{!previewCurrent && <p className="qh-management-form-help">Iniciativa → Épico → demais itens. Projetos, times e pessoas não precisam estar cadastrados.</p>}</>
          : <><p>Selecione um ou mais times configurados neste cliente. Pessoas e funções não bloqueiam a consulta.</p>{config.status === 'carregando' ? <p role="status">Consultando times...</p> : config.status === 'erro' ? <p role="alert">{config.erro}<button type="button" onClick={config.tentarNovamente}>Tentar novamente</button></p> : !choices.length ? <p>Nenhum time com projeto e ID Jira configurado. <button type="button" onClick={onConfigurar}>Abrir configurações</button></p> : <div className="qh-management-options"><label><input type="checkbox" checked={choices.length > 0 && choices.every(team => teams.includes(team.id))} onChange={e => setTeams(e.target.checked ? choices.map(team => team.id) : [])} />Todos os times configurados</label>{choices.map(team => <label key={team.id}><input type="checkbox" checked={teams.includes(team.id)} onChange={e => setTeams(e.target.checked ? [...teams, team.id] : teams.filter(id => id !== team.id))} />{team.label}</label>)}</div>}<div className="qh-management-actions">{searchButton}</div></>}
        {previewCurrent && preview && <><PreviaAcompanhamento detail={preview} selectedTeams={selectedTeams} onSelectTeams={setSelectedTeams} disabled={busy} />{!preview.snapshot.complete && <p role="status">Coleta parcial. As partes indisponíveis serão apresentadas na conferência.</p>}</>}
        {preview && !previewCurrent && <p role="status">Os critérios foram alterados. Busque novamente antes de continuar.</p>}
      </section>
      <section className="qh-settings-block">
        <header className="qh-management-section-heading"><span className="qh-management-section-icon"><CalendarDays size={19} /></span><div><h3>Escopo do acompanhamento</h3><p>Acompanhe o projeto completo ou uma sprint.</p></div></header>
        <div className="qh-management-choices" role="group" aria-label="Recorte do acompanhamento"><label><input type="radio" name="extent" checked={extent === 'project'} onChange={() => setExtent('project')} />Projeto completo</label><label><input type="radio" name="extent" checked={extent === 'sprint'} onChange={() => setExtent('sprint')} />Por sprint</label></div>
        {extent === 'sprint' && <label>ID da sprint no Jira<input required inputMode="numeric" pattern="[0-9]+" maxLength={30} value={sprint} onChange={e => setSprint(e.target.value)} /><small>Informe uma sprint específica, ativa ou histórica.</small></label>}
        {mode === 'demand' && <div className="qh-management-planning"><h4>Datas planejadas do projeto <span>Opcional</span></h4><p>Informativas; não são filtros da busca no Jira.</p><div className="qh-management-form-columns"><label>Início planejado<input type="date" value={plannedStart} onChange={e => setPlannedStart(e.target.value)} /></label><label>Fim planejado<input type="date" min={plannedStart || undefined} value={plannedEnd} onChange={e => setPlannedEnd(e.target.value)} /></label></div></div>}
      </section>
      <details className="qh-management-optional-name"><summary>Personalizar nome do acompanhamento</summary><label>Nome do acompanhamento<input maxLength={160} value={name} onChange={e => setName(e.target.value)} placeholder="Usar o nome encontrado no Jira" /></label></details>
    </fieldset>{preview && <footer className="qh-management-next"><button type="button" className="qh-management-new" disabled={busy || !previewCurrent || selectedTeams?.length === 0} onClick={() => void continueToReview()}>Conferir acompanhamento<ArrowRight size={14} /></button></footer>}{error && <p role="alert">{error}</p>}</form>
  </section>
}
