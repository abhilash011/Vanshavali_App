import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import {
  assignCoordinates,
  buildVisualTree,
  calcAgeYears,
  CARD_H,
  CARD_W,
  collectLinks,
  getInitials,
  isDeceased,
} from '../engine/treeEngine';
import { COLORS } from '../theme/tokens';
import type { FamilyMember } from '../types/models';

type TreeCanvasProps = {
  members: readonly FamilyMember[];
  rootId: string;
  focalId: string;
  selectedId: string | null;
  onSelectMember: (id: string) => void;
};

export function TreeCanvas({
  members,
  rootId,
  focalId,
  selectedId,
  onSelectMember,
}: TreeCanvasProps) {
  const { width: screenWidth } = useWindowDimensions();
  const [scale, setScale] = useState(1);

  const layout = useMemo(() => {
    const root = buildVisualTree(members, rootId);
    const positions = assignCoordinates(root);
    const links = collectLinks(root, positions);
    const coords = Object.values(positions);
    const minX = coords.length ? Math.min(...coords.map((c) => c.x)) : 0;
    const minY = coords.length ? Math.min(...coords.map((c) => c.y)) : 0;
    const maxX = coords.length ? Math.max(...coords.map((c) => c.x + CARD_W)) : 320;
    const maxY = coords.length ? Math.max(...coords.map((c) => c.y + CARD_H)) : 220;
    const pad = 36;
    const contentWidth = Math.max(screenWidth, maxX - minX + pad * 2);
    const contentHeight = Math.max(420, maxY - minY + pad * 2);
    return {
      positions,
      links,
      offsetX: -minX + pad,
      offsetY: -minY + pad,
      contentWidth,
      contentHeight,
    };
  }, [members, rootId, screenWidth]);

  if (members.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>No family members yet</Text>
        <Text style={styles.emptyText}>Tap Tree Tools below to add your first member or import a GEDCOM/JSON tree.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
          <View
            style={{
              width: layout.contentWidth * scale,
              height: layout.contentHeight * scale,
            }}
          >
            <View
              style={{
                width: layout.contentWidth,
                height: layout.contentHeight,
                transform: [{ scale }],
                transformOrigin: 'top left',
              }}
            >
              <Svg width={layout.contentWidth} height={layout.contentHeight} style={StyleSheet.absoluteFill}>
                {layout.links.map((link) => {
                  if (link.kind === 'spouse' && link.x1 !== undefined && link.y1 !== undefined && link.x2 !== undefined && link.y2 !== undefined) {
                    const divorced = link.relationshipType === 'Divorced';
                    return (
                      <Line
                        key={link.id}
                        x1={link.x1 + layout.offsetX}
                        y1={link.y1 + layout.offsetY}
                        x2={link.x2 + layout.offsetX}
                        y2={link.y2 + layout.offsetY}
                        stroke={divorced ? '#94A3B8' : link.gold ? COLORS.deceased : '#14223D'}
                        strokeWidth={2.5}
                        strokeDasharray={divorced ? '5 4' : undefined}
                      />
                    );
                  }
                  if (link.kind === 'parent-child' && link.d) {
                    return (
                      <Path
                        key={link.id}
                        d={link.d}
                        transform={`translate(${layout.offsetX}, ${layout.offsetY})`}
                        stroke={link.gold ? COLORS.deceased : '#64748B'}
                        strokeWidth={2}
                        fill="none"
                      />
                    );
                  }
                  return null;
                })}
              </Svg>

              {layout.links
                .filter((l) => l.kind === 'spouse' && l.relationshipType && l.relationshipType !== 'Married')
                .map((l) => {
                  const mx = ((l.x1 ?? 0) + (l.x2 ?? 0)) / 2 + layout.offsetX;
                  const my = ((l.y1 ?? 0) + (l.y2 ?? 0)) / 2 + layout.offsetY;
                  return (
                    <View key={`badge-${l.id}`} style={[styles.relBadge, { left: mx - 30, top: my - 11 }]}>
                      <Text style={styles.relBadgeText}>{l.relationshipType}</Text>
                    </View>
                  );
                })}

              {members.map((member) => {
                const pos = layout.positions[member.id];
                if (!pos) return null;
                const deceased = isDeceased(member);
                const age = calcAgeYears(member.dob, deceased ? member.dod : null);
                const isSelected = selectedId === member.id;
                const isFocal = focalId === member.id;
                const tone = deceased
                  ? { border: COLORS.deceased, bg: COLORS.deceasedBg, header: '#F59E0B', sub: '#92400E' }
                  : member.gender === 'female'
                    ? { border: COLORS.female, bg: COLORS.femaleBg, header: '#EC4899', sub: '#9D174D' }
                    : member.gender === 'other'
                      ? { border: COLORS.other, bg: COLORS.otherBg, header: '#8B5CF6', sub: '#5B21B6' }
                      : { border: COLORS.male, bg: COLORS.maleBg, header: '#0EA5E9', sub: '#075985' };

                return (
                  <Pressable
                    key={member.id}
                    style={[
                      styles.card,
                      {
                        left: pos.x + layout.offsetX,
                        top: pos.y + layout.offsetY,
                        borderColor: isSelected ? COLORS.navy : tone.border,
                        borderWidth: isSelected ? 2.5 : 1.5,
                        backgroundColor: tone.bg,
                      },
                    ]}
                    onPress={() => onSelectMember(member.id)}
                  >
                    <View style={[styles.cardBand, { backgroundColor: tone.header }]}>
                      <Text style={styles.bandText} numberOfLines={1}>
                        {deceased ? '✦ IN LOVING MEMORY' : member.gender.toUpperCase()}
                      </Text>
                      {isFocal && <Text style={styles.focalTag}>ME</Text>}
                    </View>
                    <View style={styles.cardBody}>
                      <View style={[styles.avatar, { borderColor: tone.border }]}>
                        <Text style={[styles.avatarText, { color: tone.sub }]}>{getInitials(member.name)}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name} numberOfLines={1}>
                          {deceased ? `✦ Late ${member.name}` : member.name}
                        </Text>
                        <Text style={[styles.meta, { color: tone.sub }]} numberOfLines={1}>
                          {[age !== null ? `${age} yrs` : '', member.city || member.occupation].filter(Boolean).join(' · ') || 'Family Member'}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>
      </ScrollView>

      <View style={styles.zoomBar}>
        <Pressable style={styles.zoomBtn} onPress={() => setScale((s) => Math.max(0.45, Number((s - 0.15).toFixed(2))))}>
          <Text style={styles.zoomText}>－</Text>
        </Pressable>
        <Text style={styles.zoomValue}>{Math.round(scale * 100)}%</Text>
        <Pressable style={styles.zoomBtn} onPress={() => setScale((s) => Math.min(1.6, Number((s + 0.15).toFixed(2))))}>
          <Text style={styles.zoomText}>＋</Text>
        </Pressable>
        <Pressable style={styles.fitBtn} onPress={() => setScale(screenWidth < 400 ? 0.78 : 0.95)}>
          <Text style={styles.fitText}>Fit</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFDF8' },
  emptyBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyTitle: { color: COLORS.navy, fontFamily: 'serif', fontSize: 20, fontWeight: '700' },
  emptyText: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center', marginTop: 8 },
  card: {
    position: 'absolute',
    width: CARD_W,
    height: CARD_H,
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: COLORS.navy,
    shadowOpacity: 0.1,
    shadowRadius: 6,
  },
  cardBand: {
    height: 22,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bandText: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  focalTag: {
    backgroundColor: COLORS.navy,
    color: COLORS.gold,
    fontSize: 9,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
  },
  cardBody: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 10 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { fontSize: 15, fontWeight: '800' },
  name: { color: COLORS.navy, fontSize: 14, fontWeight: '800' },
  meta: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  relBadge: {
    position: 'absolute',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  relBadgeText: { fontSize: 9, fontWeight: '800', color: COLORS.navy },
  zoomBar: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 6,
    elevation: 4,
  },
  zoomBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: COLORS.bgSoft, justifyContent: 'center', alignItems: 'center' },
  zoomText: { color: COLORS.navy, fontSize: 16, fontWeight: '800' },
  zoomValue: { color: COLORS.navy, fontSize: 11, fontWeight: '800', minWidth: 34, textAlign: 'center' },
  fitBtn: { backgroundColor: COLORS.navy, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  fitText: { color: COLORS.gold, fontSize: 11, fontWeight: '800' },
});
