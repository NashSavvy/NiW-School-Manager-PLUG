import { useEffect, useRef, useState } from 'react';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

interface SchoolLocationPickerProps {
  value: Coordinates | null;
  onChange: (value: Coordinates) => void;
}

type LeafletMapLike = {
  setView: (point: [number, number], zoom: number) => LeafletMapLike;
  on: (event: string, callback: (event: { latlng: { lat: number; lng: number } }) => void) => void;
  invalidateSize: () => void;
  remove: () => void;
};

type LeafletMarkerLike = {
  addTo: (map: LeafletMapLike) => LeafletMarkerLike;
  setLatLng: (point: [number, number]) => LeafletMarkerLike;
  on: (event: string, callback: () => void) => void;
  getLatLng: () => { lat: number; lng: number };
};

type LeafletLike = {
  map: (element: HTMLElement, options?: Record<string, unknown>) => LeafletMapLike;
  tileLayer: (url: string, options: Record<string, unknown>) => { addTo: (map: LeafletMapLike) => void };
  marker: (point: [number, number], options?: Record<string, unknown>) => LeafletMarkerLike;
  divIcon: (options: Record<string, unknown>) => unknown;
};

declare global {
  interface Window {
    L?: LeafletLike;
  }
}

const GHANA_CENTER: [number, number] = [7.9465, -1.0232];
const LEAFLET_VERSION = '1.9.4';

function loadLeaflet(): Promise<LeafletLike> {
  if (window.L) return Promise.resolve(window.L);

  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>('script[data-niw-leaflet]');
    const finish = () => window.L ? resolve(window.L) : reject(new Error('The map library did not initialise.'));

    if (!document.querySelector('link[data-niw-leaflet]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;
      link.dataset.niwLeaflet = 'true';
      document.head.appendChild(link);
    }

    if (existingScript) {
      existingScript.addEventListener('load', finish, { once: true });
      existingScript.addEventListener('error', () => reject(new Error('The map library could not be loaded.')), { once: true });
      if (window.L) finish();
      return;
    }

    const script = document.createElement('script');
    script.src = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
    script.async = true;
    script.dataset.niwLeaflet = 'true';
    script.onload = finish;
    script.onerror = () => reject(new Error('The map library could not be loaded.'));
    document.body.appendChild(script);
  });
}

