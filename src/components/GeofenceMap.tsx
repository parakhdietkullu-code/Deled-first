import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation } from 'lucide-react';
import type { GeofenceLocation } from '../types.ts';

export interface GeofenceMapProps {
  target: GeofenceLocation;
  traineeCoords: { lat: number; lng: number };
  distanceMeters: number;
  insideGeofence: boolean;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  traineeLabel?: string;
}

function createPinIcon(color: string, borderColor: string, label: string): L.DivIcon {
  return L.divIcon({
    className: 'diet-kullu-map-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="width:28px;height:28px;border-radius:9999px;background:${color};border:2.5px solid ${borderColor};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(15,23,42,0.35);">
        <div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div>
      </div>
      <div style="margin-top:3px;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,0.95);border:1px solid #CBD5E1;color:#0F172A;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.12);">${label}</div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export const GeofenceMap: React.FC<GeofenceMapProps> = ({
  target,
  traineeCoords,
  distanceMeters,
  insideGeofence,
  onPickCoords,
  traineeLabel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const targetMarkerRef = useRef<L.Marker | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onPickRef = useRef(onPickCoords);
  const prevTargetKeyRef = useRef<string>('');

  useEffect(() => {
    onPickRef.current = onPickCoords;
  }, [onPickCoords]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [target.lat, target.lng],
      zoom: 16,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (onPickRef.current) {
        onPickRef.current({
          lat: +ev.latlng.lat.toFixed(6),
          lng: +ev.latlng.lng.toFixed(6),
        });
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      targetMarkerRef.current = null;
      userMarkerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const targetLatLng: [number, number] = [target.lat, target.lng];
    const userLatLng: [number, number] = [traineeCoords.lat, traineeCoords.lng];

    const targetKey = `${target.id}-${target.lat.toFixed(5)}-${target.lng.toFixed(5)}`;
    if (prevTargetKeyRef.current !== targetKey) {
      prevTargetKeyRef.current = targetKey;
      map.setView(targetLatLng, 16, { animate: true });
    }

    // Target Marker
    const targetIcon = createPinIcon('#1B365D', '#0F2342', target.code || 'Target');
    if (!targetMarkerRef.current) {
      targetMarkerRef.current = L.marker(targetLatLng, { icon: targetIcon }).addTo(map);
    } else {
      targetMarkerRef.current.setLatLng(targetLatLng);
      targetMarkerRef.current.setIcon(targetIcon);
    }
    targetMarkerRef.current.bindPopup(
      `<div style="font-size:12px;line-height:1.4;">
        <strong style="color:#1B365D;">${target.name}</strong><br/>
        <span style="font-family:monospace;">${target.lat.toFixed(5)}, ${target.lng.toFixed(5)}</span><br/>
        Allowed Radius: <strong>${target.radiusMeters}m</strong>
      </div>`
    );

    // Geofence Radius Circle
    const strokeColor = insideGeofence ? '#059669' : '#DC2626';
    const fillColor = insideGeofence ? '#10B981' : '#EF4444';
    if (!circleRef.current) {
      circleRef.current = L.circle(targetLatLng, {
        radius: target.radiusMeters,
        color: strokeColor,
        weight: 2,
        opacity: 0.9,
        fillColor,
        fillOpacity: 0.16,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng(targetLatLng);
      circleRef.current.setRadius(target.radiusMeters);
      circleRef.current.setStyle({ color: strokeColor, fillColor });
    }

    // Trainee GPS Marker
    const userIcon = createPinIcon(
      insideGeofence ? '#059669' : '#DC2626',
      insideGeofence ? '#065F46' : '#991B1B',
      'You'
    );
    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker(userLatLng, { icon: userIcon }).addTo(map);
    } else {
      userMarkerRef.current.setLatLng(userLatLng);
      userMarkerRef.current.setIcon(userIcon);
    }
    userMarkerRef.current.bindPopup(
      `<div style="font-size:12px;line-height:1.4;">
        <strong>${traineeLabel || 'Trainee GPS Pin'}</strong><br/>
        <span style="font-family:monospace;">${traineeCoords.lat.toFixed(5)}, ${traineeCoords.lng.toFixed(5)}</span><br/>
        Distance: <strong>${distanceMeters}m</strong> (${insideGeofence ? 'Inside Boundary' : 'Outside Boundary'})
      </div>`
    );
  }, [
    target.id,
    target.name,
    target.code,
    target.lat,
    target.lng,
    target.radiusMeters,
    traineeCoords.lat,
    traineeCoords.lng,
    distanceMeters,
    insideGeofence,
    traineeLabel,
  ]);

  return (
    <div className="w-full h-[360px] md:h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative z-0">
      <div ref={containerRef} className="w-full h-full z-0" />

      <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 shadow-sm pointer-events-none flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#1B365D]">
          <MapPin className="w-3.5 h-3.5" />
          Target ({target.radiusMeters}m)
        </span>
        <span aria-hidden="true" className="text-slate-300">|</span>
        <span
          className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
            insideGeofence ? 'text-emerald-700' : 'text-red-700'
          }`}
        >
          <Navigation className="w-3.5 h-3.5" />
          You: {distanceMeters}m away
        </span>
        <span aria-hidden="true" className="text-slate-300">|</span>
        <span className="text-[11px] font-medium text-emerald-700">
          OpenStreetMap · Free & Unlimited
        </span>
      </div>
    </div>
  );
};
