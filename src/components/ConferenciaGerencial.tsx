import { useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Search } from 'lucide-react'
import { transitionManagement, selectManagementTeams, previewManagementUpdate, applyManagementUpdate, managementStates, managementDate } from '../services/management'
import type { ManagementDetail, ManagementIssue, ManagementUpdate } from '../services/management'
import { managementTestSummary } from '../services/managementIndicators'

function IssueChange({ item }: { item: ManagementIssue | null }) {
  if (!item) return <>Não constava neste resultado</>
  return <><strong>{item.summary}</strong><p>{item.issue_type} · {item.status || 'Status indisponível'}</p>
    <p>Responsável: {item.assignee || 'Indisponível'} · Time: {item.team_name}</p>
    <p>Pai: {item.parent_key || 'Não informado'} · Sprints: {item.sprints.map(sprint => sprint.name).join(', ') || 'Não informadas'}</p>
    <p>Vínculos: {item.relationships.map(relation => `${relation.tipo} ${relation.direcao} → ${relation.destino}`).join('; ') || 'Nenhum recebido'}</p>
    <details><summary>Campos adicionais recebidos</summary><pre>{JSON.stringify({ campos: item.jira_fields ?? {}, testes: item.assertthat ?? 'Indisponível' }, null, 2)}</pre></details></>
}

