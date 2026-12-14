import { useClientes } from '../services/clientesContext'
import { selecionarCliente } from '../services/contextoCliente'

export default function SeletorCliente({ mostrarPrefixo = true }: { mostrarPrefixo?: boolean } = {}) {
  const { clientes, id } = useClientes()
  return <label className="qh-client-selector">
    <select aria-label="Cliente ativo" value={id} onChange={event => {
      const novo = clientes.find(cliente => cliente.id === event.target.value)
      if (novo && window.confirm(`Trocar para ${novo.nome}? Formulários não salvos serão descartados. Os dados já salvos serão preservados.`)) selecionarCliente(novo.id)
    }}>{clientes.map(cliente => <option key={cliente.id} value={cliente.id}>{mostrarPrefixo ? `Cliente: ${cliente.nome}` : cliente.nome}</option>)}</select>
  </label>
}
