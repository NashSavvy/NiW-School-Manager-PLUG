type BrandProps = { compact?: boolean; inverse?: boolean };

export default function Brand({ compact = false, inverse = false }: BrandProps) {
  return (
    <a className={`brand ${inverse ? 'brand--inverse' : ''}`} href="/" aria-label="NiW School Manager PLUG home">
      <span className="brand-mark" aria-hidden="true"><span>NiW</span></span>
      {!compact && (
        <span className="brand-copy">
          <strong>NiW School Manager <em>PLUG</em></strong>
          <small>Innovating Intelligence</small>
        </span>
      )}
    </a>
  );
}