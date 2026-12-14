import type { ManagementIssue } from './management'
import { managementIndicators } from './managementIndicators'
import { managementSla, managementDefectState } from './managementSla'
import { nivelSeveridade } from './rotDefectAnalysis'
import { managementGovernance } from './managementGovernance'

export type DefectAttention = { id: string; title: string; description: string; keys: string[] }
export function managementDefectAttention(items: ManagementIssue[], at: string): DefectAttention[] {
  const normalize = (value: string | null | undefined) => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
  const canceledStatuses = new Set(['cancelado', 'cancelada', 'cancelled', 'canceled'])
  const openStatuses = new Set(['aberto', 'aberta', 'open'])
  const isCanceled = (item: ManagementIssue) => canceledStatuses.has(normalize(item.status))
  const pending = managementIndicators(items).bugs.filter(item => managementDefectState(item, at) === 'pending')
  const groups: DefectAttention[] = []
  const high = pending.filter(item => nivelSeveridade(item.priority || '') >= 3)
  if (high.length) groups.push({ id: 'priority', title: 'Prioridade Alta ou superior', description: 'Acompanhar os itens de maior prioridade.', keys: high.map(item => item.key) })
  const due = pending.filter(item => ['estourado', 'limite'].includes(managementSla(item, at).situation))
  const overdue = due.filter(item => managementSla(item, at).situation === 'estourado').length
  if (due.length) groups.push({ id: 'sla', title: 'SLA estourado ou no limite', description: `${overdue} fora do prazo · ${due.length - overdue} no limite.`, keys: due.map(item => item.key) })
  const teams = [...new Set(pending.map(item => item.team_id))].map(id => pending.filter(item => item.team_id === id)).sort((a, b) => b.length - a.length || (a[0].team_name || '').localeCompare(b[0].team_name || '', 'pt-BR'))
  const top = teams[0]
  if (top?.length) groups.push({ id: 'team', title: top[0].team_id === '__unassigned__' || !top[0].team_name || top[0].team_name === 'Sem time informado' ? 'Pendentes sem time informado' : `Pendentes em ${top[0].team_name}`, description: 'Maior concentração de pendências no recorte.', keys: top.map(item => item.key) })
  const governance = managementGovernance(items)
  const canceled = governance.bugs.filter(isCanceled)
  const active = (issues: ManagementIssue[]) => issues.filter(item => !isCanceled(item))
  const governanceGroups: [string, string, ManagementIssue[]][] = [
    ['canceled', 'Defeitos cancelados', canceled],
    ['missing-owner', 'Defeitos sem responsável', active(governance.bugsWithoutOwner)],
    ['missing-reporter', 'Defeitos sem relator', active(governance.bugsWithoutReporter)],
    ['missing-categories', 'Defeitos sem categorias', active(governance.bugsWithoutCategories)],
    ['missing-developer', 'Defeitos sem desenvolvedor', active(governance.bugsWithoutDeveloper).filter(item => !openStatuses.has(normalize(item.status)))],
    ['missing-cause', 'Defeitos concluídos sem causa raiz', active(governance.bugsWithoutCause)],
    ['missing-priority', 'Defeitos sem prioridade', active(governance.bugsWithoutPriority)],
  ]
  for (const [id, label, issues] of governanceGroups) {
    if (issues.length) groups.push({ id, title: label, description: id === 'canceled' ? 'Acompanhar os itens cancelados no recorte.' : 'Revisar preenchimento no Jira.', keys: issues.map(item => item.key) })
  }
  return groups
}