export function Issues({ items, rootKey }: { items: ManagementIssue[]; rootKey: string | null }) {
  const [query, setQuery] = useState(''), [page, setPage] = useState(0), [selected, setSelected] = useState<ManagementIssue | null>(null)
  const filtered = items.filter(item => `${item.key} ${item.summary} ${item.team_name}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))
  const pages = Math.max(1, Math.ceil(filtered.length / 15)), current = Math.min(page, pages - 1)
  const byKey = new Map(items.map(item => [item.key, item]))
  function depth(item: ManagementIssue) {
    const visited = new Set([item.key]); let count = 0, parent = item.parent_key
    while (parent && byKey.has(parent) && !visited.has(parent) && count < 5) { visited.add(parent); count++; parent = byKey.get(parent)?.parent_key ?? null }
    return count
  }
  return <section className="qh-settings-block qh-management-collected"><div className="qh-management-card-heading"><div><h3>Dados coletados</h3><p>Confira as demandas e suas relações no escopo consultado.</p></div><span className="qh-management-count">{items.length}</span></div><label className="qh-management-review-search">Buscar demanda<span className="qh-management-search"><Search size={15} /><input value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} placeholder="Chave, resumo ou time..." /></span></label><div className="qh-management-table"><table><thead><tr><th>Demanda</th><th>Time</th><th>Tipo</th><th>Status</th><th>Relação</th><th>Detalhes</th></tr></thead><tbody>{filtered.slice(current * 15, current * 15 + 15).map(item => <tr key={item.key}><td style={{ paddingLeft: `${12 + depth(item) * 16}px` }}><strong>{item.key}</strong> · {item.summary}</td><td>{item.team_name}</td><td>{item.issue_type}</td><td>{item.status || 'Indisponível'}</td><td>{item.key === rootKey ? 'Raiz do acompanhamento' : item.parent_key ? `Filho de ${item.parent_key}` : item.origin === 'related' ? 'Vínculo explícito' : 'Escopo principal'}</td><td><button type="button" onClick={() => setSelected(item)}>Ver detalhes</button></td></tr>)}</tbody></table></div>{!filtered.length && <p>Nenhuma demanda neste recorte.</p>}
    <div className="qh-management-pagination"><span>{filtered.length} demandas · página {current + 1} de {pages}</span><button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Anterior</button><button type="button" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Próxima</button></div>
    {selected && <div className="qh-management-dialog" role="dialog" aria-modal="true" aria-label={`Detalhes de ${selected.key}`}><section className="qh-settings-block"><h3>{selected.key} · {selected.summary}</h3><p>{selected.issue_type} · {selected.status || 'Status indisponível'} · {selected.team_name}</p><p>{managementTestSummary(selected)}</p><p>Responsável: {selected.assignee || 'Indisponível'}</p><p>Relações explícitas: {selected.relationships.map(r => `${r.tipo} → ${r.destino}`).join('; ') || 'Nenhuma recebida'}</p><a href={selected.url} target="_blank" rel="noreferrer">Abrir no Jira</a><button type="button" onClick={() => setSelected(null)}>Fechar detalhes</button></section></div>}
  </section>
}
type Props = { detail: ManagementDetail; central: boolean; onChange: (detail: ManagementDetail) => void; onVoltar: () => void; onInicio: () => void; initialUpdate?: ManagementUpdate | null; backLabel?: string }

export default function ConferenciaGerencial({ detail, central, onChange, onVoltar, onInicio, initialUpdate, backLabel = 'Voltar à lista' }: Props) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [ack, setAck] = useState(false)
  const [teams, setTeams] = useState<string[] | null>(detail.scope.selected_team_ids ?? null), [update, setUpdate] = useState<ManagementUpdate | null>(initialUpdate ?? null)
  const dirty = JSON.stringify(teams) !== JSON.stringify(detail.scope.selected_team_ids ?? null)
  async function execute(operation: () => Promise<ManagementDetail>) {
    if (busy) return
    setBusy(true); setError('')
    try { onChange(await operation()); setUpdate(null) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Operação indisponível.') }
    finally { setBusy(false) }
  }
  async function preview() {
    setBusy(true); setError('')
    try { setUpdate(await previewManagementUpdate(detail)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Falha ao consultar atualização.') }
    finally { setBusy(false) }
  }
  return <section className="qh-management qh-management-review"><header className="qh-management-heading"><div><h2>{detail.status === 'review' ? 'Conferência e consolidação' : 'Consulta do acompanhamento'}</h2><p>{detail.name} · {managementStates[detail.status]}</p></div><button type="button" onClick={onVoltar} disabled={busy}><ArrowLeft size={15} />{backLabel}</button></header>
    <section className="qh-settings-block qh-management-review-summary"><h3>Acompanhamento analisado</h3><div className="qh-management-review-metadata"><p>{detail.scope.mode === 'demand' ? `Demanda: ${detail.scope.root_key}` : 'Por times configurados'} · {detail.scope.extent === 'project' ? 'Projeto completo' : `Sprint ${detail.scope.sprint_id}`}</p><p>Dados de {managementDate(detail.snapshot.collected_at)} · {detail.snapshot.issues.length} demandas</p>
      </div>{(detail.scope.planned_start || detail.scope.planned_end) && <p>Planejamento: {detail.scope.planned_start || 'Sem início informado'} a {detail.scope.planned_end || 'Sem fim informado'}</p>}
      <p>{detail.snapshot.complete ? 'Coleta completa no escopo consultado.' : 'Coleta parcial: confira as partes indisponíveis antes de consolidar.'}</p>{detail.snapshot.warnings.length > 0 && <ul>{detail.snapshot.warnings.map((warning, index) => <li key={index}>{warning.part}: {warning.detail}</li>)}</ul>}
      {detail.scope.mode === 'demand' && detail.available_teams.length > 0 && <fieldset className="qh-management-review-teams" disabled={busy || detail.status !== 'review'}><legend>Times envolvidos</legend><label><input type="checkbox" checked={teams === null} onChange={e => setTeams(e.target.checked ? null : detail.available_teams.map(team => team.id))} />Todos os times envolvidos</label><div className="qh-management-options qh-management-team-grid">{detail.available_teams.map(team => <label key={team.id}><input type="checkbox" checked={teams === null || teams.includes(team.id)} onChange={e => { const current = teams ?? detail.available_teams.map(t => t.id); setTeams(e.target.checked ? [...current, team.id] : current.filter(id => id !== team.id)) }} />{team.name}</label>)}</div>{detail.status === 'review' && <button type="button" disabled={!dirty || teams?.length === 0} onClick={() => void execute(() => selectManagementTeams(detail, teams))}>Aplicar recorte de times</button>}</fieldset>}
    </section>
    <div className="qh-management-actions qh-management-review-actions">{detail.status === 'review' && <><p>Confira o conjunto coletado. Não há decisões de inclusão/exclusão por item.</p>{!detail.snapshot.complete && <label><input type="checkbox" checked={ack} disabled={busy} onChange={e => setAck(e.target.checked)} />Estou ciente das partes não coletadas e desejo consolidar com dados parciais.</label>}{dirty && <p role="status">Aplique o recorte de times antes de consolidar.</p>}<button type="button" className="qh-management-new" disabled={busy || dirty || (!detail.snapshot.complete && !ack)} onClick={() => void execute(() => transitionManagement(detail, 'consolidate', ack))}><CheckCircle2 size={16} />Consolidar revisão</button></>}
      {central && detail.status !== 'review' && <button type="button" onClick={onInicio}>Ir para Meu Quality Hub <ArrowRight size={15} /></button>}
      {!central && detail.status === 'consolidated' && <button type="button" disabled={busy} onClick={() => void execute(() => transitionManagement(detail, 'activate'))}>Ativar acompanhamento</button>}
      {!central && detail.status === 'active' && <><button type="button" disabled={busy} onClick={() => void preview()}>{busy ? 'Consultando...' : 'Consultar atualização no Jira'}</button><button type="button" disabled={busy} onClick={() => void execute(() => transitionManagement(detail, 'complete'))}>Concluir acompanhamento</button></>}
      {!central && detail.status === 'completed' && <><p>Reabrir usa os dados salvos, sem consulta automática ao Jira.</p><button type="button" disabled={busy} onClick={() => void execute(() => transitionManagement(detail, 'reopen'))}>Reabrir acompanhamento</button></>}
    </div>{error && <p role="alert">{error}</p>}
    {update && <section className="qh-settings-block"><h3>Conferência do conjunto de mudanças</h3><p>Prévia de {managementDate(update.collected_at)}. Os dados vigentes ainda não foram substituídos.</p>{!update.complete && <p role="alert">Atualização parcial. Os dados anteriores serão preservados; tente novamente para obter uma busca completa.</p>}{update.warnings.map((warning, i) => <p key={i}>{warning.part}: {warning.detail}</p>)}<div className="qh-management-table"><table><thead><tr><th>Chave</th><th>Mudança</th><th>Antes</th><th>Depois</th></tr></thead><tbody>{update.changes.map(change => <tr key={change.key}><td>{change.key}</td><td>{{ added: 'Nova demanda', removed: 'Retirada do escopo', changed: 'Alteração' }[change.kind]}</td><td><IssueChange item={change.before} /></td><td><IssueChange item={change.after} /></td></tr>)}</tbody></table></div>{!update.changes.length && <p>Nenhuma mudança encontrada nas demandas.</p>}<div className="qh-management-actions"><button type="button" disabled={busy || !update.complete || !update.id} onClick={() => void execute(() => applyManagementUpdate(detail, update))}>Aplicar conjunto de mudanças</button><button type="button" disabled={busy} onClick={() => setUpdate(null)}>Fechar prévia</button></div></section>}
    <Issues items={detail.snapshot.issues} rootKey={detail.scope.root_key} /><details className="qh-settings-block qh-management-history"><summary>Histórico do acompanhamento</summary><ul>{detail.events.map((event, i) => <li key={i}>{managementDate(event.at)} · {({ searched: 'Busca realizada', scope_selected: 'Recorte de times selecionado', consolidate: 'Revisão consolidada', activate: 'Acompanhamento ativado', complete: 'Acompanhamento concluído', reopen: 'Acompanhamento reaberto com dados salvos', updated: 'Atualização aplicada' } as Record<string, string>)[event.kind] || event.kind}</li>)}</ul></details>
  </section>
}
