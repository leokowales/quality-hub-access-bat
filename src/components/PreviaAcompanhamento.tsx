import { BookOpen, Bug, FileCheck2, Layers, Zap } from 'lucide-react'
import type { ManagementDetail, ManagementIssue } from '../services/management'

type Props = { detail: ManagementDetail; selectedTeams: string[] | null; onSelectTeams: (ids: string[] | null) => void; disabled: boolean }
const roles = { initiative: { label: 'Iniciativa', Icon: Zap }, epic: { label: 'Épico', Icon: Layers }, story: { label: 'História', Icon: BookOpen }, test_plan: { label: 'Plano de testes', Icon: FileCheck2 }, bug: { label: 'Defeito', Icon: Bug } }

function issueRole(item: ManagementIssue): keyof typeof roles | null {
  if (item.role && item.role in roles) return item.role as keyof typeof roles
  const name = item.issue_type.toLocaleLowerCase('pt-BR')
  if (['iniciativa', 'initiative'].includes(name)) return 'initiative'
  if (['epic', 'épico'].includes(name)) return 'epic'
  if (['história', 'historia', 'story', 'user story'].includes(name)) return 'story'
  if (name.includes('test plan')) return 'test_plan'
  if (['bug', 'sub-bug'].includes(name)) return 'bug'
  return null
}

export default function PreviaAcompanhamento({ detail, selectedTeams, onSelectTeams, disabled }: Props) {
  const items = detail.snapshot.issues
  const byKey = new Map(items.map(item => [item.key, item]))
  const childrenByParent = new Map<string, ManagementIssue[]>()
  for (const item of items) if (item.parent_key && item.key !== item.parent_key) {
    const children = childrenByParent.get(item.parent_key) ?? []
    children.push(item)
    childrenByParent.set(item.parent_key, children)
  }
  const seen = new Set<string>()
  const roots = items.filter(item => (item.key === detail.scope.root_key || !item.parent_key || !byKey.has(item.parent_key)) &&
    !(item.origin === 'related' && ['test_plan', 'bug'].includes(issueRole(item) ?? '')))
  function branch(item: ManagementIssue): React.ReactNode {
    if (seen.has(item.key) || seen.size >= 200) return null
    seen.add(item.key)
    const children = (childrenByParent.get(item.key) ?? []).filter(child => !seen.has(child.key))
    const role = issueRole(item), descriptor = role ? roles[role] : { label: item.issue_type, Icon: FileCheck2 }
    const row = <><span className={`qh-management-tree-icon is-${role ?? 'other'}`}><descriptor.Icon size={13} /></span><strong>{item.key}{item.summary && item.summary !== item.key ? ` · ${item.summary}` : ''}</strong><span className="qh-management-type-badge">{descriptor.label}</span></>
    return children.length ? <details key={item.key} open><summary>{row}</summary><div className="qh-management-tree-children">{children.map(branch)}</div></details> : <div key={item.key} className="qh-management-tree-leaf">{row}</div>
  }
  const tree = roots.map(branch)
  const remaining = items.filter(item => !seen.has(item.key)).map(branch)
  const chosen = selectedTeams ?? detail.available_teams.map(team => team.id)
  return <div className="qh-management-search-preview"><div className="qh-management-tree" aria-label="Hierarquia encontrada">{tree}{remaining.some(Boolean) && <details><summary>Vínculos adicionais</summary><div className="qh-management-tree-children">{remaining}</div></details>}{!items.length && <p>Nenhuma demanda encontrada neste recorte.</p>}{items.length > 200 && <p>Prévia limitada a 200 itens. Todos os itens coletados estarão disponíveis na conferência.</p>}</div>
    <section className="qh-management-preview-teams"><h4>Times envolvidos</h4><p>{detail.scope.mode === 'demand' ? 'Selecione todos, alguns ou um time.' : 'Times encontrados no escopo escolhido.'}</p>
      <fieldset disabled={disabled || detail.scope.mode !== 'demand'}><label className="qh-management-all-teams"><input type="checkbox" checked={selectedTeams === null} onChange={event => onSelectTeams(event.target.checked ? null : detail.available_teams.map(team => team.id))} />Todos os times envolvidos</label>
        {detail.available_teams.map(team => <label key={team.id}><input type="checkbox" checked={chosen.includes(team.id)} onChange={event => onSelectTeams(event.target.checked ? [...chosen, team.id] : chosen.filter(id => id !== team.id))} />{team.name}</label>)}
      </fieldset><footer>{selectedTeams === null ? 'Todos os times selecionados' : `${selectedTeams.length} selecionados`}</footer>
    </section></div>
}
