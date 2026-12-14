import { useState } from 'react'
import { API_URL, apiFetch } from '../services/api'
import { useClientes } from '../services/clientesContext'
import SeletorCliente from './SeletorCliente'

export default function GerenciarClientes() {
  const { clientes, id, recarregar } = useClientes()
  const [modo, setModo] = useState<'novo' | 'editar' | null>(null)
  const [nome, setNome] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [mensagem, setMensagem] = useState('')
  async function salvar(event: React.FormEvent) {
    event.preventDefault()
    setOcupado(true); setErro(''); setMensagem('')
    try {
      const resposta = await apiFetch(`${API_URL}/clients${modo === 'editar' ? `/${id}` : ''}`, {
        method: modo === 'editar' ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome }),
      })
      const dados = await resposta.json() as { detail?: string }
      if (!resposta.ok) throw new Error(typeof dados.detail === 'string' ? dados.detail : 'Não foi possível salvar o cliente.')
      await recarregar()
      setModo(null); setNome('')
      setMensagem(modo === 'editar' ? 'Nome do cliente atualizado.' : 'Cliente criado. Selecione-o para configurar sua conexão Jira.')
    } catch (falha) { setErro(falha instanceof Error ? falha.message : 'Falha ao salvar o cliente.') }
    finally { setOcupado(false) }
  }
  return <section className="qh-client-management" aria-label="Clientes">
    <div className="qh-client-actions"><SeletorCliente />
      <button type="button" disabled={ocupado} onClick={() => { setModo('novo'); setNome(''); setErro(''); setMensagem('') }}>Adicionar cliente</button>
      <button type="button" disabled={ocupado} onClick={() => { setModo('editar'); setNome(clientes.find(c => c.id === id)?.nome ?? ''); setErro(''); setMensagem('') }}>Editar nome</button>
    </div>
    {modo && <form onSubmit={event => void salvar(event)} className="qh-client-form"><label>{modo === 'novo' ? 'Nome do novo cliente' : 'Nome do cliente'}<input required maxLength={120} value={nome} disabled={ocupado} onChange={event => setNome(event.target.value)} /></label>
      <button className="qh-settings-save" type="submit" disabled={ocupado || !nome.trim()}>{ocupado ? 'Salvando...' : 'Salvar cliente'}</button>
      <button type="button" disabled={ocupado} onClick={() => setModo(null)}>Cancelar</button>
    </form>}
    {erro && <p role="alert">{erro}</p>}{mensagem && <p role="status">{mensagem}</p>}
  </section>
}
