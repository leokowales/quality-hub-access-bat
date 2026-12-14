import { useId, useState } from 'react'
import type { ManagementDetail } from '../services/management'
import { TrendingDown, TrendingUp, Minus, AlertTriangle, BarChart3, Bug, Layers3, Info, CalendarDays } from 'lucide-react'
import { managementDate, managementDay } from '../services/management'
import { managementIndicators } from '../services/managementIndicators'
import { managementDefectState, managementSla } from '../services/managementSla'
import '../styles/pages/EvolucaoGerencial.css'

const number = (value: number | null) => value === null ? '—' : value.toLocaleString('pt-BR')
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
export default function EvolucaoGerencial({ detail, team, onCoverage }: { detail: ManagementDetail; team: string; onCoverage?: () => void }) {
  const selectedTeams = team ? team.split('|') : []
  const [defectPage, setDefectPage] = useState(1)
  const [historyPage, setHistoryPage] = useState(1)
  const gradientId = useId().replace(/:/g, '')
  const snapshots = [...new Map([...(detail.history || []), detail.snapshot].map(snapshot => [snapshot.collected_at, snapshot])).values()]
    .filter(snapshot => Number.isFinite(Date.parse(snapshot.collected_at)))
    .sort((a, b) => Date.parse(a.collected_at) - Date.parse(b.collected_at))
  const collections = snapshots.map(snapshot => {
    const d = managementIndicators(selectedTeams.length > 0 ? snapshot.issues.filter(item => selectedTeams.includes(item.team_id)) : snapshot.issues)
    const defects = { pending: d.bugs.filter(item => managementDefectState(item, snapshot.collected_at) === 'pending').length, closed: d.bugs.filter(item => managementDefectState(item, snapshot.collected_at) === 'closed' && !managementSla(item, snapshot.collected_at).cancelled).length, unknown: d.bugs.filter(item => managementDefectState(item, snapshot.collected_at) === 'unknown').length }
    return { defects, snapshotComplete: snapshot.complete, at: snapshot.collected_at, day: managementDay(snapshot.collected_at), d, partial: !snapshot.complete || !d.complete }
  })
  const daily = [...new Map(collections.map(point => [point.day, point])).values()]
  const defectRows = [...daily].reverse()
  const historyRows = [...collections].reverse()
  const defectTotalPages = Math.max(1, Math.ceil(defectRows.length / 5))
  const historyTotalPages = Math.max(1, Math.ceil(historyRows.length / 5))
  const currentDefectPage = Math.min(defectPage, defectTotalPages)
  const currentHistoryPage = Math.min(historyPage, historyTotalPages)
  const latest = daily.at(-1)
  const previous = daily.at(-2)
  const series = [{ key: 'passed', label: 'Aprovados', color: '#17c784' }, { key: 'failed', label: 'Falhados', color: '#f04455' }, { key: 'remaining', label: 'Restantes', color: '#3288f6' }] as const
  const count = (point: typeof latest, key: typeof series[number]['key']) => !point?.d.available ? null : key === 'remaining' ? point.d.counts.in_progress + point.d.counts.not_run : point.d.counts[key]
  const totalCurrent = latest?.d.scenarioCount ?? null
  const totalBefore = previous?.d.scenarioCount ?? null
  const totalDelta = totalCurrent !== null && totalBefore !== null ? totalCurrent - totalBefore : null
  const passedCurrent = count(latest, 'passed'), passedBefore = count(previous, 'passed')
  const failedCurrent = count(latest, 'failed'), failedBefore = count(previous, 'failed')
  const trend = passedCurrent === null || passedBefore === null || failedCurrent === null || failedBefore === null ? null
    : passedCurrent < passedBefore || failedCurrent > failedBefore ? 'Atenção' : passedCurrent > passedBefore && failedCurrent <= failedBefore ? 'Avanço' : 'Estável'
  const maximum = Math.max(1, ...daily.flatMap(point => series.map(({ key }) => count(point, key) || 0)))
  const x = (index: number) => daily.length === 1 ? 440 : 55 + index / (daily.length - 1) * 770
  const y = (value: number) => 180 - value / maximum * 155
  const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
  return <div className="qh-manager-evolution">
    <section className="qh-v3-card qh-manager-evolution-feature is-scenarios"><div className="qh-v3-sectiontitle"><div className="qh-manager-evolution-heading"><span><BarChart3 size={18} /></span><h3>Evolução dos cenários</h3></div><span>Última coleta salva de cada dia</span></div>
      {daily.length < 2 && <p className="qh-manager-evolution-note">Uma coleta disponível. A evolução aparecerá após salvar uma nova atualização; dias anteriores não são reconstruídos.</p>}
      <div className="qh-manager-evolution-chart"><svg viewBox="0 0 870 215" role="img" aria-label={`Evolução dos cenários em ${daily.length} dias com coletas salvas`}>
        <defs>{series.map(({ key, color }) => <linearGradient key={key} id={`${gradientId}-${key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={key === 'passed' ? .24 : key === 'remaining' ? .13 : .11} /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient>)}</defs>
        {[0, 1, 2, 3, 4].map(tick => <g key={tick}><line x1="55" x2="825" y1={y(maximum * tick / 4)} y2={y(maximum * tick / 4)} className="qh-manager-evolution-grid" /><text x="45" y={y(maximum * tick / 4) + 4} textAnchor="end">{number(Math.round(maximum * tick / 4))}</text></g>)}
        {series.flatMap(({ key }) => {
          const groups: { index: number; value: number }[][] = []
          daily.forEach((point, index) => {
            const value = count(point, key)
            if (value === null) return
            if (index === 0 || count(daily[index - 1], key) === null) groups.push([])
            groups[groups.length - 1].push({ index, value })
          })
          return groups.filter(group => group.length > 1).map((group, index) => <path key={`${key}-${index}`} d={`M ${x(group[0].index)} 180 ${group.map(point => `L ${x(point.index)} ${y(point.value)}`).join(' ')} L ${x(group[group.length - 1].index)} 180 Z`} fill={`url(#${gradientId}-${key})`} />)
        })}
        {series.map(({ key, label, color }) => <g key={key}>{daily.map((point, index) => {
          const value = count(point, key)
          const before = count(daily[index - 1], key)
          return value === null ? null : <g key={point.at}>{index > 0 && before !== null && <line x1={x(index - 1)} y1={y(before)} x2={x(index)} y2={y(value)} stroke={color} strokeWidth="2" />}<circle cx={x(index)} cy={y(value)} r="4" fill={color}><title>{`${shortDay(point.day)}: ${number(value)} ${label}` }</title></circle></g>
        })}</g>)}
        {daily.map((point, index) => (index === 0 || index === daily.length - 1 || index % Math.ceil(daily.length / 8) === 0) && <text key={point.at} x={x(index)} y="205" textAnchor="middle">{shortDay(point.day)}</text>)}
      </svg><div className="qh-manager-evolution-legend">{series.map(({ key, label, color }) => <div key={key}><i style={{ background: color }} /><span>{label}</span><strong>{number(count(latest, key))}</strong></div>)}</div></div>
      <p className="qh-manager-evolution-note"><Info size={14} />Restantes = em andamento + não executados. Cenários vinculados sem resumo são considerados não executados por padrão. Coletas parciais podem ter bases diferentes; a variação não indica, por si só, avanço ou regressão.</p>
    </section>
    <section className="qh-v3-card qh-manager-evolution-feature is-delta"><div className="qh-v3-sectiontitle"><div className="qh-manager-evolution-heading"><span><BarChart3 size={18} /></span><h3>Evolução em relação ao dia anterior</h3></div><span className="qh-manager-evolution-period"><CalendarDays size={13} />{previous && latest ? `${shortDay(previous.day)} → ${shortDay(latest.day)}` : 'Primeira referência'}</span></div><div className="qh-manager-evolution-deltas">{series.map(({ key, label }) => {
      const current = count(latest, key), before = count(previous, key)
      const delta = current !== null && before !== null ? current - before : null
      const favorable = delta !== null && delta !== 0 && (key === 'passed' ? delta > 0 : delta < 0)
      const direction = delta === null ? null : delta > 0 ? 'Aumento' : delta < 0 ? 'Redução' : 'Sem alteração'
      const tone = delta === null || delta === 0 ? 'is-neutral' : favorable ? 'is-positive' : 'is-negative'
      const relative = delta !== null && before !== null && before > 0 ? delta / before * 100 : null
      return <div key={key}><span>{label}</span><strong className={`qh-manager-evolution-change ${tone}`} title={direction ? `${direction} de ${label.toLowerCase()}. Compare também o escopo e a cobertura das coletas.` : undefined}>{delta === null ? '—' : `${delta > 0 ? '+' : ''}${number(delta)}`}{delta !== null && <span className="qh-manager-evolution-change-icon" aria-label={direction || undefined}>{delta > 0 ? <TrendingUp size={14} /> : delta < 0 ? <TrendingDown size={14} /> : <Minus size={14} />}</span>}</strong><small>{previous ? `De ${number(before)} para ${number(current)}` : 'Aguardando outra coleta'}</small>{relative !== null ? <small className={`qh-manager-evolution-relative ${tone}`}>{relative > 0 ? '+' : ''}{percent(relative)}</small> : previous && delta !== null && delta !== 0 ? <small>Sem base anterior para percentual</small> : null}</div>
    })}<div><span>Total de cenários</span><strong className="qh-manager-evolution-change is-neutral">{totalDelta === null ? '—' : `${totalDelta > 0 ? '+' : ''}${number(totalDelta)}`}</strong><small>{totalDelta === null ? 'Aguardando outra referência' : `De ${number(totalBefore)} para ${number(totalCurrent)}`}</small>{totalDelta !== null && totalBefore !== null && totalBefore > 0 && <small>{percent(totalDelta / totalBefore * 100)}</small>}</div><div className="qh-manager-evolution-diagnosis"><span>Tendência da qualidade</span><strong className={trend === 'Atenção' ? 'is-negative' : trend === 'Avanço' ? 'is-positive' : 'is-neutral'}><span className={`qh-manager-evolution-status-icon ${trend === 'Atenção' ? 'is-warning' : ''}`}>{trend === 'Atenção' ? <AlertTriangle size={14} /> : trend === 'Avanço' ? <TrendingUp size={14} /> : <Minus size={14} />}</span>{trend || '—'}</strong><small>{trend === 'Atenção' ? 'Houve aumento de falhas ou queda nas aprovações.' : trend === 'Avanço' ? 'Mais aprovações, sem aumento de falhas.' : trend === 'Estável' ? 'Sem avanço ou alerta identificado.' : 'Aguardando outra referência.'}</small></div></div>{(latest?.partial || previous?.partial) && <p className="qh-manager-evolution-note"><Info size={14} /> <span>Dados parciais na {latest?.partial && previous?.partial ? 'coleta atual e anterior' : latest?.partial ? 'coleta atual' : 'coleta anterior'}: compare a cobertura e o escopo antes de interpretar as variações. {onCoverage && <button type="button" className="qh-management-cockpit-link" onClick={onCoverage}>Ver cobertura dos dados atuais</button>}</span></p>}</section>
    <div className="qh-manager-evolution-lower-grid">
      <section className="qh-v3-card qh-manager-evolution-feature is-defects"><div className="qh-v3-sectiontitle"><div className="qh-manager-evolution-heading"><span><Bug size={18} /></span><h3>Evolução dos defeitos</h3></div><span>Última coleta salva de cada dia</span></div><div className="qh-manager-evolution-table"><table><thead><tr>{['Data', 'Pendentes', 'Encerrados, exceto cancelados', 'Não classificados', 'Total de defeitos', 'Coleta'].map(label => <th key={label} title={label}>{label}</th>)}</tr></thead><tbody>{defectRows.slice((currentDefectPage - 1) * 5, currentDefectPage * 5).map(point => { const values = [managementDate(point.at), number(point.defects.pending), number(point.defects.closed), number(point.defects.unknown), number(point.d.bugs.length), point.snapshotComplete ? 'Coleta completa' : 'Coleta parcial']; return <tr key={point.at} className={point.at === latest?.at ? 'is-latest' : undefined}>{values.map((value, index) => <td key={index} title={value}>{value}</td>)}</tr> })}</tbody></table></div>{defectRows.length > 5 && <nav className="qh-evolution-pagination" aria-label="Paginacão da evolução de defeitos"><span>{(currentDefectPage - 1) * 5 + 1}–{Math.min(currentDefectPage * 5, defectRows.length)} de {defectRows.length} registros</span><div><button type="button" disabled={currentDefectPage === 1} onClick={() => setDefectPage(currentDefectPage - 1)}>Anterior</button><span>Página {currentDefectPage} de {defectTotalPages}</span><button type="button" disabled={currentDefectPage === defectTotalPages} onClick={() => setDefectPage(currentDefectPage + 1)}>Próxima</button></div></nav>}<p className="qh-manager-evolution-note"><Info size={14} />Totais observados em cada coleta; mudanças de escopo e coletas parciais podem afetar a comparação. A tabela não representa defeitos criados ou concluídos no período.</p></section>
      <section className="qh-v3-card qh-manager-evolution-feature is-history"><div className="qh-v3-sectiontitle"><div className="qh-manager-evolution-heading"><span><Layers3 size={18} /></span><h3>Histórico das coletas</h3></div><span>{collections.length} coletas salvas</span></div><div className="qh-manager-evolution-table"><table><thead><tr>{['Data da coleta', 'Aprovados', 'Falhados', 'Restantes', 'Total considerado', 'Execução', 'Aprovação', 'Completude dos dados'].map(label => <th key={label} title={label}>{label}</th>)}</tr></thead><tbody>{historyRows.slice((currentHistoryPage - 1) * 5, currentHistoryPage * 5).map(point => { const values = [managementDate(point.at), number(count(point, 'passed')), number(count(point, 'failed')), number(count(point, 'remaining')), number(point.d.available ? point.d.counts.total : null), percent(point.d.execution), percent(point.d.approval), point.partial ? 'Dados parciais' : 'Dados completos']; return <tr key={point.at} className={point.at === latest?.at ? 'is-latest' : undefined}>{values.map((value, index) => <td key={index} title={value}>{value}</td>)}</tr> })}</tbody></table></div>{historyRows.length > 5 && <nav className="qh-evolution-pagination" aria-label="Paginacão do histórico de coletas"><span>{(currentHistoryPage - 1) * 5 + 1}–{Math.min(currentHistoryPage * 5, historyRows.length)} de {historyRows.length} registros</span><div><button type="button" disabled={currentHistoryPage === 1} onClick={() => setHistoryPage(currentHistoryPage - 1)}>Anterior</button><span>Página {currentHistoryPage} de {historyTotalPages}</span><button type="button" disabled={currentHistoryPage === historyTotalPages} onClick={() => setHistoryPage(currentHistoryPage + 1)}>Próxima</button></div></nav>}<p className="qh-manager-evolution-note"><Info size={14} />Dados completos: coleta completa e planos com dados suficientes e consistentes, incluindo planos sem cenários e cenários vinculados considerados não executados por padrão. Dados parciais: coleta incompleta ou ao menos um plano com dados insuficientes ou inconsistentes. O filtro de time e a exclusão de planos cancelados são aplicados a cada coleta.</p></section>
    </div>
  </div>
}
