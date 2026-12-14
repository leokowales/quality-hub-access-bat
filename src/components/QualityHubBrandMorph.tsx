type Props = { collapsed: boolean }

export default function QualityHubBrandMorph({ collapsed }: Props) {
  return <div className={`qh-brand-morph${collapsed ? ' is-collapsed' : ''}`} aria-label="QualityHub">
    <svg viewBox="0 0 140 40" aria-hidden="true">
      <defs>
        <clipPath id="qh-brand-q-clip" clipPathUnits="userSpaceOnUse"><rect width="144" height="176" /></clipPath>
        <clipPath id="qh-brand-h-clip" clipPathUnits="userSpaceOnUse"><rect x="144" width="96" height="176" /></clipPath>
      </defs>
      <g className="qh-brand-mark qh-brand-mark-q">
        <g transform="translate(0 9) scale(.125)"><use href="/qualityhub-mark.svg#mark" clipPath="url(#qh-brand-q-clip)" /></g>
      </g>
      <g className="qh-brand-mark qh-brand-mark-h">
        <g transform="translate(0 9) scale(.125)"><use href="/qualityhub-mark.svg#mark" clipPath="url(#qh-brand-h-clip)" /></g>
      </g>
      <g className="qh-brand-word" role="presentation">
        <text className="qh-brand-letter qh-brand-word-q" x="0" y="28">Q</text>
        <text className="qh-brand-complement qh-brand-quality-rest" x="16" y="28">uality</text>
        <text className="qh-brand-letter qh-brand-word-h" x="72" y="28">H</text>
        <text className="qh-brand-complement qh-brand-hub-rest" x="89" y="28">ub</text>
      </g>
    </svg>
  </div>
}