export default function SchoolLocationPicker({ value, onChange }: SchoolLocationPickerProps) {
  const mapElementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMapLike | null>(null);
  const markerRef = useRef<LeafletMarkerLike | null>(null);
  const onChangeRef = useRef(onChange);
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mapMessage, setMapMessage] = useState('Loading the location map…');

  onChangeRef.current = onChange;

  useEffect(() => {
    let disposed = false;
    loadLeaflet()
      .then((library) => {
        if (disposed || !mapElementRef.current) return;
        const map = library.map(mapElementRef.current, { scrollWheelZoom: false }).setView(
          value ? [value.latitude, value.longitude] : GHANA_CENTER,
          value ? 15 : 6,
        );

        library.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        }).addTo(map);

        const selectPoint = (latitude: number, longitude: number) => {
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
          if (latitude < 4 || latitude > 12.5 || longitude < -4 || longitude > 2.5) {
            setMapMessage('Please select a location within Ghana.');
            return;
          }
          if (!markerRef.current) {
            markerRef.current = library.marker([latitude, longitude], {
              draggable: true,
              icon: library.divIcon({
                className: 'niw-map-pin',
                html: '<span></span>',
                iconSize: [24, 32],
                iconAnchor: [12, 28],
              }),
            }).addTo(map);
            markerRef.current.on('dragend', () => {
              const point = markerRef.current?.getLatLng();
              if (point) onChangeRef.current({ latitude: point.lat, longitude: point.lng });
            });
          } else {
            markerRef.current.setLatLng([latitude, longitude]);
          }
          onChangeRef.current({ latitude, longitude });
          setMapMessage('Location pin selected. You can drag it to adjust the position.');
        };

        map.on('click', (event) => selectPoint(event.latlng.lat, event.latlng.lng));
        if (value) selectPoint(value.latitude, value.longitude);
        mapRef.current = map;
        setMapStatus('ready');
        setMapMessage('Click the map to place a pin, or drag the pin to adjust it.');
        window.setTimeout(() => map.invalidateSize(), 100);
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setMapStatus('error');
          setMapMessage(error instanceof Error ? error.message : 'The map is unavailable.');
        }
      });

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!value || !mapRef.current || !window.L) return;
    const point: [number, number] = [value.latitude, value.longitude];
    if (!markerRef.current) {
      markerRef.current = window.L.marker(point, {
        draggable: true,
        icon: window.L.divIcon({
          className: 'niw-map-pin',
          html: '<span></span>',
          iconSize: [24, 32],
          iconAnchor: [12, 28],
        }),
      }).addTo(mapRef.current);
      markerRef.current.on('dragend', () => {
        const next = markerRef.current?.getLatLng();
        if (next) onChangeRef.current({ latitude: next.lat, longitude: next.lng });
      });
    } else {
      markerRef.current.setLatLng(point);
    }
    mapRef.current.setView(point, 15);
  }, [value?.latitude, value?.longitude]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setMapMessage('This browser does not provide location access. Place the pin manually.');
      return;
    }
    setMapMessage('Finding this device’s location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        if (point.latitude < 4 || point.latitude > 12.5 || point.longitude < -4 || point.longitude > 2.5) {
          setMapMessage('Your current location appears to be outside Ghana. Place the school pin manually.');
          return;
        }
        if (mapRef.current) mapRef.current.setView([point.latitude, point.longitude], 16);
        if (window.L && mapRef.current) {
          if (!markerRef.current) {
            markerRef.current = window.L.marker([point.latitude, point.longitude], {
              draggable: true,
              icon: window.L.divIcon({
                className: 'niw-map-pin',
                html: '<span></span>',
                iconSize: [24, 32],
                iconAnchor: [12, 28],
              }),
            }).addTo(mapRef.current);
            markerRef.current.on('dragend', () => {
              const next = markerRef.current?.getLatLng();
              if (next) onChangeRef.current({ latitude: next.lat, longitude: next.lng });
            });
          } else markerRef.current.setLatLng([point.latitude, point.longitude]);
        }
        onChangeRef.current(point);
        setMapMessage('Device location selected. Confirm that this is the school premises.');
      },
      () => setMapMessage('Location access was not granted. You can still place a pin manually.'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  };

  return (
    <section className="location-picker" aria-label="School map location picker">
      <div className="map-toolbar">
        <div>
          <strong>Pin the school premises</strong>
          <p>Click the map to place the marker. Drag it to refine the position.</p>
        </div>
        <button type="button" className="button button--outline button--small" onClick={useCurrentLocation}>
          Use my location
        </button>
      </div>
      <div className={`map-canvas ${mapStatus === 'error' ? 'map-canvas--error' : ''}`} ref={mapElementRef}>
        {mapStatus === 'loading' && <div className="map-overlay">Loading map…</div>}
        {mapStatus === 'error' && <div className="map-overlay">Map unavailable. Check your connection or use the GhanaPostGPS address resolver.</div>}
      </div>
      <div className="map-footnote"><span className="map-footnote-dot" /> {mapMessage}</div>
      {value && (
        <div className="coordinate-readout">
          <span>Latitude <strong>{value.latitude.toFixed(6)}</strong></span>
          <span>Longitude <strong>{value.longitude.toFixed(6)}</strong></span>
        </div>
      )}
      <p className="map-attribution-note">Map data © OpenStreetMap contributors. The map is used to select the school location; the GhanaPostGPS address is stored separately.</p>
    </section>
  );
}
