import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { Icon } from '../../components/Icons';
import type { MemberLocationInfo, MemberPlaceInfo } from './familyTreeApi';
import { avatarDataUri, isDeceased } from './treeEngine';
import type { FamilyMember } from './types';

export type FamilyMapPin = {
  uid: string;
  member: FamilyMember;
  placeLabel: string;
  latitude: number;
  longitude: number;
  notes: string;
  deceased: boolean;
};

type FamilyMapModalProps = {
  open: boolean;
  members: readonly FamilyMember[];
  placesByMemberId: Record<string, MemberPlaceInfo[]>;
  locationsByMemberId: Record<string, MemberLocationInfo>;
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
};

const TILE_SIZE = 256;
const MIN_ZOOM = 2;
const MAX_ZOOM = 17;

function clampLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

function normalizeLng(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

function latLngToPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const sinLat = Math.sin((clampLat(lat) * Math.PI) / 180);
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function pixelToLatLng(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat: clampLat(lat), lng: normalizeLng(lng) };
}

function buildPins(
  members: readonly FamilyMember[],
  placesByMemberId: Record<string, MemberPlaceInfo[]>,
  locationsByMemberId: Record<string, MemberLocationInfo>,
): FamilyMapPin[] {
  const pins: FamilyMapPin[] = [];
  for (const member of members) {
    const deceased = isDeceased(member);
    const savedPlaces = placesByMemberId[member.id];
    if (savedPlaces && savedPlaces.length > 0) {
      savedPlaces.forEach((p, idx) => {
        if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) return;
        pins.push({
          uid: `${member.id}-p-${p.placeId ?? idx}`,
          member,
          placeLabel: p.placeLabel || 'Saved Place',
          latitude: Number(p.latitude),
          longitude: Number(p.longitude),
          notes: p.notes ?? '',
          deceased,
        });
      });
      continue;
    }

    const loc = locationsByMemberId[member.id];
    if (!loc) continue;
    if (loc.currentLat !== null && loc.currentLng !== null) {
      pins.push({
        uid: `${member.id}-cur`,
        member,
        placeLabel: 'Current Home',
        latitude: Number(loc.currentLat),
        longitude: Number(loc.currentLng),
        notes: loc.currentLabel ?? '',
        deceased,
      });
    }
    if (loc.residenceLat !== null && loc.residenceLng !== null) {
      pins.push({
        uid: `${member.id}-res`,
        member,
        placeLabel: 'Home Town',
        latitude: Number(loc.residenceLat),
        longitude: Number(loc.residenceLng),
        notes: loc.residenceLabel ?? '',
        deceased,
      });
    }
  }
  return pins;
}

