import { API_URL, apiFetch } from './api'

export const managementStates = { review: 'Em revisão', consolidated: 'Disponível para ativação', active: 'Ativo', completed: 'Concluído' }
export const managementDate = (value: string) => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
export const managementDay = (value: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(value))

export type ManagementIssue = {
  role?: string | null
  reporter?: string | null
  priority?: string | null
  categories?: string[] | string | null
  quarters?: string[]
  created?: string | null
  resolved?: string | null
  description?: unknown
  due_date?: string | null
  key: string; summary: string; issue_type: string; status: string | null; assignee: string | null
  parent_key: string | null; team_id: string; team_name: string; origin: 'direct' | 'related'; url: string
  sprints: { id: string | number; name: string }[]
  jira_fields?: Record<string, unknown>; assertthat?: unknown
  jira_field_mappings?: Record<string, boolean>
  test_data?: { state: 'results' | 'linked' | 'empty' | 'unavailable'; source?: string; scenario_count?: number; reason?: string }
  relationships: { origem: string; destino: string; tipo: string; direcao: string }[]
}
export type ManagementScope = {
  name: string; mode: 'demand' | 'teams'; root_key: string | null
  teams: { project_id: string; team_id: string }[]; pattern_id: string
  extent: 'project' | 'sprint'; sprint_id: string | null
  planned_start: string | null; planned_end: string | null; selected_team_ids?: string[] | null
}
export type ManagementSnapshot = {
  issues: ManagementIssue[]; relationships: ManagementIssue['relationships']; complete: boolean
  warnings: { part: string; detail: string }[]; collected_at: string
}
export type ManagementSummary = {
  id: string; name: string; status: 'review' | 'consolidated' | 'active' | 'completed'
  version: number; integration_version: number; scope: ManagementScope
  available_teams: { id: string; name: string }[]; created_at: string; updated_at: string
  total: number; complete: boolean; collected_at: string
}
export type ManagementDetail = Omit<ManagementSummary, 'total' | 'complete' | 'collected_at'> & {
  snapshot: ManagementSnapshot; history?: ManagementSnapshot[]; events: { kind: string; at: string }[]
}
export type ManagementUpdate = {
  id: string | null; base_version: number; complete: boolean; collected_at: string
  warnings: ManagementSnapshot['warnings']
  changes: { key: string; kind: 'added' | 'removed' | 'changed'; before: ManagementIssue | null; after: ManagementIssue | null }[]
}

export function managementErrorMessage(status: number, detail: unknown): string {
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const errors = detail.filter((item): item is { loc: unknown[]; msg: string; type?: string } => Boolean(item && Array.isArray(item.loc) && typeof item.msg === 'string'))
    if (errors.some(item => item.loc.at(-1) === 'name' && item.type === 'string_too_short')) {
      return 'O backend em execução ainda exige um nome de acompanhamento. Feche o QualityHub e reabra o teste do gestor para carregar a atualização que torna esse campo opcional.'
    }
    const labels: Record<string, string> = { name: 'Nome do acompanhamento', root_key: 'Chave da iniciativa', sprint_id: 'Sprint', teams: 'Times', planned_start: 'Início planejado', planned_end: 'Fim planejado' }
    if (errors.length) return errors.map(item => `${labels[String(item.loc.at(-1))] || 'Dados da busca'}: ${item.msg.replace(/^Value error, /, '')}`).join(' ')
  }
  if (status >= 500) return 'O backend não conseguiu concluir a consulta. Tente novamente; se persistir, confira o log do backend.'
  if (status === 404) return 'O backend em execução não possui este fluxo atualizado. Feche e reabra o teste do gestor.'
  return 'Não foi possível concluir a operação gerencial. Confira os dados da busca e tente novamente.'
}

async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const response = await apiFetch(`${API_URL}/management/followups${path}`, {
    method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 404 && path.endsWith('/period') && data?.detail === 'Not Found') throw new Error('O servi\u00e7o em execu\u00e7\u00e3o ainda n\u00e3o carregou a edi\u00e7\u00e3o de per\u00edodo. Feche e abra o QualityHub novamente.')
    throw new Error(managementErrorMessage(response.status, data?.detail))
  }
  return data as T
}
export const listManagement = () => request<ManagementSummary[]>('')
export const searchManagement = (scope: ManagementScope) => request<ManagementDetail>('/search', 'POST', scope)
export const getManagement = (id: string) => request<ManagementDetail>(`/${encodeURIComponent(id)}`)
export const saveManagementPeriod = (detail: ManagementDetail, planned_start: string | null, planned_end: string | null) => request<ManagementDetail>(`/${encodeURIComponent(detail.id)}/period`, 'PUT', { version: detail.version, planned_start, planned_end })
export const selectManagementTeams = (detail: ManagementDetail, team_ids: string[] | null) => request<ManagementDetail>(`/${detail.id}/selection`, 'PUT', { version: detail.version, team_ids })
export const transitionManagement = (item: Pick<ManagementDetail, 'id' | 'version'>, action: 'consolidate' | 'activate' | 'complete' | 'reopen', acknowledge_partial?: boolean) => request<ManagementDetail>(`/${item.id}/${action}`, 'POST', { version: item.version, ...(action === 'consolidate' ? { acknowledge_partial: Boolean(acknowledge_partial) } : {}) })
export const previewManagementUpdate = (detail: ManagementDetail) => request<ManagementUpdate>(`/${detail.id}/updates/preview`, 'POST', { version: detail.version })
export const applyManagementUpdate = (detail: ManagementDetail, update: ManagementUpdate) => request<ManagementDetail>(`/${detail.id}/updates/${update.id}/apply`, 'POST', { version: update.base_version })

// Atualizar pelo Cockpit salva uma coleta completa, mesmo sem mudanças nas demandas.
// A API mantém a validação de versão e preserva a fotografia anterior no histórico.
export async function refreshManagement(detail: ManagementDetail): Promise<ManagementDetail | ManagementUpdate> {
  const update = await previewManagementUpdate(detail)
  if (!update.complete || !update.id) return update
  return applyManagementUpdate(detail, update)
}
