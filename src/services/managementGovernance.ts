import type { ManagementIssue } from './management'
import { managementIndicators, managementMetricsProblem } from './managementIndicators'

const normalize = (value: string | null | undefined) => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
const completedDefectStatuses = new Set(['concluido', 'concluida', 'done', 'closed', 'resolved', 'resolvido', 'resolvida', 'fechado', 'fechada', 'finalizado', 'finalizada'])
const missing = (value: unknown): boolean => value == null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0) || (typeof value === 'object' && !Array.isArray(value) && !Object.values(value as Record<string, unknown>).some(item => !missing(item)))

export function managementGovernance(items: ManagementIssue[]) {
  const { plans, bugs } = managementIndicators(items)
  const plansWithoutOwner = plans.filter(item => !item.assignee?.trim())
  const plansWithoutReporter = plans.filter(item => missing(item.reporter))
  const plansWithoutCategories = plans.filter(item => missing(item.categories))
  const plansWithoutMappingOwner = plans.filter(item => missing(item.jira_fields?.test_case_mapping_owner))
  const plansWithoutMappingStatus = plans.filter(item => missing(item.jira_fields?.mapping_status))
  const plansWithoutQuarter = plans.filter(item => missing(item.quarters))
  const plansWithoutPriority = plans.filter(item => missing(item.priority))
  const bugsWithoutOwner = bugs.filter(item => !item.assignee?.trim())
  const bugsWithoutReporter = bugs.filter(item => missing(item.reporter))
  const bugsWithoutCategories = bugs.filter(item => missing(item.categories))
  const bugsWithoutDeveloper = bugs.filter(item => missing(item.jira_fields?.developer))
  const bugsWithoutPriority = bugs.filter(item => missing(item.priority))
  const bugsWithoutCause = bugs.filter(item => {
    if (!completedDefectStatuses.has(normalize(item.status))) return false
    const value = item.jira_fields?.root_cause
    return typeof value !== 'string' || !value.trim() || normalize(value) === 'sem causa raiz'
  })
  const plansWithoutScenarios = plans.filter(item => {
    if (managementMetricsProblem(item)) return false
    if (item.assertthat && typeof item.assertthat === 'object' && !Array.isArray(item.assertthat)) return (item.assertthat as { total?: number }).total === 0
    return item.test_data?.state === 'empty' && item.test_data.scenario_count === 0
  })
  const plansWithUnavailableScenarios = plans.filter(item => managementMetricsProblem(item) !== null)
  return { plans, bugs, plansWithoutOwner, plansWithoutReporter, plansWithoutCategories, plansWithoutMappingOwner, plansWithoutMappingStatus, plansWithoutQuarter, plansWithoutPriority, bugsWithoutOwner, bugsWithoutReporter, bugsWithoutCategories, bugsWithoutDeveloper, bugsWithoutCause, bugsWithoutPriority, plansWithoutScenarios, plansWithUnavailableScenarios }
}
