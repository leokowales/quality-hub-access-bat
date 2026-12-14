import { createContext, useContext } from 'react'

export type Cliente = { id: string; nome: string }
type Catalogo = { clientes: Cliente[]; id: string; recarregar: () => Promise<void> }
export const ClientesContext = createContext<Catalogo | null>(null)

export function useClientes() {
  const context = useContext(ClientesContext)
  if (!context) throw new Error('Contexto de clientes indisponível.')
  return context
}
