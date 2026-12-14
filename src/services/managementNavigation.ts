import { obterClienteId } from './contextoCliente'

export function readManagementNavigation(key: string): string {
  try { return sessionStorage.getItem(`qh-manager-navigation:${obterClienteId()}:${key}`) || '' } catch { return '' }
}
export function saveManagementNavigation(key: string, value: string) {
  try {
    const storageKey = `qh-manager-navigation:${obterClienteId()}:${key}`
    if (value) sessionStorage.setItem(storageKey, value)
    else sessionStorage.removeItem(storageKey)
  } catch { /* Navegação continua disponível sem armazenamento. */ }
}
