import { ExternalLink, X } from 'lucide-react'
import { useEffect } from 'react'
import type { ManagementIssue } from '../services/management'
import { managementDate } from '../services/management'
import { managementRole, managementTestSummary } from '../services/managementIndicators'
import { managementNeighbours } from '../services/managementHierarchy'
import { corStatusDefeito } from '../services/rotDefectAnalysis'
import type { CSSProperties, ReactNode } from 'react'

type Props = {
  item: ManagementIssue
  all: ManagementIssue[]
  relationships: ManagementIssue['relationships']
  collectedAt: string
  complete: boolean
  defectSla?: { label: string; situation: string; consumed: string; expected: string }
  onSelect: (item: ManagementIssue) => void
  onClose: () => void
}

const empty = (value: unknown) => value == null || value === '' || (Array.isArray(value) && value.length === 0)
function text(value: unknown): string {
  if (empty(value)) return ''
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(', ')
  if (typeof value === 'object') {
    const object = value as Record<string, unknown>
    if (object.type === 'doc' && Array.isArray(object.content)) return text(object.content)
    if (object.type === 'text') return String(object.text ?? '')
    if (object.name || object.value) return text(object.name ?? object.value)
    return Object.values(object).map(text).filter(Boolean).join(' ')
  }
  return String(value)
}

