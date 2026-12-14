import { ClipboardList } from 'lucide-react'
import GovernancaROT from './GovernancaROT'
import { useConsultaRecurso } from '../services/useConsultaRecurso'
import { consultarHistoricoGerencial, consultarRegistrosGerenciais, removerRegistroGerencial, salvarRegistroGerencial } from '../services/managementGovernanceRecords'
import '../styles/pages/RelatorioROT.css'

export default function RegistrosGerenciais({ followupId, referencia }: { followupId: string; referencia: number }) {
  const consulta = useConsultaRecurso(followupId, consultarRegistrosGerenciais, referencia)
  return <section className="rot-report hub-governance qh-management-records" aria-labelledby="management-records-title">
    <div className="rot-panel rot-governance-workspace">
      <h3 id="management-records-title"><ClipboardList size={17} strokeWidth={1.8} aria-hidden="true" />Registros gerenciais</h3>
      <GovernancaROT cicloId={followupId} consulta={consulta} compacto contexto="gestao" operacoes={{ salvar: salvarRegistroGerencial, remover: removerRegistroGerencial, historico: consultarHistoricoGerencial }} />
    </div>
  </section>
}
