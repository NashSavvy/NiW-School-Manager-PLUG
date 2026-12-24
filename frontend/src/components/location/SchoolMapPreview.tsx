interface SchoolMapPreviewProps {
  latitude: number;
  longitude: number;
  schoolName: string;
}

export default function SchoolMapPreview({ latitude, longitude, schoolName }: SchoolMapPreviewProps) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < 4 || latitude > 12.5 || longitude < -4 || longitude > 2.5) {
    return <div className="detail-map-placeholder"><span>⌖</span><strong>Map coordinates unavailable</strong><small>The application does not contain a valid coordinate pair.</small></div>;
  }

  const padding = 0.008;
  const bounds = [
    longitude - padding,
    latitude - padding,
    longitude + padding,
    latitude + padding,
  ].map((value) => value.toFixed(6)).join(',');
  const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik&marker=${latitude.toFixed(6)}%2C${longitude.toFixed(6)}`;

  return (
    <div className="detail-map-frame">
      <iframe
        title={`Map location for ${schoolName}`}
        src={mapUrl}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
      <div className="detail-map-caption">School premises pin · {latitude.toFixed(6)}, {longitude.toFixed(6)}</div>
    </div>
  );
}
