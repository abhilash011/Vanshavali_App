import { AppIcon, IconLabel } from './AppIcon';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import {
  assignCoordinates,
  buildVisualTree,
  CARD_H,
  CARD_W,
  collectLinks,
  formatLifespanCompact,
  getInitials,
  getRelationship,
  hasHiddenParents,
  isDeceased,
} from '../engine/treeEngine';
import { useLanguage } from '../i18n/translations';
import { getAuthHeaders } from '../services/apiClient';
import { COLORS } from '../theme/tokens';
import type { FamilyMember } from '../types/models';

type TreeCanvasProps = {
  members: readonly FamilyMember[];
  rootId: string;
  focalId: string;
  selectedId: string | null;
  focusMemberId?: string | null;
  focusSeq?: number;
  toolsOpen: boolean;
  onToggleTools: () => void;
  onSelectMember: (id: string) => void;
  onSwitchTree: (personId: string) => void;
  onOpenAddMember?: () => void;
  canContribute?: boolean;
};

type CardTheme = {
  border: string;
  innerBorder: string;
  bg: string;
  headerBg: string;
  headerText: string;
  halo: string;
  avatarStroke: string;
  nameColor: string;
  subColor: string;
  switchColor: string;
};

function getCardTheme(gender: FamilyMember['gender'], deceased: boolean): CardTheme {
  if (deceased) {
    return {
      border: '#D97706',
      innerBorder: '#FCD34D',
      bg: '#FFFBEB',
      headerBg: '#D97706',
      headerText: '#FFFBEB',
      halo: '#FDE68A',
      avatarStroke: '#D97706',
      nameColor: '#78350F',
      subColor: '#B45309',
      switchColor: '#D97706',
    };
  }
  if (gender === 'female') {
    return {
      border: '#DB2777',
      innerBorder: '#FBCFE8',
      bg: '#FDF2F8',
      headerBg: '#DB2777',
      headerText: '#FFFFFF',
      halo: '#F9A8D4',
      avatarStroke: '#BE185D',
      nameColor: '#831843',
      subColor: '#BE185D',
      switchColor: '#BE185D',
    };
  }
  if (gender === 'other') {
    return {
      border: '#7C3AED',
      innerBorder: '#DDD6FE',
      bg: '#F5F3FF',
      headerBg: '#7C3AED',
      headerText: '#FFFFFF',
      halo: '#C4B5FD',
      avatarStroke: '#6D28D9',
      nameColor: '#4C1D95',
      subColor: '#6D28D9',
      switchColor: '#6D28D9',
    };
  }
  return {
    border: '#0284C7',
    innerBorder: '#BAE6FD',
    bg: '#F0F9FF',
    headerBg: '#0284C7',
    headerText: '#FFFFFF',
    halo: '#7DD3FC',
    avatarStroke: '#0369A1',
    nameColor: '#0C4A6E',
    subColor: '#0369A1',
    switchColor: '#0284C7',
  };
}

