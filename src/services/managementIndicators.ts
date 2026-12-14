import type { ManagementIssue } from './management'

const fields = ['total', 'passed', 'failed', 'not_run', 'in_progress', 'automated', 'manual'] as const
type Counts = Record<typeof fields[number], number>
const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
export function cancelledManagementPlan(item: ManagementIssue): boolean {
  return managementRole(item) === 'test_plan' && ['cancelado', 'cancelada', 'cancelados', 'canceladas', 'canceled', 'cancelled'].includes(normalize(item.status ?? ''))
}
export function managementRole(item: ManagementIssue) {
  if (item.role) return item.role
  const name = normalize(item.issue_type)
  return ({ iniciativa: 'initiative', initiative: 'initiative', epic: 'epic', epico: 'epic', historia: 'story', story: 'story', 'user story': 'story', 'assertthat test plan': 'test_plan', 'test plan': 'test_plan', tp: 'test_plan', bug: 'bug', 'sub-bug': 'bug' } as Record<string, string>)[name] || 'other'
}
export function managementMetricsProblem(item: ManagementIssue): string | null {
  const raw = item.assertthat
  if (raw == null && item.test_data?.state === 'empty' && item.test_data.scenario_count === 0) return null
  if (raw == null && item.test_data?.state === 'linked' && Number.isSafeInteger(item.test_data.scenario_count) && Number(item.test_data.scenario_count) > 0) return null
  if (raw == null) return 'Resultados de testes não recebidos'
  if (typeof raw !== 'object' || Array.isArray(raw)) return 'Formato dos resultados inválido'
  const data = raw as Record<string, unknown>
  if (!fields.every(field => typeof data[field] === 'number' && Number.isSafeInteger(data[field]) && Number(data[field]) >= 0)) return 'Contagens ausentes ou inválidas'
  const counts = data as Counts
  if (counts.passed + counts.failed + counts.not_run + counts.in_progress !== counts.total) return 'Resultados de execução não fecham com o total'
  if (counts.automated + counts.manual !== counts.total) return 'Manual e automatizado não fecham com o total'
  return null
}
export function managementIndicators(source: ManagementIssue[]) {
  const distinct = [...new Map(source.map(item => [item.key, item])).values()]
  const cancelledPlans = distinct.filter(cancelledManagementPlan)
  const items = distinct.filter(item => !cancelledManagementPlan(item))
  const plans = items.filter(item => managementRole(item) === 'test_plan')
  const problems = plans.flatMap(item => { const reason = managementMetricsProblem(item); return reason ? [{ key: item.key, reason }] : [] })
  const validItems = plans.filter(item => item.assertthat != null && managementMetricsProblem(item) === null)
  const valid = validItems.map(item => item.assertthat as Counts)
  const counts = Object.fromEntries(fields.map(field => [field, valid.reduce((sum, data) => sum + data[field], 0)])) as Counts
  const emptyPlans = plans.filter(item => item.assertthat == null && item.test_data?.state === 'empty' && item.test_data.scenario_count === 0)
  const linkedPlans = plans.filter(item => item.assertthat == null && item.test_data?.state === 'linked' && managementMetricsProblem(item) === null)
  const linkedScenarios = linkedPlans.reduce((sum, item) => sum + (Number.isSafeInteger(item.test_data?.scenario_count) && Number(item.test_data?.scenario_count) >= 0 ? Number(item.test_data?.scenario_count) : 0), 0)
  const automationBase = counts.total
  counts.total += linkedScenarios
  counts.not_run += linkedScenarios
  const available = valid.length > 0 || emptyPlans.length > 0 || linkedPlans.length > 0
  const complete = plans.length > 0 && problems.length === 0
  const executed = counts.passed + counts.failed
  const bugs = items.filter(item => managementRole(item) === 'bug')
  const statuses = new Map<string, number>()
  bugs.forEach(item => statuses.set(item.status || 'Status indisponível', (statuses.get(item.status || 'Status indisponível') || 0) + 1))
  return { items, plans, bugs, counts, available, complete, validPlans: valid.length, problems, cancelledPlans,
    emptyPlans: emptyPlans.length, linkedPlans: linkedPlans.length, linkedScenarios,
    scenarioCount: available ? counts.total : null,
    automationBase,
    missingPlans: plans.filter(item => item.assertthat == null && !['empty', 'linked'].includes(item.test_data?.state ?? '')).length,
    teamCount: new Set(items.filter(item => item.team_id && item.team_id !== '__unassigned__').map(item => item.team_id)).size,
    unassigned: items.filter(item => !item.team_id || item.team_id === '__unassigned__').length,
    tasks: items.filter(item => managementRole(item) === 'task').length,
    other: items.filter(item => managementRole(item) === 'other').length,
    stories: items.filter(item => managementRole(item) === 'story').length,
    epics: items.filter(item => managementRole(item) === 'epic').length,
    execution: available && counts.total ? executed / counts.total * 100 : null,
    approval: available && executed ? counts.passed / executed * 100 : null,
    automation: automationBase ? counts.automated / automationBase * 100 : null,
    statuses: [...statuses].sort((a, b) => b[1] - a[1]),
  }
}

export function managementTestSummary(item: ManagementIssue): string {
  if (managementRole(item) !== 'test_plan') return '—'
  if (cancelledManagementPlan(item)) return 'Plano cancelado — desconsiderado nos indicadores de gestão'
  if (item.assertthat != null && managementMetricsProblem(item) === null) {
    const data = item.assertthat as Counts
    return `${data.total} cenários · ${data.passed} aprovados · ${data.failed} falhados · ${data.in_progress} em andamento · ${data.not_run} não executados`
  }
  if (item.test_data?.state === 'empty' && item.test_data.scenario_count === 0) return 'Sem cenários vinculados na informação recebida do Jira'
  if (item.assertthat == null && item.test_data?.state === 'linked' && managementMetricsProblem(item) === null) return `${item.test_data.scenario_count} cenários · não executados por padrão na ausência de resultados · manual/automatizado não informado`
  return managementMetricsProblem(item) || 'Resultados indisponíveis'
}
