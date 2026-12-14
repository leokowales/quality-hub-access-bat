import { ArrowRight, AlertTriangle, Users, Clock3, UserX, Tags, Code2, CircleHelp, Flag, UserRoundSearch, ShieldAlert, Ban } from 'lucide-react'
import type { DefectAttention } from '../services/managementDefectAttention'

const icon = (id: string) => id === 'team' ? Users : id === 'sla' ? Clock3 : id === 'canceled' ? Ban : id === 'missing-owner' ? UserX : id === 'missing-reporter' ? UserRoundSearch : id === 'missing-categories' ? Tags : id === 'missing-developer' ? Code2 : id === 'missing-cause' ? CircleHelp : id === 'missing-priority' ? Flag : AlertTriangle

export default function AtencoesDefeitosGerenciais({ groups, activeId, variant = 'full', onSelect }: { groups: DefectAttention[]; activeId?: string; variant?: 'full' | 'compact'; onSelect: (group: DefectAttention) => void }) {
  if (variant === 'compact') {
    const occurrences = groups.reduce((total, group) => total + group.keys.length, 0)
    return <div className="qh-manager-defect-alerts is-compact"><div className="qh-manager-defect-alerts-compact-title"><h4>Defeitos que exigem atenção</h4><span>{occurrences} ocorrências</span></div><div>{groups.length ? groups.map(group => { const Icon = icon(group.id); return <button key={group.id} type="button" title={group.description} onClick={() => onSelect(group)}><Icon size={15} /><strong>{group.title}</strong><b>{group.keys.length}</b><ArrowRight size={13} /></button> }) : <p>Nenhuma pendência no recorte.</p>}</div></div>
  }
  const occurrences = groups.reduce((total, group) => total + group.keys.length, 0)
  return <><div className="qh-v3-sectiontitle"><div className="qh-manager-governance-heading"><span><ShieldAlert size={18} /></span><div><h3>Defeitos que exigem atenção</h3><p>Selecione uma pendência para filtrar os defeitos associados.</p></div></div><span>{occurrences} ocorrências</span></div><div>{groups.length ? groups.map(group => { const Icon = icon(group.id); return <button className={activeId === group.id ? 'is-active' : ''} key={group.id} type="button" onClick={() => onSelect(group)}><Icon size={16} /><span><strong>{group.title}</strong><small>{group.description}</small></span><b>{group.keys.length}</b><ArrowRight size={14} /></button> }) : <p>Nenhum defeito pendente nas condições de atenção avaliadas.</p>}</div></>
}