export function TreeCanvas({
  members,
  rootId,
  focalId,
  selectedId,
  focusMemberId,
  focusSeq = 0,
  toolsOpen,
  onToggleTools,
  onSelectMember,
  onSwitchTree,
  onOpenAddMember,
  canContribute = false,
}: TreeCanvasProps) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { t, tRelation } = useLanguage();
  const defaultScale = screenWidth < 430 ? 0.78 : screenWidth < 768 ? 0.9 : 1;
  const [uiTransform, setUiTransform] = useState({ x: 0, y: 0, scale: defaultScale });
  const [vpSize, setVpSize] = useState({
    width: screenWidth,
    height: Math.max(300, screenHeight - 170),
  });
  const [minimapOpen, setMinimapOpen] = useState(screenWidth >= 420);
  const [legendOpen, setLegendOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const viewportRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const vpOriginRef = useRef({ x: 0, y: 0 });
  const vpSizeRef = useRef(vpSize);
  vpSizeRef.current = vpSize;

  const transformRef = useRef({ x: 0, y: 0, scale: defaultScale });
  const animX = useRef(new Animated.Value(0)).current;
  const animY = useRef(new Animated.Value(0)).current;
  const animScale = useRef(new Animated.Value(defaultScale)).current;
  const lastUiSyncRef = useRef(0);

  const authHeaders = useMemo(() => getAuthHeaders(), []);

  const layout = useMemo(() => {
    const root = buildVisualTree(members, rootId);
    const positions = assignCoordinates(root);
    const links = collectLinks(root, positions);
    const coords = Object.values(positions);
    const minX = coords.length ? Math.min(...coords.map((c) => c.x)) : 0;
    const minY = coords.length ? Math.min(...coords.map((c) => c.y)) : 0;
    const maxX = coords.length ? Math.max(...coords.map((c) => c.x + CARD_W)) : 320;
    const maxY = coords.length ? Math.max(...coords.map((c) => c.y + CARD_H)) : 220;
    const padX = 56;
    const padTop = 96;
    const padBottom = 110;
    const contentWidth = Math.max(screenWidth, maxX - minX + padX * 2);
    const contentHeight = Math.max(screenHeight - 160, maxY - minY + padTop + padBottom);
    const worldW = Math.max(300, maxX - minX + 120);
    const worldH = Math.max(200, maxY - minY + 120);
    return {
      positions,
      links,
      offsetX: -minX + padX,
      offsetY: -minY + padTop,
      contentWidth,
      contentHeight,
      minX: minX - 60,
      minY: minY - 60,
      worldW,
      worldH,
    };
  }, [members, rootId, screenWidth, screenHeight]);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const commitTransform = useCallback(
    (rawX: number, rawY: number, rawScale: number, forceUiSync = false) => {
      const clampedScale = Math.min(2.4, Math.max(0.25, rawScale));
      const { width: vpW, height: vpH } = vpSizeRef.current;
      const { contentWidth, contentHeight } = layoutRef.current;
      const minX = Math.min(0, vpW - contentWidth * clampedScale) - 160;
      const maxX = 160;
      const minY = Math.min(0, vpH - contentHeight * clampedScale) - 160;
      const maxY = 160;
      const clampedX = Math.min(maxX, Math.max(minX, rawX));
      const clampedY = Math.min(maxY, Math.max(minY, rawY));

      transformRef.current = { x: clampedX, y: clampedY, scale: clampedScale };
      animX.setValue(clampedX);
      animY.setValue(clampedY);
      animScale.setValue(clampedScale);

      const now = Date.now();
      if (forceUiSync || now - lastUiSyncRef.current > 48) {
        lastUiSyncRef.current = now;
        setUiTransform({ x: clampedX, y: clampedY, scale: clampedScale });
      }
    },
    [animScale, animX, animY],
  );

  const measureVpOrigin = useCallback(() => {
    viewportRef.current?.measureInWindow((wx: number, wy: number) => {
      if (Number.isFinite(wx) && Number.isFinite(wy)) {
        vpOriginRef.current = { x: wx, y: wy };
      }
    });
  }, []);

  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startTouchX: number;
    startTouchY: number;
    originX: number;
    originY: number;
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
  }>({
    mode: 'none',
    startTouchX: 0,
    startTouchY: 0,
    originX: 0,
    originY: 0,
    startDist: 1,
    startScale: 1,
    startMidX: 0,
    startMidY: 0,
  });

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => evt.nativeEvent.touches.length >= 2,
      onStartShouldSetPanResponderCapture: (evt) => evt.nativeEvent.touches.length >= 2,
      onMoveShouldSetPanResponder: (evt, gs) =>
        evt.nativeEvent.touches.length >= 2 || Math.hypot(gs.dx, gs.dy) > 6,
      onMoveShouldSetPanResponderCapture: (evt) => evt.nativeEvent.touches.length >= 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        measureVpOrigin();
        const touches = evt.nativeEvent.touches;
        const cur = transformRef.current;
        if (touches.length >= 2) {
          const t1 = touches[0];
          const t2 = touches[1];
          const dist = Math.hypot(t2.pageX - t1.pageX, t2.pageY - t1.pageY) || 1;
          const midX = (t1.pageX + t2.pageX) / 2 - vpOriginRef.current.x;
          const midY = (t1.pageY + t2.pageY) / 2 - vpOriginRef.current.y;
          gestureRef.current = {
            mode: 'pinch',
            startTouchX: midX,
            startTouchY: midY,
            originX: cur.x,
            originY: cur.y,
            startDist: dist,
            startScale: cur.scale,
            startMidX: midX,
            startMidY: midY,
          };
        } else if (touches.length === 1) {
          const t = touches[0];
          gestureRef.current = {
            ...gestureRef.current,
            mode: 'pan',
            startTouchX: t.pageX,
            startTouchY: t.pageY,
            originX: cur.x,
            originY: cur.y,
          };
        }
      },
      onPanResponderMove: (evt) => {
        const touches = evt.nativeEvent.touches;
        const cur = transformRef.current;
        if (touches.length >= 2) {
          const t1 = touches[0];
          const t2 = touches[1];
          const dist = Math.hypot(t2.pageX - t1.pageX, t2.pageY - t1.pageY) || 1;
          const midX = (t1.pageX + t2.pageX) / 2 - vpOriginRef.current.x;
          const midY = (t1.pageY + t2.pageY) / 2 - vpOriginRef.current.y;

          if (gestureRef.current.mode !== 'pinch') {
            gestureRef.current = {
              mode: 'pinch',
              startTouchX: midX,
              startTouchY: midY,
              originX: cur.x,
              originY: cur.y,
              startDist: dist,
              startScale: cur.scale,
              startMidX: midX,
              startMidY: midY,
            };
            return;
          }

          const g = gestureRef.current;
          const nextScale = Math.min(2.4, Math.max(0.25, g.startScale * (dist / g.startDist)));
          const worldX = (g.startMidX - g.originX) / g.startScale;
          const worldY = (g.startMidY - g.originY) / g.startScale;
          commitTransform(midX - worldX * nextScale, midY - worldY * nextScale, nextScale, false);
        } else if (touches.length === 1) {
          const t = touches[0];
          if (gestureRef.current.mode !== 'pan') {
            gestureRef.current = {
              ...gestureRef.current,
              mode: 'pan',
              startTouchX: t.pageX,
              startTouchY: t.pageY,
              originX: cur.x,
              originY: cur.y,
            };
            return;
          }
          const g = gestureRef.current;
          commitTransform(
            g.originX + (t.pageX - g.startTouchX),
            g.originY + (t.pageY - g.startTouchY),
            cur.scale,
            false,
          );
        }
      },
      onPanResponderRelease: (evt) => {
        const touches = evt.nativeEvent.touches;
        const cur = transformRef.current;
        if (touches.length === 1) {
          const t = touches[0];
          gestureRef.current = {
            ...gestureRef.current,
            mode: 'pan',
            startTouchX: t.pageX,
            startTouchY: t.pageY,
            originX: cur.x,
            originY: cur.y,
          };
        } else {
          gestureRef.current.mode = 'none';
        }
        setUiTransform(transformRef.current);
      },
      onPanResponderTerminate: () => {
        gestureRef.current.mode = 'none';
        setUiTransform(transformRef.current);
      },
    }),
  ).current;

  function centerOnWorldPoint(wx: number, wy: number, targetScale = transformRef.current.scale) {
    const { width: vpW, height: vpH } = vpSizeRef.current;
    const targetX = vpW / 2 - wx * targetScale;
    const targetY = vpH / 2 - wy * targetScale;
    commitTransform(targetX, targetY, targetScale, true);
  }

  function zoomByStep(delta: number) {
    const cur = transformRef.current;
    const nextScale = Math.min(2.4, Math.max(0.25, Number((cur.scale + delta).toFixed(2))));
    const { width: vpW, height: vpH } = vpSizeRef.current;
    const cx = vpW / 2;
    const cy = vpH / 2;
    const nextX = cx - ((cx - cur.x) / cur.scale) * nextScale;
    const nextY = cy - ((cy - cur.y) / cur.scale) * nextScale;
    commitTransform(nextX, nextY, nextScale, true);
  }

  function fitToScreen() {
    const coords = Object.values(layout.positions);
    if (!coords.length) {
      commitTransform(0, 0, defaultScale, true);
      return;
    }
    const minX = Math.min(...coords.map((c) => c.x));
    const maxX = Math.max(...coords.map((c) => c.x + CARD_W));
    const minY = Math.min(...coords.map((c) => c.y));
    const maxY = Math.max(...coords.map((c) => c.y + CARD_H));
    const spanW = Math.max(CARD_W, maxX - minX + 90);
    const spanH = Math.max(CARD_H, maxY - minY + 160);
    const { width: vpW, height: vpH } = vpSizeRef.current;
    const fitScale = Math.min(1.08, Math.max(0.36, Math.min(vpW / spanW, vpH / spanH)));
    const midX = (minX + maxX) / 2 + layout.offsetX;
    const midY = (minY + maxY) / 2 + layout.offsetY;
    centerOnWorldPoint(midX, midY, Number(fitScale.toFixed(2)));
  }

  useEffect(() => {
    if (!focusMemberId) return;
    const pos = layout.positions[focusMemberId];
    if (!pos) return;
    const targetScale = Math.max(transformRef.current.scale, 0.85);
    const wx = pos.x + CARD_W / 2 + layout.offsetX;
    const wy = pos.y + CARD_H / 2 + layout.offsetY;
    centerOnWorldPoint(wx, wy, targetScale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMemberId, focusSeq]);

  if (members.length === 0) {
    return (
      <View style={styles.container}>
        <View style={styles.emptyBox}>
          <AppIcon name="sprout" size={42} color={COLORS.goldDark} />
          <Text style={styles.emptyTitle}>No family members yet</Text>
          <Text style={styles.emptyText}>
            Add the first member or import a GEDCOM / JSON family tree from Tree Tools.
          </Text>
          {canContribute && onOpenAddMember && (
            <Pressable style={styles.emptyBtn} onPress={onOpenAddMember}>
              <IconLabel icon="plus" size={16} textStyle={styles.emptyBtnText}>{t('addMember')}</IconLabel>
            </Pressable>
          )}
        </View>
        <View style={styles.leftDock}>
          <Pressable
            style={[styles.toolsBtn, toolsOpen && styles.toolsBtnActive]}
            onPress={onToggleTools}
            accessibilityLabel={t('tools')}
          >
            <IconLabel icon="settings" size={15} textStyle={[styles.toolsBtnText, toolsOpen && styles.toolsBtnTextActive]}>{t('tools')}</IconLabel>
          </Pressable>
        </View>
      </View>
    );
  }

  const mmViewX = -uiTransform.x / uiTransform.scale - layout.offsetX;
  const mmViewY = -uiTransform.y / uiTransform.scale - layout.offsetY;
  const mmViewW = vpSize.width / uiTransform.scale;
  const mmViewH = vpSize.height / uiTransform.scale;

  return (
    <View style={styles.container}>
      <View
        ref={viewportRef}
        style={styles.canvasViewport}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0) {
            setVpSize({ width, height });
          }
          measureVpOrigin();
        }}
        {...panResponder.panHandlers}
      >
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: layout.contentWidth,
            height: layout.contentHeight,
            transformOrigin: 'top left',
            transform: [
              { translateX: animX },
              { translateY: animY },
              { scale: animScale },
            ],
          }}
        >
              <Svg width={layout.contentWidth} height={layout.contentHeight} style={StyleSheet.absoluteFill}>
                {layout.links.map((link) => {
                  const isSelectedLink = selectedId !== null && link.ids.includes(selectedId);
                  if (
                    link.kind === 'spouse' &&
                    link.x1 !== undefined &&
                    link.y1 !== undefined &&
                    link.x2 !== undefined &&
                    link.y2 !== undefined
                  ) {
                    const relType = link.relationshipType ?? 'Married';
                    const divorced = relType === 'Divorced';
                    const widowed = relType === 'Widowed';
                    const lineColor = isSelectedLink
                      ? '#0284C7'
                      : divorced
                        ? '#94A3B8'
                        : link.gold
                          ? '#D97706'
                          : '#FB7185';
                    const mx = (link.mx ?? (link.x1 + link.x2) / 2) + layout.offsetX;
                    const my = (link.my ?? (link.y1 + link.y2) / 2) + layout.offsetY;
                    const badgeStroke = divorced ? '#64748B' : link.gold ? '#D97706' : '#E11D48';
                    return (
                      <React.Fragment key={link.id}>
                        <Line
                          x1={link.x1 + layout.offsetX}
                          y1={link.y1 + layout.offsetY}
                          x2={link.x2 + layout.offsetX}
                          y2={link.y2 + layout.offsetY}
                          stroke={lineColor}
                          strokeWidth={isSelectedLink ? 3.2 : 2.3}
                          strokeDasharray={divorced ? '5 4' : undefined}
                        />
                        <Circle
                          cx={mx}
                          cy={my}
                          r={10.5}
                          fill={divorced ? '#F8FAFC' : link.gold || widowed ? '#FFFBEB' : '#FFFFFF'}
                          stroke={badgeStroke}
                          strokeWidth={1.6}
                        />
                      </React.Fragment>
                    );
                  }
                  if (link.kind === 'parent-child' && link.d) {
                    const color = isSelectedLink ? '#0284C7' : link.gold ? '#D97706' : '#94A3B8';
                    return (
                      <React.Fragment key={link.id}>
                        <Path
                          d={link.d}
                          transform={`translate(${layout.offsetX}, ${layout.offsetY})`}
                          stroke={color}
                          strokeWidth={isSelectedLink ? 3 : 2}
                          fill="none"
                        />
                        {link.endX !== undefined && link.endY !== undefined && (
                          <Circle
                            cx={link.endX + layout.offsetX}
                            cy={link.endY + layout.offsetY - 1}
                            r={3.5}
                            fill={color}
                          />
                        )}
                      </React.Fragment>
                    );
                  }
                  return null;
                })}
              </Svg>

              {/* Outline icons on spouse badges */}
              {layout.links
                .filter((l) => l.kind === 'spouse')
                .map((l) => {
                  const mx = (l.mx ?? ((l.x1 ?? 0) + (l.x2 ?? 0)) / 2) + layout.offsetX;
                  const my = (l.my ?? ((l.y1 ?? 0) + (l.y2 ?? 0)) / 2) + layout.offsetY;
                  const relType = l.relationshipType ?? 'Married';
                  const icon =
                    relType === 'Divorced' ? 'close' : relType === 'Widowed' ? 'sparkles' : relType === 'Partner' ? 'link' : 'heart';
                  const color = relType === 'Divorced' ? '#64748B' : l.gold ? '#D97706' : '#E11D48';
                  return (
                    <View key={l.id} style={[styles.spouseIcon, { left: mx - 6, top: my - 6 }]} pointerEvents="none">
                      <AppIcon name={icon} size={12} color={color} />
                    </View>
                  );
                })}

              {members.map((member) => {
                const pos = layout.positions[member.id];
                if (!pos) return null;
                const deceased = isDeceased(member);
                const theme = getCardTheme(member.gender, deceased);
                const rel = tRelation(getRelationship(members, focalId, member.id).label);
                const isSelected = selectedId === member.id;
                const showSwitch = hasHiddenParents(members, layout.positions, member);
                const hasImg = Boolean(member.img && !failedImages[member.id]);

                return (
                  <Pressable
                    key={member.id}
                    style={[
                      styles.card,
                      {
                        left: pos.x + layout.offsetX,
                        top: pos.y + layout.offsetY,
                        borderColor: isSelected ? COLORS.navy : theme.border,
                        borderWidth: isSelected ? 2.8 : 2,
                        backgroundColor: theme.bg,
                      },
                    ]}
                    onPress={() => onSelectMember(member.id)}
                  >
                    <View
                      style={[
                        styles.innerFrame,
                        {
                          borderColor: theme.innerBorder,
                          borderStyle: deceased ? 'dashed' : 'solid',
                        },
                      ]}
                    >
                      <View style={[styles.cardBand, { backgroundColor: theme.headerBg }]}>
                        <Text style={[styles.bandText, { color: theme.headerText }]} numberOfLines={1}>
                          {rel.toUpperCase()}
                        </Text>
                      </View>

                      {showSwitch && (
                        <Pressable
                          style={[styles.switchBranchBtn, { borderColor: theme.switchColor }]}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`View parental branch for ${member.name}`}
                          onPress={(e) => {
                            e.stopPropagation();
                            onSwitchTree(member.id);
                          }}
                        >
                          <AppIcon name="branch" size={13} color={theme.switchColor} />
                        </Pressable>
                      )}

                      <View style={styles.cardBody}>
                        <View style={styles.avatarWrap}>
                          <View style={[styles.avatarHalo, { borderColor: theme.halo }]}>
                            <View style={[styles.avatar, { borderColor: theme.avatarStroke }]}>
                              {hasImg ? (
                                <Image
                                  source={{ uri: member.img, headers: authHeaders }}
                                  style={styles.avatarImg}
                                  onError={() => setFailedImages((prev) => ({ ...prev, [member.id]: true }))}
                                />
                              ) : (
                                <Text style={[styles.avatarText, { color: theme.subColor }]}>
                                  {getInitials(member.name)}
                                </Text>
                              )}
                            </View>
                          </View>
                          {deceased && (
                            <View style={styles.sparkleBadge}>
                              <AppIcon name="sparkles" size={10} color="#FFFBEB" />
                            </View>
                          )}
                        </View>

                        <View style={styles.cardMetaCol}>
                          <Text style={[styles.name, { color: theme.nameColor }]} numberOfLines={2}>
                            {deceased ? `Late ${member.name}` : member.name}
                          </Text>
                          <Text style={[styles.meta, { color: theme.subColor }]} numberOfLines={1}>
                            {formatLifespanCompact(member)}
                          </Text>
                          {deceased && (
                            <View style={styles.memoryPill}>
                              <Text style={styles.memoryPillText}>IN LOVING MEMORY</Text>
                            </View>
                          )}
                        </View>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
        </Animated.View>
      </View>

      {/* Left-docked Tools button ABOVE always-visible Zoom Row (matches Web Family Tree Explorer) */}
      <View style={styles.leftDock} pointerEvents="box-none">
        <Pressable
          style={[styles.toolsBtn, toolsOpen && styles.toolsBtnActive]}
          onPress={onToggleTools}
          accessibilityLabel={t('tools')}
        >
          <IconLabel icon="settings" size={15} textStyle={[styles.toolsBtnText, toolsOpen && styles.toolsBtnTextActive]}>{t('tools')}</IconLabel>
        </Pressable>

        <View style={styles.zoomCard}>
          <Pressable
            style={styles.zoomBtn}
            onPress={() => zoomByStep(0.15)}
            accessibilityLabel="Zoom In"
          >
            <AppIcon name="plus" size={16} />
          </Pressable>
          <Pressable
            style={styles.zoomBtn}
            onPress={() => zoomByStep(-0.15)}
            accessibilityLabel="Zoom Out"
          >
            <AppIcon name="minus" size={16} />
          </Pressable>
          <Pressable style={styles.fitBtn} onPress={fitToScreen}>
            <Text style={styles.fitText}>{t('fitScreen')}</Text>
          </Pressable>
        </View>
      </View>

      {/* Bottom-left compact Legend toggle */}
      <View style={styles.legendWrap}>
        {legendOpen && (
          <View style={styles.legendCard}>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: '#0284C7' }]} />
              <Text style={styles.legendText}>Male</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: '#DB2777' }]} />
              <Text style={styles.legendText}>Female</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: '#D97706' }]} />
              <Text style={styles.legendText}>Memorial</Text>
            </View>
            <View style={styles.legendItem}>
              <AppIcon name="heart" size={13} color="#E11D48" />
              <Text style={styles.legendText}>Married</Text>
            </View>
            <View style={styles.legendItem}>
              <AppIcon name="branch" size={13} color="#0284C7" />
              <Text style={styles.legendText}>Parental Branch</Text>
            </View>
          </View>
        )}
        <Pressable style={styles.legendToggle} onPress={() => setLegendOpen((prev) => !prev)}>
          <IconLabel icon={legendOpen ? 'close' : 'book'} size={14} textStyle={styles.legendToggleText}>Legend</IconLabel>
        </Pressable>
      </View>

      {/* Bottom-right collapsible Minimap */}
      {Object.keys(layout.positions).length > 0 && (
        <View style={styles.minimapBox}>
          <Pressable style={styles.minimapHeader} onPress={() => setMinimapOpen((p) => !p)}>
            <Text style={styles.minimapTitle}>
              {t('minimap')} ({Object.keys(layout.positions).length})
            </Text>
            <Text style={styles.minimapToggle}>{minimapOpen ? 'Hide' : 'Show'}</Text>
          </Pressable>
          {minimapOpen && (
            <Pressable
              onPress={(e) => {
                const lx = e.nativeEvent.locationX;
                const ly = e.nativeEvent.locationY;
                const wx = layout.minX + (lx / 146) * layout.worldW + layout.offsetX;
                const wy = layout.minY + (ly / 92) * layout.worldH + layout.offsetY;
                centerOnWorldPoint(wx, wy);
              }}
            >
              <Svg
                width={146}
                height={92}
                viewBox={`${layout.minX} ${layout.minY} ${layout.worldW} ${layout.worldH}`}
                style={{ backgroundColor: '#F8FAFC' }}
              >
                {layout.links.map((link) =>
                  link.kind === 'spouse' && link.x1 !== undefined && link.x2 !== undefined ? (
                    <Line
                      key={`mm-${link.id}`}
                      x1={link.x1}
                      y1={link.y1 ?? 0}
                      x2={link.x2}
                      y2={link.y2 ?? 0}
                      stroke={link.gold ? '#D97706' : '#F43F5E'}
                      strokeWidth={10}
                      opacity={0.55}
                    />
                  ) : link.d ? (
                    <Path
                      key={`mm-${link.id}`}
                      d={link.d}
                      fill="none"
                      stroke={link.gold ? '#D97706' : '#94A3B8'}
                      strokeWidth={10}
                      opacity={0.55}
                    />
                  ) : null,
                )}
                {Object.keys(layout.positions).map((id) => {
                  const m = members.find((x) => x.id === id);
                  const pos = layout.positions[id];
                  if (!m || !pos) return null;
                  const dec = isDeceased(m);
                  const fill = dec
                    ? '#F59E0B'
                    : m.gender === 'female'
                      ? '#EC4899'
                      : m.gender === 'other'
                        ? '#8B5CF6'
                        : '#0284C7';
                  return (
                    <Rect
                      key={`mm-n-${id}`}
                      x={pos.x}
                      y={pos.y}
                      width={CARD_W}
                      height={CARD_H}
                      rx={16}
                      fill={fill}
                      stroke={id === selectedId ? '#0F172A' : 'none'}
                      strokeWidth={id === selectedId ? 18 : 0}
                    />
                  );
                })}
                <Rect
                  x={mmViewX}
                  y={mmViewY}
                  width={mmViewW}
                  height={mmViewH}
                  fill="rgba(2, 132, 199, 0.14)"
                  stroke="#0369A1"
                  strokeWidth={Math.max(12, layout.worldW * 0.01)}
                  rx={10}
                />
              </Svg>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F9' },
  canvasViewport: { flex: 1, overflow: 'hidden', backgroundColor: '#F4F6F9' },
  emptyBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 10 },
  emptyTitle: { color: COLORS.navy, fontFamily: 'serif', fontSize: 20, fontWeight: '700' },
  emptyText: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center' },
  emptyBtn: {
    marginTop: 6,
    backgroundColor: '#0284C7',
    borderRadius: 99,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  emptyBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  spouseIcon: { position: 'absolute' },
  card: {
    position: 'absolute',
    width: CARD_W,
    height: CARD_H,
    borderRadius: 11,
    elevation: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 7,
    overflow: 'visible',
  },
  innerFrame: {
    flex: 1,
    margin: 2,
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardBand: {
    height: 23,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bandText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.3 },
  switchBranchBtn: {
    position: 'absolute',
    top: 4,
    right: 5,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 4,
  },
  cardBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 8,
  },
  avatarWrap: { position: 'relative' },
  avatarHalo: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { fontSize: 15, fontWeight: '800' },
  sparkleBadge: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#D97706',
    borderWidth: 1.5,
    borderColor: '#FFFBEB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardMetaCol: { flex: 1, justifyContent: 'center' },
  name: { fontSize: 12.5, fontWeight: '800', lineHeight: 15 },
  meta: { fontSize: 10.5, fontWeight: '600', marginTop: 2 },
  memoryPill: {
    alignSelf: 'flex-start',
    marginTop: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 99,
    backgroundColor: '#FDE68A',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  memoryPillText: { color: '#92400E', fontSize: 7.5, fontWeight: '800', letterSpacing: 0.3 },
  leftDock: {
    position: 'absolute',
    left: 12,
    top: 46,
    gap: 7,
    width: 174,
    zIndex: 12,
  },
  toolsBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    elevation: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  toolsBtnActive: { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' },
  toolsBtnText: { color: '#1E293B', fontSize: 12.5, fontWeight: '800' },
  toolsBtnTextActive: { color: '#0369A1' },
  zoomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 5,
    elevation: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  zoomBtn: {
    width: 32,
    height: 30,
    borderRadius: 7,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fitBtn: {
    flex: 1,
    height: 30,
    borderRadius: 7,
    backgroundColor: '#0284C7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  fitText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  legendWrap: {
    position: 'absolute',
    left: 12,
    bottom: 14,
    gap: 6,
    zIndex: 11,
  },
  legendCard: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
    elevation: 4,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: '#1E293B', fontSize: 11.5, fontWeight: '700' },
  legendToggle: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 6,
    elevation: 4,
  },
  legendToggleText: { color: '#1E293B', fontSize: 11.5, fontWeight: '700' },
  minimapBox: {
    position: 'absolute',
    right: 12,
    bottom: 14,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 11,
    overflow: 'hidden',
    elevation: 4,
    zIndex: 11,
  },
  minimapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  minimapTitle: { color: '#64748B', fontSize: 10.5, fontWeight: '800' },
  minimapToggle: { color: '#0284C7', fontSize: 10.5, fontWeight: '800' },
});
