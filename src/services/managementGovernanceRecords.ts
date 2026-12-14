import { API_URL, apiFetch } from './api'
import type { DadosRegistroGovernanca, EventoGovernanca, RegistroGovernanca, RegistrosGovernanca } from './rotGovernance'

async function request<T>(followup: string, suffix = '', method = 'GET', body?: DadosRegistroGovernanca): Promise<T> {
  const response = await apiFetch(`${API_URL}/management/followups/${encodeURIComponent(followup)}/governance${suffix}`, {
    method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : 'Não foi possível consultar ou salvar os registros gerenciais.')
  return data as T
}

export const consultarRegistrosGerenciais = (followup: string) => request<RegistrosGovernanca>(followup)
export const consultarHistoricoGerencial = (followup: string) => request<{ eventos: EventoGovernanca[] }>(followup, '/history')
export const salvarRegistroGerencial = (followup: string, data: DadosRegistroGovernanca, id?: number) => request<RegistroGovernanca>(followup, id === undefined ? '' : `/${id}`, id === undefined ? 'POST' : 'PUT', data)
export const removerRegistroGerencial = (followup: string, record: RegistroGovernanca) => request<{ removido: boolean }>(followup, `/${record.id}?version=${record.versao}`, 'DELETE')
