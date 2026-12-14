import { Fragment, useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { API_URL, apiFetch } from '../services/api'
import { assinarCliente, obterClienteId, selecionarCliente } from '../services/contextoCliente'
import { ClientesContext } from '../services/clientesContext'
import type { Cliente } from '../services/clientesContext'
import '../styles/base/Clientes.css'

// Operational screens only mount after the catalog and stored selection agree.
export default function AreaClientes({ children }: { children: ReactNode }) {
  const id = useSyncExternalStore(assinarCliente, obterClienteId)
  const [clientes, setClientes] = useState<Cliente[] | null>(null)
  const [erro, setErro] = useState('')
  const [tentativa, setTentativa] = useState(0)
  async function recarregar() {
    const resposta = await apiFetch(`${API_URL}/clients`)
    if (!resposta.ok) throw new Error('Não foi possível consultar os clientes.')
    const dados = await resposta.json() as Cliente[]
    setClientes(dados)
  }
  useEffect(() => {
    let ativo = true
    void apiFetch(`${API_URL}/clients`).then(async resposta => {
      if (!resposta.ok) throw new Error('Não foi possível consultar os clientes. Confira o backend e tente novamente.')
      const dados = await resposta.json() as Cliente[]
      if (!ativo) return
      if (!dados.length) throw new Error('Nenhum contexto de cliente foi encontrado nesta instalação.')
      if (!dados.some(cliente => cliente.id === obterClienteId())) selecionarCliente('principal')
      setClientes(dados)
      setErro('')
    }).catch(falha => { if (ativo) setErro(falha instanceof Error ? falha.message : 'Falha ao consultar clientes.') })
    return () => { ativo = false }
  }, [tentativa])
  if (erro) return <main className="qh-client-feedback"><p role="alert">{erro}</p><button type="button" onClick={() => setTentativa(v => v + 1)}>Tentar novamente</button></main>
  if (!clientes || !clientes.some(cliente => cliente.id === id)) return <p role="status">Consultando clientes...</p>
  return <ClientesContext.Provider value={{ clientes, id, recarregar }}><Fragment key={id}>{children}</Fragment></ClientesContext.Provider>
}
