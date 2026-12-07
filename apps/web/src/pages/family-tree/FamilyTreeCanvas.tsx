import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  TouchEvent as ReactTouchEvent,
  WheelEvent as ReactWheelEvent,
} from 'react';
import {
  avatarDataUri,
  formatLifespanCompact,
  getRelationship,
  getTileTheme,
  hasHiddenParents,
  isDeceased,
  wrapMemberName,
} from './treeEngine';
import { CARD_H, CARD_W } from './types';
import type { FamilyMember, NodePosition, TreeLink } from './types';

export type ViewportTransform = {
  x: number;
  y: number;
  scale: number;
};

type FamilyTreeCanvasProps = {
  viewportRef: RefObject<HTMLElement | null>;
  members: readonly FamilyMember[];
  positions: Record<string, NodePosition>;
  links: readonly TreeLink[];
  focalId: string;
  selectedId: string | null;
  transform: ViewportTransform;
  onTransformChange: (next: ViewportTransform) => void;
  onSelectMember: (id: string) => void;
  onSwitchTree: (personId: string) => void;
};

export function FamilyTreeCanvas({
  viewportRef,
  members,
  positions,
  links,
  focalId,
  selectedId,
  transform,
  onTransformChange,
  onSelectMember,
  onSwitchTree,
}: FamilyTreeCanvasProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({ width: 1200, height: 720 });
  const minimapSvgRef = useRef<SVGSVGElement | null>(null);
  const minimapDragging = useRef(false);
  const panState = useRef<{ active: boolean; startX: number; startY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    moved: false,
  });
  const touchState = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    startDist: number;
    startScale: number;
    midX: number;
    midY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    startDist: 0,
    startScale: 1,
    midX: 0,
    midY: 0,
    moved: false,
  });

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const syncSize = () => {
      setViewportSize({ width: vp.clientWidth || 1200, height: vp.clientHeight || 720 });
    };
    syncSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(syncSize);
      observer.observe(vp);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, [viewportRef]);

  function handleMouseDown(event: ReactMouseEvent<HTMLElement>) {
    if (event.button !== 0) return;
    panState.current = {
      active: true,
      startX: event.clientX - transform.x,
      startY: event.clientY - transform.y,
      moved: false,
    };
  }

  function handleMouseMove(event: ReactMouseEvent<HTMLElement>) {
    if (!panState.current.active) return;
    const nextX = event.clientX - panState.current.startX;
    const nextY = event.clientY - panState.current.startY;
    if (Math.abs(nextX - transform.x) > 3 || Math.abs(nextY - transform.y) > 3) {
      panState.current.moved = true;
    }
    onTransformChange({
      ...transform,
      x: nextX,
      y: nextY,
    });
  }

  function stopPanning() {
    panState.current.active = false;
  }

  function handleTouchStart(event: ReactTouchEvent<HTMLElement>) {
    if (event.touches.length === 1) {
      const t = event.touches[0];
      touchState.current = {
        ...touchState.current,
        mode: 'pan',
        startX: t.clientX,
        startY: t.clientY,
        originX: transform.x,
        originY: transform.y,
        moved: false,
      };
    } else if (event.touches.length === 2) {
      const vp = viewportRef.current;
      const rect = vp?.getBoundingClientRect();
      const t1 = event.touches[0];
      const t2 = event.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
      const midX = (t1.clientX + t2.clientX) / 2 - (rect?.left ?? 0);
      const midY = (t1.clientY + t2.clientY) / 2 - (rect?.top ?? 0);
      touchState.current = {
        mode: 'pinch',
        startX: midX,
        startY: midY,
        originX: transform.x,
        originY: transform.y,
        startDist: dist,
        startScale: transform.scale,
        midX,
        midY,
        moved: true,
      };
    }
  }

  function handleTouchMove(event: ReactTouchEvent<HTMLElement>) {
    if (event.touches.length === 1 && touchState.current.mode === 'pan') {
      const t = event.touches[0];
      const dx = t.clientX - touchState.current.startX;
      const dy = t.clientY - touchState.current.startY;
      if (Math.hypot(dx, dy) > 4) {
        touchState.current.moved = true;
      }
      onTransformChange({
        ...transform,
        x: touchState.current.originX + dx,
        y: touchState.current.originY + dy,
      });
    } else if (event.touches.length === 2 && touchState.current.mode === 'pinch') {
      const vp = viewportRef.current;
      const rect = vp?.getBoundingClientRect();
      const t1 = event.touches[0];
      const t2 = event.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
      const midX = (t1.clientX + t2.clientX) / 2 - (rect?.left ?? 0);
      const midY = (t1.clientY + t2.clientY) / 2 - (rect?.top ?? 0);
      const newScale = Math.min(2.4, Math.max(0.25, touchState.current.startScale * (dist / touchState.current.startDist)));
      const worldX = (touchState.current.midX - touchState.current.originX) / touchState.current.startScale;
      const worldY = (touchState.current.midY - touchState.current.originY) / touchState.current.startScale;
      onTransformChange({
        scale: newScale,
        x: midX - worldX * newScale,
        y: midY - worldY * newScale,
      });
    }
  }

  function handleTouchEnd(event: ReactTouchEvent<HTMLElement>) {
    if (event.touches.length === 0) {
      touchState.current.mode = 'none';
    } else if (event.touches.length === 1) {
      const t = event.touches[0];
      touchState.current = {
        ...touchState.current,
        mode: 'pan',
        startX: t.clientX,
        startY: t.clientY,
        originX: transform.x,
        originY: transform.y,
        moved: true,
      };
    }
  }

  function handleWheel(event: ReactWheelEvent<HTMLElement>) {
    const vp = viewportRef.current;
    if (!vp) return;
    const factor = event.deltaY < 0 ? 1.1 : 0.9;
    const newScale = Math.min(2.4, Math.max(0.25, transform.scale * factor));
    const rect = vp.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    onTransformChange({
      scale: newScale,
      x: mx - ((mx - transform.x) / transform.scale) * newScale,
      y: my - ((my - transform.y) / transform.scale) * newScale,
    });
  }

  const worldBounds = useMemo(() => {
    const coords = Object.values(positions);
    if (coords.length === 0) return { minX: 0, minY: 0, width: 600, height: 400 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of coords) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + CARD_W > maxX) maxX = p.x + CARD_W;
      if (p.y + CARD_H > maxY) maxY = p.y + CARD_H;
    }
    const pad = 60;
    return {
      minX: minX - pad,
      minY: minY - pad,
      width: Math.max(300, maxX - minX + pad * 2),
      height: Math.max(200, maxY - minY + pad * 2),
    };
  }, [positions]);

  function panFromMinimap(clientX: number, clientY: number) {
    const svg = minimapSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top) / rect.height;
    const worldX = worldBounds.minX + rx * worldBounds.width;
    const worldY = worldBounds.minY + ry * worldBounds.height;
    onTransformChange({
      ...transform,
      x: viewportSize.width / 2 - worldX * transform.scale,
      y: viewportSize.height / 2 - worldY * transform.scale,
    });
  }

  function handleMinimapPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    event.stopPropagation();
    minimapDragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    panFromMinimap(event.clientX, event.clientY);
  }

  function handleMinimapPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!minimapDragging.current) return;
    event.stopPropagation();
    panFromMinimap(event.clientX, event.clientY);
  }

  function handleMinimapPointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (minimapDragging.current) {
      minimapDragging.current = false;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  }

  const viewBoxRect = {
    x: -transform.x / transform.scale,
    y: -transform.y / transform.scale,
    width: viewportSize.width / transform.scale,
    height: viewportSize.height / transform.scale,
  };

  return (
    <>
      <main
        id="viewport"
        ref={viewportRef}
        className="ft-viewport"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopPanning}
        onMouseLeave={stopPanning}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onWheel={handleWheel}
      >
        <svg id="treeSvg" className="ft-svg">
          <defs>
            <linearGradient id="maleHeaderGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#075985" />
              <stop offset="30%" stopColor="#0284c7" />
              <stop offset="55%" stopColor="#38bdf8" />
              <stop offset="80%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#075985" />
            </linearGradient>
            <linearGradient id="maleCardBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#f0f9ff" />
              <stop offset="100%" stopColor="#dbeafe" />
            </linearGradient>
            <linearGradient id="maleBorderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="50%" stopColor="#0369a1" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>

            <linearGradient id="femaleHeaderGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#831843" />
              <stop offset="30%" stopColor="#db2777" />
              <stop offset="55%" stopColor="#f472b6" />
              <stop offset="80%" stopColor="#db2777" />
              <stop offset="100%" stopColor="#831843" />
            </linearGradient>
            <linearGradient id="femaleCardBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#fdf2f8" />
              <stop offset="100%" stopColor="#fce7f3" />
            </linearGradient>
            <linearGradient id="femaleBorderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f9a8d4" />
              <stop offset="50%" stopColor="#be185d" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>

            <linearGradient id="otherHeaderGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#4c1d95" />
              <stop offset="30%" stopColor="#7c3aed" />
              <stop offset="55%" stopColor="#a78bfa" />
              <stop offset="80%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#4c1d95" />
            </linearGradient>
            <linearGradient id="otherCardBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#f5f3ff" />
              <stop offset="100%" stopColor="#ede9fe" />
            </linearGradient>
            <linearGradient id="otherBorderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#c4b5fd" />
              <stop offset="50%" stopColor="#6d28d9" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>

            <linearGradient id="goldHeaderGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#92400e" />
              <stop offset="30%" stopColor="#d97706" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="80%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#92400e" />
            </linearGradient>
            <linearGradient id="goldCardBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fffef9" />
              <stop offset="55%" stopColor="#fffbeb" />
              <stop offset="100%" stopColor="#fef3c7" />
            </linearGradient>
            <linearGradient id="goldBorderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="50%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>

          <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}>
            <g>
              {links.map((link) => {
                const isHighlighted = hoveredId !== null && link.ids.includes(hoveredId);
                if (link.kind === 'spouse') {
                  const relType = link.relationshipType ?? 'Married';
                  const isDivorced = relType === 'Divorced';
                  const isWidowed = relType === 'Widowed';
                  const badgeSymbol = isDivorced ? '✕' : isWidowed ? '✦' : relType === 'Partner' ? '∞' : '♥';
                  const badgeStroke = isDivorced ? '#64748b' : link.gold ? '#d97706' : '#e11d48';
                  const badgeFill = isDivorced ? '#f8fafc' : link.gold ? '#fffbeb' : '#ffffff';
                  const titleText = [
                    relType,
                    link.startDate ? `since ${link.startDate}` : '',
                    link.endDate ? `to ${link.endDate}` : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <g key={link.id}>
                      <title>{titleText}</title>
                      <line
                        className={`ft-spouse-line${link.gold ? ' gold-spouse' : ''}${isDivorced ? ' divorced-spouse' : ''}${isHighlighted ? ' highlight' : ''}`}
                        x1={link.x1}
                        y1={link.y1}
                        x2={link.x2}
                        y2={link.y2}
                        strokeDasharray={isDivorced ? '5 4' : undefined}
                      />
                      <circle
                        cx={link.mx}
                        cy={link.my}
                        r={10.5}
                        fill={badgeFill}
                        stroke={badgeStroke}
                        strokeWidth={1.6}
                      />
                      <text
                        x={link.mx}
                        y={(link.my ?? 0) + 4}
                        textAnchor="middle"
                        fontSize={11}
                        fill={badgeStroke}
                      >
                        {badgeSymbol}
                      </text>
                    </g>
                  );
                }

                return (
                  <g key={link.id}>
                    <path
                      className={`ft-link-path${link.gold ? ' gold-lineage' : ''}${isHighlighted ? ' highlight' : ''}`}
                      d={link.d}
                    />
                    <circle
                      cx={link.endX}
                      cy={(link.endY ?? 0) - 1}
                      r={3.5}
                      fill={link.gold ? '#d97706' : '#94a3b8'}
                    />
                  </g>
                );
              })}
            </g>

            <g>
              {Object.keys(positions).map((id) => {
                const m = members.find((item) => item.id === id);
                const pos = positions[id];
                if (!m || !pos) return null;

                const deceased = isDeceased(m);
                const theme = getTileTheme(m.gender, deceased);
                const rel = getRelationship(members, focalId, m.id).label;
                const hiddenParents = hasHiddenParents(members, positions, m);
                const { line1, line2 } = wrapMemberName(m.name, deceased);
                const clipId = `ft_clip_${m.id}`;

                return (
                  <g
                    key={m.id}
                    className={`ft-node-card ${theme.cls}${m.id === selectedId ? ' selected' : ''}`}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onMouseEnter={() => setHoveredId(m.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === m.id ? null : prev))}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (panState.current.moved || touchState.current.moved) return;
                      onSelectMember(m.id);
                    }}
                  >
                    <rect
                      className="ft-select-ring"
                      x={-4}
                      y={-4}
                      width={CARD_W + 8}
                      height={CARD_H + 8}
                      rx={13}
                      ry={13}
                      fill="none"
                      stroke={theme.ringColor}
                      strokeWidth={2.4}
                    />

                    <rect
                      className="ft-card-bg"
                      width={CARD_W}
                      height={CARD_H}
                      rx={10}
                      ry={10}
                      fill={theme.cardBg}
                      stroke={theme.borderGrad}
                      strokeWidth={2.2}
                    />

                    <rect
                      x={3.5}
                      y={3.5}
                      width={CARD_W - 7}
                      height={CARD_H - 7}
                      rx={7}
                      ry={7}
                      fill="none"
                      stroke={theme.innerStroke}
                      strokeWidth={deceased ? 0.95 : 0.85}
                      strokeDasharray={deceased ? '4 2' : undefined}
                      opacity={deceased ? 1 : 0.75}
                    />

                    <path
                      d={`M 0 10 Q 0 0 10 0 L ${CARD_W - 10} 0 Q ${CARD_W} 0 ${CARD_W} 10 L ${CARD_W} 26 L 0 26 Z`}
                      fill={theme.headerBg}
                    />

                    <text
                      x={hiddenParents ? (CARD_W - 22) / 2 : CARD_W / 2}
                      y={17}
                      textAnchor="middle"
                      fill={theme.headerText}
                      fontSize={10.5}
                      fontWeight={700}
                      letterSpacing="0.3px"
                    >
                      {(deceased ? '✦ ' : '') + rel.toUpperCase()}
                    </text>

                    <clipPath id={clipId}>
                      <circle cx={38} cy={62} r={24} />
                    </clipPath>

                    <circle
                      cx={38}
                      cy={62}
                      r={27.5}
                      fill="none"
                      stroke={theme.haloStroke}
                      strokeWidth={1.6}
                      opacity={0.9}
                    />
                    <circle
                      cx={38}
                      cy={62}
                      r={25}
                      fill="#ffffff"
                      stroke={theme.avatarStroke}
                      strokeWidth={2.3}
                    />
                    <image
                      x={14}
                      y={38}
                      width={48}
                      height={48}
                      clipPath={`url(#${clipId})`}
                      preserveAspectRatio="xMidYMid slice"
                      href={m.img || avatarDataUri(m.gender, deceased)}
                    />

                    {deceased && (
                      <g transform="translate(55, 42)" className="ft-gold-sparkle">
                        <circle cx={0} cy={0} r={8.5} fill="#d97706" stroke="#fffbeb" strokeWidth={1.5} />
                        <text x={0} y={3.5} textAnchor="middle" fill="#fffbeb" fontSize={10} fontWeight={700}>
                          ✦
                        </text>
                      </g>
                    )}

                    <text x={74} y={line2 ? 50 : 58} fill={theme.nameColor} fontSize={12.8} fontWeight={700}>
                      {line1}
                    </text>
                    {line2 && (
                      <text x={74} y={65} fill={theme.nameColor} fontSize={12.8} fontWeight={700}>
                        {line2}
                      </text>
                    )}

                    <text
                      x={74}
                      y={83}
                      fill={theme.subColor}
                      fontSize={11}
                      fontWeight={deceased ? 700 : 600}
                    >
                      {formatLifespanCompact(m)}
                    </text>

                    {deceased && (
                      <>
                        <rect
                          x={74}
                          y={90}
                          width={112}
                          height={15}
                          rx={7.5}
                          fill="#fde68a"
                          stroke="#f59e0b"
                          strokeWidth={0.9}
                        />
                        <text
                          x={130}
                          y={100.5}
                          textAnchor="middle"
                          fill="#92400e"
                          fontSize={8.8}
                          fontWeight={800}
                          letterSpacing="0.3px"
                        >
                          IN LOVING MEMORY
                        </text>
                      </>
                    )}

                    <text x={38} y={102} textAnchor="middle" fill={theme.subColor} fontSize={10} fontWeight={600}>
                      {m.id}
                    </text>

                    {hiddenParents && (
                      <g
                        className="ft-tree-switch-btn"
                        transform={`translate(${CARD_W - 22}, 22)`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onSwitchTree(m.id);
                        }}
                      >
                        <title>{`Switch to ${m.name}'s parental family tree`}</title>
                        <circle
                          className="ft-btn-ring"
                          cx={0}
                          cy={0}
                          r={14}
                          fill="#ffffff"
                          stroke={theme.switchColor}
                          strokeWidth={1.6}
                        />
                        <circle className="ft-btn-icon" cx={0} cy={-5.5} r={3.6} fill={theme.switchColor} />
                        <circle className="ft-btn-icon" cx={-4.8} cy={1.5} r={3.6} fill={theme.switchColor} />
                        <circle className="ft-btn-icon" cx={4.8} cy={1.5} r={3.6} fill={theme.switchColor} />
                        <path
                          d="M 0 -2 V 8.5 M -4.2 3.5 L 0 6.5 L 4.2 3.5 M -3.5 8.5 H 3.5"
                          stroke={theme.switchColor}
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          fill="none"
                        />
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </g>
        </svg>
      </main>

      {Object.keys(positions).length > 0 && (
        <aside className={`ft-minimap${minimapOpen ? '' : ' is-collapsed'}`} aria-label="Tree minimap">
          <div className="ft-minimap-header">
            <span>Minimap ({Object.keys(positions).length})</span>
            <button
              type="button"
              className="ft-minimap-toggle"
              onClick={() => setMinimapOpen((prev) => !prev)}
              aria-expanded={minimapOpen}
            >
              {minimapOpen ? 'Hide' : 'Show'}
            </button>
          </div>
          {minimapOpen && (
            <svg
              ref={minimapSvgRef}
              className="ft-minimap-svg"
              viewBox={`${worldBounds.minX} ${worldBounds.minY} ${worldBounds.width} ${worldBounds.height}`}
              preserveAspectRatio="xMidYMid meet"
              onPointerDown={handleMinimapPointerDown}
              onPointerMove={handleMinimapPointerMove}
              onPointerUp={handleMinimapPointerUp}
              onPointerCancel={handleMinimapPointerUp}
            >
              {links.map((link) =>
                link.kind === 'spouse' ? (
                  <line
                    key={`mm-${link.id}`}
                    x1={link.x1}
                    y1={link.y1}
                    x2={link.x2}
                    y2={link.y2}
                    stroke={link.gold ? '#d97706' : '#f43f5e'}
                    strokeWidth={8}
                    opacity={0.55}
                  />
                ) : (
                  <path
                    key={`mm-${link.id}`}
                    d={link.d}
                    fill="none"
                    stroke={link.gold ? '#d97706' : '#94a3b8'}
                    strokeWidth={8}
                    opacity={0.55}
                  />
                ),
              )}
              {Object.keys(positions).map((id) => {
                const m = members.find((item) => item.id === id);
                const pos = positions[id];
                if (!m || !pos) return null;
                const deceased = isDeceased(m);
                const fill = deceased
                  ? '#f59e0b'
                  : m.gender === 'female'
                    ? '#ec4899'
                    : m.gender === 'other'
                      ? '#8b5cf6'
                      : '#0284c7';
                return (
                  <rect
                    key={`mm-n-${id}`}
                    x={pos.x}
                    y={pos.y}
                    width={CARD_W}
                    height={CARD_H}
                    rx={14}
                    fill={fill}
                    stroke={id === selectedId ? '#0f172a' : 'none'}
                    strokeWidth={id === selectedId ? 16 : 0}
                  />
                );
              })}
              <rect
                x={viewBoxRect.x}
                y={viewBoxRect.y}
                width={viewBoxRect.width}
                height={viewBoxRect.height}
                fill="rgba(2, 132, 199, 0.12)"
                stroke="#0369a1"
                strokeWidth={Math.max(12, worldBounds.width * 0.008)}
                rx={10}
              />
            </svg>
          )}
        </aside>
      )}

      <div className="ft-legend">
        <div className="ft-legend-item">
          <span className="ft-dot-male" />
          <strong style={{ color: '#0369a1' }}>Male</strong>
        </div>
        <div className="ft-legend-item">
          <span className="ft-dot-female" />
          <strong style={{ color: '#be185d' }}>Female</strong>
        </div>
        <div className="ft-legend-item">
          <span className="ft-dot-gold" />
          <strong style={{ color: '#92400e' }}>✦ Deceased (In Loving Memory)</strong>
        </div>
        <div className="ft-legend-item">
          <span style={{ color: '#e11d48', fontWeight: 700 }}>♥</span> Married
        </div>
        <div className="ft-legend-item">
          <svg width="20" height="20" viewBox="0 0 30 30" aria-hidden="true">
            <circle cx="15" cy="15" r="13.5" fill="#fff" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="15" cy="9.5" r="3.4" fill="#94a3b8" />
            <circle cx="10.2" cy="16.5" r="3.4" fill="#94a3b8" />
            <circle cx="19.8" cy="16.5" r="3.4" fill="#94a3b8" />
            <path
              d="M15 12.5 V23 M10.5 18.5 L15 21.5 L19.5 18.5 M11.5 23 H18.5"
              stroke="#94a3b8"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <span>Switch Parental Tree</span>
        </div>
      </div>
    </>
  );
}
