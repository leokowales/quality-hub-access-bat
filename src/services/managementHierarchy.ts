import type { ManagementIssue } from './management'

export type ManagementTreeRow = { item: ManagementIssue; depth: number; ancestors: string[]; context: boolean; children: number }
const text = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')

/** Parent é a única fonte de hierarquia; relações de teste não viram filiação. */
export function managementHierarchy(all: ManagementIssue[], scope: ManagementIssue[], query = '', type = '', status = '') {
  const byKey = new Map(all.map(item => [item.key, item]))
  const matches = new Set(scope.filter(item => (!query || text(`${item.key} ${item.summary}`).includes(text(query.trim()))) &&
    (!type || item.issue_type === type) && (!status || item.status === status)).map(item => item.key))
  const included = new Set(matches)
  // An exact key search expands its descendants within the selected scope.
  const queryKey = text(query.trim())
  const root = queryKey ? scope.find(item => text(item.key) === queryKey && matches.has(item.key)) : undefined
  if (root) {
    const childrenByParent = new Map<string, string[]>()
    for (const item of scope) if (item.parent_key) childrenByParent.set(item.parent_key, [...(childrenByParent.get(item.parent_key) ?? []), item.key])
    const queue = [root.key]
    const seen = new Set(queue)
    while (queue.length) {
      for (const child of childrenByParent.get(queue.shift()!) ?? []) {
        if (seen.has(child)) continue
        seen.add(child)
        included.add(child)
        queue.push(child)
      }
    }
  }
  for (const key of matches) {
    let parent = byKey.get(key)?.parent_key
    const seen = new Set([key])
    while (parent && byKey.has(parent) && !seen.has(parent)) {
      seen.add(parent); included.add(parent); parent = byKey.get(parent)?.parent_key
    }
  }
  const children = new Map<string, string[]>()
  for (const key of included) {
    const parent = byKey.get(key)?.parent_key
    if (parent && parent !== key && included.has(parent)) children.set(parent, [...(children.get(parent) ?? []), key])
  }
  const visited = new Set<string>(), rows: ManagementTreeRow[] = []
  function branch(key: string, ancestors: string[]) {
    if (visited.has(key)) return
    visited.add(key)
    const item = byKey.get(key)
    if (!item) return
    const descendants = (children.get(key) ?? []).filter(child => !visited.has(child))
    rows.push({ item, ancestors, depth: ancestors.length, context: !matches.has(key), children: descendants.length })
    for (const child of descendants) branch(child, [...ancestors, key])
  }
  for (const key of included) if (!included.has(byKey.get(key)?.parent_key ?? '')) branch(key, [])
  // Dados cíclicos continuam consultáveis, sem laço nem duplicação.
  for (const key of included) if (!visited.has(key)) branch(key, [])
  return { rows, matches: matches.size }
}

export function managementNeighbours(item: ManagementIssue, all: ManagementIssue[], relations: ManagementIssue['relationships']) {
  const keys = new Set<string>()
  for (const relation of relations) {
    if (relation.tipo === 'parent') continue
    if (relation.origem === item.key) keys.add(relation.destino)
    if (relation.destino === item.key) keys.add(relation.origem)
  }
  return all.filter(other => other.key !== item.key && keys.has(other.key))
}
