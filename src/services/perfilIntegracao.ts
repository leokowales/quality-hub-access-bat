import { API_URL, apiFetch } from './api'

export type PapelItem = 'initiative' | 'epic' | 'story' | 'test_plan' | 'bug' | 'task'
export const papeis: Record<PapelItem, string> = { initiative: 'Iniciativa', epic: 'Épico', story: 'Requisito / história', test_plan: 'Plano de testes', bug: 'Defeito', task: 'Tarefa / outro' }
export type TipoMapeado = { name: string; source_id: string | null; role: PapelItem; included: boolean }
export type RelacaoMapeada = { source: PapelItem | '*'; target: PapelItem | '*'; meaning: 'hierarchy' | 'coverage' | 'defect'; mechanism: 'parent' | 'issue_link' | 'summary_qa'; link_type: string; direction: 'outward' | 'inward' | 'ancestral' | 'both' | 'reference' }
export type PoliticaEscopo = { stop_at_roles: PapelItem[]; ancestor_continue_roles: PapelItem[]; ancestor_limit: number | null; same_project_links: boolean; direct_roots_only: true; discover_test_plans: boolean; follow_plan_references: boolean; issue_limit: number | null }
export type ConfiguracaoIntegracao = {
  mapping_engine: 2; source_mode: 'current_jira' | 'mapped'; scope_policy: PoliticaEscopo
  types: TipoMapeado[]; fields: Record<string, string | null>; relations: RelacaoMapeada[]
  test_source: { provider: 'assertthat' | 'none'; property: string }; required_fields: string[]
  max_issues: number; max_ancestors: number
}
export type PosicaoTipo = { x: number; y: number }
export type LayoutConfiguracao = { positions?: Partial<Record<PapelItem, PosicaoTipo>>; labels?: Partial<Record<PapelItem, string>> }
export type PerfilIntegracao = { version: number; config: ConfiguracaoIntegracao; legacy: boolean; pattern_id: string; name: string; revision: number; layout: LayoutConfiguracao; layout_revision: number }
export type CatalogoJira = { types: { id: string; name: string }[]; fields: { id: string; name: string; schema?: { type?: string } }[]; links: { id: string; name: string; inward: string; outward: string }[] }
export type PreviaIntegracao = { base_version: number; preview_token: string; next_version: number; next_revision: number; pattern_id: string; changed_sections: string[]; existing_snapshots_changed: number; preserved_reviews: { id: string; sprint_name: string; status: string; integration_version: number }[] }
export type AmostraIntegracao = { sample: { key: string; summary: string; source_issue_type?: string; issue_type: string; status?: string; jira_fields?: Record<string, unknown>; assertthat?: unknown }; alerts: string[]; saved: boolean }

async function request<T>(path = '', body?: object): Promise<T> {
  const response = await apiFetch(`${API_URL}/integration-profile${path}`, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : undefined)
  const data = await response.json()
  if (!response.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : Array.isArray(data.detail) ? data.detail.map((item: { msg?: string }) => item.msg).join(' ') : 'Não foi possível concluir a configuração.'
    throw new Error(detail)
  }
  return data as T
}
export const consultarPerfilIntegracao = (id = 'initial') => request<PerfilIntegracao>(`?pattern_id=${encodeURIComponent(id)}`)
export const consultarCatalogoJira = () => request<CatalogoJira>('/catalog')
export const simularPerfilIntegracao = (config: ConfiguracaoIntegracao, issue_key: string) => request<AmostraIntegracao>('/sample', { config, issue_key })
export const preverPerfilIntegracao = (config: ConfiguracaoIntegracao, id = 'initial') => request<PreviaIntegracao>(`/preview?pattern_id=${encodeURIComponent(id)}`, { config })
export const salvarPerfilIntegracao = (config: ConfiguracaoIntegracao, preview: PreviaIntegracao) => request<PerfilIntegracao>(`?pattern_id=${encodeURIComponent(preview.pattern_id)}`, { config, base_version: preview.base_version, preview_token: preview.preview_token, confirm: true })

export const nomesCampos: Record<string, string> = {
  summary: 'Resumo', status: 'Status', issuetype: 'Tipo de item', priority: 'Prioridade', assignee: 'Responsável',
  created: 'Criado em', updated: 'Atualizado em', parent: 'Item pai', issuelinks: 'Vínculos entre itens',
  reporter: 'Reportante', resolutiondate: 'Resolução', labels: 'Labels / categorias', story_points: 'Story points',
  developer: 'Desenvolvedor', root_cause: 'Causa raiz', test_scenarios_count: 'Quantidade de cenários',
  quarter: 'Quarter / trimestre', baseline_quarter: 'Quarter de referência', sprint: 'Sprint', team: 'Time',
  epic_tshirt: 'Tamanho do épico', sla: 'SLA', mapping_status: 'Situação do mapeamento', test_case_mapping_owner: 'Responsável pelo mapeamento',
}

export type PadraoTrabalho = { id: string; name: string; version: number; revision: number; created_at: string }
export const listarPadroesTrabalho = () => request<PadraoTrabalho[]>('/patterns')
export const criarPadraoTrabalho = (name: string, source_id: string) => request<PadraoTrabalho>('/patterns', { name, source_id })
export async function salvarLayoutConfiguracao(id: string, layout: LayoutConfiguracao, base_revision: number) {
  const response = await apiFetch(`${API_URL}/integration-profile/patterns/${encodeURIComponent(id)}/layout`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ positions: layout.positions ?? {}, labels: layout.labels ?? {}, base_revision }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Não foi possível salvar a organização do mapa.')
  return data as { layout: LayoutConfiguracao; layout_revision: number }
}
export async function renomearPadraoTrabalho(id: string, name: string) {
  const response = await apiFetch(`${API_URL}/integration-profile/patterns/${encodeURIComponent(id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Não foi possível renomear a configuração.')
}