function computeInitialViewport(pins: readonly FamilyMapPin[], width: number, height: number) {
  if (pins.length === 0) {
    return { lat: 21.15, lng: 79.08, zoom: 4 };
  }
  if (pins.length === 1) {
    return { lat: pins[0].latitude, lng: pins[0].longitude, zoom: 11 };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of pins) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }
  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  for (let z = 13; z >= MIN_ZOOM; z -= 1) {
    const tl = latLngToPixel(maxLat, minLng, z);
    const br = latLngToPixel(minLat, maxLng, z);
    const spanX = Math.abs(br.x - tl.x);
    const spanY = Math.abs(br.y - tl.y);
    if (spanX <= Math.max(120, width - 90) && spanY <= Math.max(120, height - 90)) {
      return { lat: centerLat, lng: centerLng, zoom: z };
    }
  }
  return { lat: centerLat, lng: centerLng, zoom: 2 };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function FamilyMapModal({
  open,
  members,
  placesByMemberId,
  locationsByMemberId,
  onClose,
  onSelectMember,
}: FamilyMapModalProps) {
  const allPins = useMemo(
    () => buildPins(members, placesByMemberId, locationsByMemberId),
    [members, placesByMemberId, locationsByMemberId],
  );

  const [query, setQuery] = useState('');
  const [labelFilter, setLabelFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Living' | 'Deceased'>('All');
  const [selectedPinUid, setSelectedPinUid] = useState<string | null>(null);
  const [failedTiles, setFailedTiles] = useState<Record<string, true>>({});
  const [mapSize, setMapSize] = useState<{ width: number; height: number }>({ width: 620, height: 420 });
  const [viewport, setViewport] = useState<{ lat: number; lng: number; zoom: number }>({
    lat: 21.15,
    lng: 79.08,
    zoom: 4,
  });

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; startWorldX: number; startWorldY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    startWorldX: 0,
    startWorldY: 0,
    moved: false,
  });

  const placeLabels = useMemo(() => {
    const set = new Set<string>();
    for (const p of allPins) set.add(p.placeLabel);
    return ['All', ...Array.from(set).sort()];
  }, [allPins]);

  const filteredPins = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPins.filter((pin) => {
      if (labelFilter !== 'All' && pin.placeLabel !== labelFilter) return false;
      if (statusFilter === 'Living' && pin.deceased) return false;
      if (statusFilter === 'Deceased' && !pin.deceased) return false;
      if (!q) return true;
      return (
        pin.member.name.toLowerCase().includes(q) ||
        pin.placeLabel.toLowerCase().includes(q) ||
        pin.notes.toLowerCase().includes(q) ||
        pin.member.city.toLowerCase().includes(q)
      );
    });
  }, [allPins, labelFilter, statusFilter, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setLabelFilter('All');
    setStatusFilter('All');
    setSelectedPinUid(allPins[0]?.uid ?? null);
    setFailedTiles({});
    const w = canvasRef.current?.clientWidth || 620;
    const h = canvasRef.current?.clientHeight || 420;
    setMapSize({ width: w, height: h });
    setViewport(computeInitialViewport(allPins, w, h));
  }, [open, allPins]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const el = canvasRef.current;
    const sync = () => {
      setMapSize({ width: el.clientWidth || 620, height: el.clientHeight || 420 });
    };
    sync();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(sync);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [open]);

  if (!open) return null;

  const selectedPin = filteredPins.find((p) => p.uid === selectedPinUid) ?? filteredPins[0] ?? null;
  const centerPixel = latLngToPixel(viewport.lat, viewport.lng, viewport.zoom);
  const topLeftX = centerPixel.x - mapSize.width / 2;
  const topLeftY = centerPixel.y - mapSize.height / 2;

  const tileCount = 2 ** viewport.zoom;
  const startTileX = Math.floor(topLeftX / TILE_SIZE);
  const endTileX = Math.floor((topLeftX + mapSize.width) / TILE_SIZE);
  const startTileY = Math.max(0, Math.floor(topLeftY / TILE_SIZE));
  const endTileY = Math.min(tileCount - 1, Math.floor((topLeftY + mapSize.height) / TILE_SIZE));

  const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
  for (let ty = startTileY; ty <= endTileY; ty += 1) {
    for (let tx = startTileX; tx <= endTileX; tx += 1) {
      const wrappedX = ((tx % tileCount) + tileCount) % tileCount;
      const key = `${viewport.zoom}/${wrappedX}/${ty}/${tx}`;
      tiles.push({
        key,
        url: `https://tile.openstreetmap.org/${viewport.zoom}/${wrappedX}/${ty}.png`,
        left: tx * TILE_SIZE - topLeftX,
        top: ty * TILE_SIZE - topLeftY,
      });
    }
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const cp = latLngToPixel(viewport.lat, viewport.lng, viewport.zoom);
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      startWorldX: cp.x,
      startWorldY: cp.y,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
    const next = pixelToLatLng(dragRef.current.startWorldX - dx, dragRef.current.startWorldY - dy, viewport.zoom);
    setViewport((prev) => ({ ...prev, lat: next.lat, lng: next.lng }));
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    dragRef.current.active = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const delta = event.deltaY < 0 ? 1 : -1;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, viewport.zoom + delta));
    if (nextZoom !== viewport.zoom) {
      setViewport((prev) => ({ ...prev, zoom: nextZoom }));
    }
  }

  function focusPin(pin: FamilyMapPin) {
    setSelectedPinUid(pin.uid);
    setViewport((prev) => ({
      lat: pin.latitude,
      lng: pin.longitude,
      zoom: Math.max(prev.zoom, 11),
    }));
  }

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-map-modal-title">
      <div className="ft-modal ft-modal--wide ft-map-modal">
        <div className="ft-modal-header">
          <span id="ft-map-modal-title" className="ft-heading-icon">
            <Icon name="map" size={18} /> Family Map · {filteredPins.length} saved {filteredPins.length === 1 ? 'location' : 'locations'}
          </span>
          <button className="ft-btn" type="button" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ft-modal-body">
          <div className="ft-map-filters">
            <input
              type="search"
              placeholder="Search member, place, city…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select aria-label="Filter by place type" value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)}>
              {placeLabels.map((lbl) => (
                <option key={lbl} value={lbl}>
                  {lbl === 'All' ? 'All Place Labels' : lbl}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Living' | 'Deceased')}
            >
              <option value="All">Living &amp; Memorials</option>
              <option value="Living">Living Only</option>
              <option value="Deceased">Memorials Only</option>
            </select>
          </div>

          {allPins.length === 0 ? (
            <div className="ft-map-empty">
              <h3>No member locations saved yet</h3>
              <p>
                Open any member&apos;s Edit form and save a <strong>Current Home</strong>, <strong>Home Town</strong>,
                or <strong>Ancestral Home</strong> coordinate (or click <strong>Live GPS</strong>) to plot your family
                across the map.
              </p>
            </div>
          ) : (
            <div className="ft-map-layout">
              <div className="ft-map-stage-wrap">
                <div
                  ref={canvasRef}
                  className="ft-map-canvas"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onWheel={handleWheel}
                >
                  <div className="ft-map-tiles">
                    {tiles.map((tile) =>
                      failedTiles[tile.key] ? null : (
                        <img
                          key={tile.key}
                          src={tile.url}
                          alt=""
                          width={TILE_SIZE}
                          height={TILE_SIZE}
                          draggable={false}
                          style={{ left: tile.left, top: tile.top }}
                          onError={() => setFailedTiles((prev) => ({ ...prev, [tile.key]: true }))}
                        />
                      ),
                    )}
                  </div>

                  {filteredPins.map((pin) => {
                    const pt = latLngToPixel(pin.latitude, pin.longitude, viewport.zoom);
                    const px = pt.x - topLeftX;
                    const py = pt.y - topLeftY;
                    const isSelected = selectedPin?.uid === pin.uid;
                    const tone = pin.deceased
                      ? 'deceased'
                      : pin.member.gender === 'female'
                        ? 'female'
                        : pin.member.gender === 'other'
                          ? 'other'
                          : 'male';
                    return (
                      <button
                        key={pin.uid}
                        type="button"
                        className={`ft-map-pin is-${tone}${isSelected ? ' is-selected' : ''}`}
                        style={{ left: px, top: py }}
                        title={`${pin.member.name} — ${pin.placeLabel}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (dragRef.current.moved) return;
                          focusPin(pin);
                        }}
                      >
                        <span>{getInitials(pin.member.name)}</span>
                      </button>
                    );
                  })}

                  <div className="ft-map-controls" onPointerDown={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="ft-btn"
                      onClick={() => setViewport((prev) => ({ ...prev, zoom: Math.min(MAX_ZOOM, prev.zoom + 1) }))}
                      title="Zoom in"
                      aria-label="Zoom in"
                    >
                      <Icon name="plus" size={16} />
                    </button>
                    <button
                      type="button"
                      className="ft-btn"
                      onClick={() => setViewport((prev) => ({ ...prev, zoom: Math.max(MIN_ZOOM, prev.zoom - 1) }))}
                      title="Zoom out"
                      aria-label="Zoom out"
                    >
                      <Icon name="minus" size={16} />
                    </button>
                    <button
                      type="button"
                      className="ft-btn"
                      onClick={() => setViewport(computeInitialViewport(filteredPins, mapSize.width, mapSize.height))}
                    >
                      <Icon name="fit" size={14} /> Fit All
                    </button>
                  </div>

                  <div className="ft-map-attribution">© OpenStreetMap contributors</div>
                </div>

                {selectedPin && (
                  <div className="ft-map-selected-card">
                    <div className="ft-map-selected-left">
                      <img
                        src={selectedPin.member.img || avatarDataUri(selectedPin.member.gender, selectedPin.deceased)}
                        alt=""
                        width={42}
                        height={42}
                      />
                      <div>
                        <strong>
                          {selectedPin.deceased && <Icon name="sparkles" size={13} />}
                          {selectedPin.deceased ? `Late ${selectedPin.member.name}` : selectedPin.member.name}
                        </strong>
                        <div className="ft-map-selected-meta">
                          {selectedPin.placeLabel}
                          {selectedPin.notes ? ` · ${selectedPin.notes}` : ''} ·{' '}
                          {selectedPin.latitude.toFixed(4)}, {selectedPin.longitude.toFixed(4)}
                        </div>
                      </div>
                    </div>
                    <div className="ft-map-selected-actions">
                      <button
                        type="button"
                        className="ft-btn ft-btn-primary"
                        onClick={() => {
                          onClose();
                          onSelectMember(selectedPin.member.id);
                        }}
                      >
                        <Icon name="sprout" size={16} /> View in Tree
                      </button>
                      <a
                        className="ft-btn"
                        href={`https://www.google.com/maps?q=${selectedPin.latitude},${selectedPin.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Google Maps <Icon name="arrowUpRight" size={14} />
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <div className="ft-map-directory">
                {filteredPins.length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: 13, margin: 12 }}>No saved locations match this filter.</p>
                ) : (
                  filteredPins.map((pin) => (
                    <button
                      key={`dir-${pin.uid}`}
                      type="button"
                      className={`ft-map-dir-row${selectedPin?.uid === pin.uid ? ' is-active' : ''}`}
                      onClick={() => focusPin(pin)}
                    >
                      <div className="ft-map-dir-title">
                        {pin.deceased && <Icon name="sparkles" size={13} />}
                        {pin.deceased ? `Late ${pin.member.name}` : pin.member.name}
                      </div>
                      <div className="ft-map-dir-sub">
                        <span className="ft-map-dir-badge">{pin.placeLabel}</span>
                        {pin.notes || pin.member.city || `${pin.latitude.toFixed(3)}, ${pin.longitude.toFixed(3)}`}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
        <div className="ft-modal-footer">
          <button className="ft-btn" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
