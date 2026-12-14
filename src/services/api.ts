import { criarClienteLocal } from './sessaoLocal'
import { obterClienteId, obterSinalCliente } from './contextoCliente'

export const API_URL = (import.meta.env.VITE_QUALITYHUB_DESKTOP === '1'
  ? window.location.origin
  : import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8010').replace(/\/+$/, '')

const cliente = criarClienteLocal({
  apiUrl: API_URL,
  armazenamento: {
    getItem: key => window.sessionStorage.getItem(key),
    setItem: (key, value) => window.sessionStorage.setItem(key, value),
    removeItem: key => window.sessionStorage.removeItem(key),
  },
  buscar: window.fetch.bind(window),
  aoInvalidar: () => window.dispatchEvent(new Event('quality-hub-sessao-invalidada')),
})

export const { salvarSessao, encerrarSessao, limparSessao, possuiSessao } = cliente

export const apiFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), API_URL)
  const operacional = /^\/(configuration(?:\/|$)|integration-profile(?:\/|$)|management\/followups(?:\/|$)|jira\/|iterations(?:\/|$)|sprint-ativa(?:\/|$))/.test(url.pathname)
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  headers.delete('X-QualityHub-Cliente')
  if (!operacional) return cliente.apiFetch(input, { ...init, headers })
  const identity = obterClienteId()
  const contextSignal = obterSinalCliente()
  const originalSignal = init?.signal ?? (input instanceof Request ? input.signal : null)
  const signal = originalSignal ? AbortSignal.any([originalSignal, contextSignal]) : contextSignal
  headers.set('X-QualityHub-Cliente', identity)
  const response = await cliente.apiFetch(input, { ...init, headers, signal })
  // Finish reading under the captured context too; switching may happen while
  // receiving a large response after its headers have already arrived.
  const body = await response.arrayBuffer()
  if (contextSignal.aborted || identity !== obterClienteId()) throw new DOMException('O cliente selecionado mudou.', 'AbortError')
  return new Response([204, 205, 304].includes(response.status) ? null : body, {
    status: response.status, statusText: response.statusText, headers: response.headers,
  })
}
