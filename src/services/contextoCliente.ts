// Each tab owns its selected context. Requests capture it before starting.
const CHAVE = 'quality-hub-cliente-id'
let id = (() => { try { return sessionStorage.getItem(CHAVE) || 'principal' } catch { return 'principal' } })()
let controller = new AbortController()
const ouvintes = new Set<() => void>()

export const obterClienteId = () => id
export const obterSinalCliente = () => controller.signal
export const assinarCliente = (ouvinte: () => void) => { ouvintes.add(ouvinte); return () => { ouvintes.delete(ouvinte) } }

export function selecionarCliente(novo: string) {
  if (novo === id) return
  controller.abort()
  controller = new AbortController()
  id = novo
  try {
    sessionStorage.setItem(CHAVE, novo)
    sessionStorage.removeItem('quality-hub-revisao-iteracao-aberta')
  } catch { /* Context remains usable in memory. */ }
  for (const ouvinte of ouvintes) ouvinte()
  window.dispatchEvent(new Event('quality-hub-cliente-alterado'))
}
