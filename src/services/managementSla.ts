import type { ManagementIssue } from './management'
import { calcularSla, rotuloSituacaoSla } from './calculoSla'
import { normalizarDefeito } from './rotDefectAnalysis'

export function managementSla(item: ManagementIssue, collectedAt: string) {
  const result = calcularSla(item.priority, item.created, item.resolved, new Date(collectedAt))
  const status = normalizarDefeito(item.status || '')
  const cancelled = ['cancelado', 'cancelada', 'canceled', 'cancelled'].includes(status)
  const closed = cancelled || result.encerrado || ['concluido', 'concluida', 'done', 'closed', 'resolved', 'resolvido', 'fechado'].includes(status)
  const situation = cancelled ? 'sem_dados' : result.situacao
  const label = cancelled ? 'Não se aplica' : situation === 'sem_dados' ? 'Sem dados' : rotuloSituacaoSla(item.status, situation, result.rotulo)
  return { ...result, situation, label, closed, cancelled }
}

// Unknown workflow statuses remain unclassified instead of being assumed pending.
export function managementDefectState(item: ManagementIssue, collectedAt: string): 'pending' | 'closed' | 'unknown' {
  if (managementSla(item, collectedAt).closed) return 'closed'
  const status = normalizarDefeito(item.status || '')
  return ['aberto', 'aberta', 'open', 'reopened', 'reaberto', 'em andamento', 'in progress', 'in development', 'internal review', 'in review', 'em revisao', 'review', 'selected for development', 'to do', 'a fazer'].includes(status) ? 'pending' : 'unknown'
}