export default function DetalhesJiraGerencial({ item, all, relationships, collectedAt, complete, defectSla, onSelect, onClose }: Props) {
  const role = managementRole(item)
  const byKey = new Map(all.map(issue => [issue.key, issue]))
  const mapping = item.jira_field_mappings ?? {}
  const direct = (value: unknown) => text(value) || 'Não informado no Jira'
  const custom = (name: string) => {
    if (mapping[name] === false) return 'Campo não mapeado no perfil de integração'
    if (!item.jira_fields || !Object.prototype.hasOwnProperty.call(item.jira_fields, name)) return 'Informação não recebida nesta coleta'
    return direct(item.jira_fields[name])
  }
  const standard = (name: 'description' | 'due_date', value: unknown) => {
    if (mapping[name] === false) return 'Campo não mapeado no perfil de integração'
    if (!(name in item)) return 'Informação não recebida nesta coleta'
    return direct(value)
  }
  const quarter = item.quarters?.map(value => value.includes(':') ? value.split(':').slice(1).join(':') : value)
  const parent = item.parent_key ? byKey.get(item.parent_key) : undefined
  const inheritedTeam = () => {
    if (role !== 'test_plan' && role !== 'bug') return null
    const visited = new Set([item.key])
    let ancestor = parent
    let distance = 1
    while (ancestor && !visited.has(ancestor.key)) {
      visited.add(ancestor.key)
      if (ancestor.team_name && ancestor.team_name !== 'Sem time informado') return { ancestor, distance }
      ancestor = ancestor.parent_key ? byKey.get(ancestor.parent_key) : undefined
      distance += 1
    }
    return null
  }
  const inherited = inheritedTeam()
  const team = item.team_name && item.team_name !== 'Sem time informado'
    ? item.team_name
    : inherited
      ? `${inherited.ancestor.team_name} (herdado ${inherited.distance === 1 ? 'do pai' : 'do ancestral'} ${inherited.ancestor.key})`
      : 'Não informado no Jira'
  const children = all.filter(candidate => candidate.parent_key === item.key)
  const subtasks = children.filter(candidate => /sub[- ]?(task|bug)|subtarefa/i.test(candidate.issue_type))
  const childTickets = children.filter(candidate => !subtasks.includes(candidate))
  const linkedKeys = new Set<string>()
  for (const relation of relationships) {
    if (relation.tipo === 'parent') continue
    if (relation.origem === item.key) linkedKeys.add(relation.destino)
    if (relation.destino === item.key) linkedKeys.add(relation.origem)
  }
  const linked = [...linkedKeys].map(key => byKey.get(key) ?? key)
  const linkedStories = role === 'bug' ? managementNeighbours(item, all, relationships).filter(candidate => managementRole(candidate) === 'story') : []
  const jiraBase = (() => { try { return new URL(item.url).origin } catch { return '' } })()
  const ticket = (value: ManagementIssue | string) => {
    if (typeof value !== 'string') return <button type="button" key={value.key} onClick={() => onSelect(value)}><strong>{value.key}</strong><span>{value.issue_type || 'Tipo não informado'} · {value.summary}</span></button>
    return <span className="qh-jira-unloaded" key={value}>{value} · Tipo não disponível · Ticket não carregado no QualityHub{jiraBase && <a href={`${jiraBase}/browse/${encodeURIComponent(value)}`} target="_blank" rel="noreferrer"><ExternalLink size={12} />Abrir no Jira</a>}</span>
  }
  const ticketList = (values: (ManagementIssue | string)[], absent: string) => values.length ? values.map(ticket) : absent
  type Field = [string, ReactNode]
  const identification: Field[] = [
    ['Tipo', direct(item.issue_type)],
    ['Status', <span className="qh-manager-detail-status" style={{ '--status-color': corStatusDefeito(item.status || '') } as CSSProperties}>{direct(item.status)}</span>],
    ['Time', team],
  ]
  if (role !== 'initiative') identification.push(['Prioridade', direct(item.priority)])

  const people: Field[] = [['Responsável', direct(item.assignee)]]
  if (role !== 'initiative') people.push(['Relator', direct(item.reporter)])
  people.push(['Categorias', direct(item.categories)])
  if (role === 'test_plan') people.push(
    ['Mapeamento de CT', custom('test_case_mapping_owner')],
    ['Status de mapeamento', custom('mapping_status')],
  )
  if (role === 'bug') people.push(['Desenvolvedor', custom('developer')], ['Causa raiz', custom('root_cause')])

  const planning: Field[] = []
  if (role === 'initiative' || role === 'epic') planning.push(['Quarter', direct(quarter)], ['Baseline quarter', custom('baseline_quarter')])
  if (role === 'story' || role === 'test_plan' || role === 'bug') planning.push(['Data de início', custom('start_date')], ['Data de entrega', standard('due_date', item.due_date)], ['Quarter', direct(quarter)])
  if (role === 'story') planning.push(['SLA', custom('sla')])
  if (role === 'bug' && defectSla) planning.push(['SLA calculado', <span className={`qh-manager-sla is-${defectSla.situation}`}>{defectSla.label}</span>], ['Tempo consumido', defectSla.consumed], ['Prazo previsto', defectSla.expected])
  if (role === 'story' || role === 'test_plan' || role === 'bug') planning.push(['Story Points', custom('story_points')], ['Sprint', direct(item.sprints?.map(sprint => sprint.name))])

  const relations: Field[] = []
  if (role === 'story' || role === 'test_plan' || role === 'bug') relations.push(['Pai', parent ? ticket(parent) : item.parent_key ? ticket(item.parent_key) : 'Não informado no Jira'])
  if (role === 'story') relations.push(['Subtarefas', ticketList(subtasks, 'Nenhuma subtarefa recebida')])
  if (role === 'epic' || role === 'story' || role === 'test_plan') relations.push(['Tickets filhos', ticketList(childTickets, 'Nenhum ticket filho recebido')])
  if (role === 'bug') relations.push(['Histórias vinculadas', ticketList(linkedStories, 'Sem vínculo explícito recebido')])
  if (role !== 'initiative') relations.push(['Tickets vinculados', ticketList(linked, 'Nenhum ticket vinculado recebido')])
  if (role !== 'initiative') relations.push(['Descrição', standard('description', item.description)])
  const groups: [string, string, Field[]][] = [
    ['Identificação', 'identification', identification],
    ['Pessoas e classificação', 'people', people],
    ['Planejamento', 'planning', planning],
    ['Conteúdo e relacionamentos', 'relations', relations],
  ]

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose])

  return <div className="qh-jira-detail-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="qh-v3-card qh-jira-detail-dialog" role="dialog" aria-modal="true" aria-label={`Detalhes de ${item.key}`}>
      <header><div><small>Detalhes do Jira</small><h3>{item.key}</h3><p>{item.summary}</p></div><button autoFocus type="button" aria-label="Fechar detalhes" onClick={onClose}><X size={17} /></button></header>
      <div className="qh-jira-detail-body">
        {groups.filter(([, , fields]) => fields.length).map(([title, group, fields]) => <section className={`qh-jira-detail-group is-${group}`} key={title}>
          <h4>{title}</h4>
          <dl>{fields.map(([label, value]) => <div className={['Descrição', 'Pai', 'Subtarefas', 'Tickets filhos', 'Tickets vinculados'].includes(label) ? 'is-wide' : undefined} key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>)}
        {role === 'test_plan' && <section className="qh-jira-test-data"><strong>Informações dos cenários</strong><p>{managementTestSummary(item)}</p></section>}
      </div>
      <footer><span>Coleta: {managementDate(collectedAt)} · {complete ? 'Completa' : 'Parcial'}</span>{item.url && <a href={item.url} target="_blank" rel="noreferrer"><ExternalLink size={13} />Abrir no Jira</a>}</footer>
    </section>
  </div>
}
