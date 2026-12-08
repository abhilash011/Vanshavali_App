import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  calcAgeYears,
  formatDate,
  getById,
  getChildren,
  getInitials,
  getRelationship,
  isDeceased,
} from '../engine/treeEngine';
import { useLanguage } from '../i18n/translations';
import {
  approveMember,
  deleteMemberAttachment,
  getApiBaseUrl,
  listAttachments,
  revokeMemberApproval,
  uploadMemberAttachment,
} from '../services/apiClient';
import { COLORS } from '../theme/tokens';
import type {
  FamilyMember,
  MemberApprovalInfo,
  MemberAttachmentInfo,
  MemberInvitationInfo,
  MemberPlaceInfo,
} from '../types/models';

type MemberDetailSheetProps = {
  visible: boolean;
  treeId: number;
  member: FamilyMember | null;
  members: readonly FamilyMember[];
  focalId: string;
  currentUserId: number;
  canEdit: boolean;
  canDelete: boolean;
  invitation?: MemberInvitationInfo | null;
  places?: MemberPlaceInfo[];
  approvals?: MemberApprovalInfo[];
  onClose: () => void;
  onSelectMember: (id: string) => void;
  onEdit: (member: FamilyMember) => void;
  onDelete: (member: FamilyMember) => void;
  onApprovalsChanged: () => void;
};

export function MemberDetailSheet({
  visible,
  treeId,
  member,
  members,
  focalId,
  currentUserId,
  canEdit,
  canDelete,
  invitation,
  places = [],
  approvals = [],
  onClose,
  onSelectMember,
  onEdit,
  onDelete,
  onApprovalsChanged,
}: MemberDetailSheetProps) {
  const { t, tRelation } = useLanguage();
  const [attachments, setAttachments] = useState<MemberAttachmentInfo[]>([]);
  const [loadingAtts, setLoadingAtts] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    if (!visible || !member || !treeId) return;
    setLoadingAtts(true);
    void listAttachments(treeId, member.id)
      .then(setAttachments)
      .catch(() => setAttachments([]))
      .finally(() => setLoadingAtts(false));
  }, [visible, treeId, member]);

  if (!member) return null;

  const deceased = isDeceased(member);
  const age = calcAgeYears(member.dob, deceased ? member.dod : null);
  const focal = getById(members, focalId);
  const rel = getRelationship(members, focalId, member.id);
  const father = getById(members, member.fid);
  const mother = getById(members, member.mid);
  const spouses = member.pids.map((id) => getById(members, id)).filter((x): x is FamilyMember => Boolean(x));
  const children = getChildren(members, member.id);
  const alreadyApprovedByMe = approvals.some((a) => a.approvedByUserId === currentUserId);

  async function handlePickPhotoAttachment() {
    if (!member) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to upload photos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const created = await uploadMemberAttachment(treeId, member.id, {
        uri: asset.uri,
        name: asset.fileName || `photo-${Date.now()}.jpg`,
        mimeType: asset.mimeType || 'image/jpeg',
        category: 'Photo',
      });
      setAttachments((prev) => [created, ...prev]);
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploading(false);
    }
  }

  async function handlePickDocAttachment() {
    if (!member) return;
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const created = await uploadMemberAttachment(treeId, member.id, {
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType || 'application/pdf',
        category: asset.mimeType?.includes('pdf') ? 'Document' : 'Photo',
      });
      setAttachments((prev) => [created, ...prev]);
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Could not upload document.');
    } finally {
      setUploading(false);
    }
  }

  async function handleToggleApprove() {
    if (!member) return;
    setApproving(true);
    try {
      if (alreadyApprovedByMe) {
        await revokeMemberApproval(treeId, member.id);
      } else {
        await approveMember(treeId, member.id);
      }
      onApprovalsChanged();
    } catch (err) {
      Alert.alert('Validation update', err instanceof Error ? err.message : 'Could not update validation.');
    } finally {
      setApproving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={[styles.header, deceased && { backgroundColor: '#B45309' }]}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{getInitials(member.name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{deceased ? `✦ Late ${member.name}` : member.name}</Text>
              <Text style={styles.subtitle}>
                {member.id === focalId
                  ? 'Current perspective (Me)'
                  : focal
                    ? `${tRelation(rel.label)} of ${focal.name}`
                    : tRelation(rel.label)}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {deceased && (
              <View style={styles.memorialCard}>
                <Text style={styles.sectionLabel}>✦ MEMORIAL DETAILS</Text>
                <Text style={styles.infoLine}>Passing Date: {formatDate(member.dod)}{age !== null ? ` · Age ${age}` : ''}</Text>
                {member.passingPlace ? <Text style={styles.infoLine}>Passing Place: {member.passingPlace}</Text> : null}
                {member.restingPlace ? <Text style={styles.infoLine}>Resting Place: {member.restingPlace}</Text> : null}
                {member.causeOfDeath ? <Text style={styles.infoLine}>Cause: {member.causeOfDeath}</Text> : null}
                {member.tribute ? <Text style={styles.quote}>“{member.tribute}”</Text> : null}
              </View>
            )}

            <Text style={styles.sectionLabel}>PERSONAL DETAILS</Text>
            <View style={styles.detailCard}>
              <Text style={styles.infoLine}>Birth Date: {formatDate(member.dob)}{!deceased && age !== null ? ` · ${age} yrs` : ''}</Text>
              {member.occupation ? <Text style={styles.infoLine}>Occupation: {member.occupation}</Text> : null}
              {member.bloodGroup ? <Text style={styles.infoLine}>Blood Group: {member.bloodGroup}</Text> : null}
              {member.birthplace ? <Text style={styles.infoLine}>Birthplace: {member.birthplace}</Text> : null}
              {member.city ? <Text style={styles.infoLine}>City: {member.city}</Text> : null}
              {member.notes ? <Text style={styles.notes}>{member.notes}</Text> : null}
            </View>

            {rel.steps.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>RELATIONSHIP PATH</Text>
                <View style={styles.detailCard}>
                  {rel.steps.map((s, idx) => (
                    <Text key={`${s.fromName}-${idx}`} style={styles.infoLine}>
                      {s.fromName} → ({s.relation}) → {s.toName}
                    </Text>
                  ))}
                </View>
              </>
            )}

            <Text style={styles.sectionLabel}>DIRECT FAMILY</Text>
            <View style={styles.chipsWrap}>
              {father && (
                <Pressable style={styles.chip} onPress={() => onSelectMember(father.id)}>
                  <Text style={styles.chipText}>Father: {father.name}</Text>
                </Pressable>
              )}
              {mother && (
                <Pressable style={styles.chip} onPress={() => onSelectMember(mother.id)}>
                  <Text style={styles.chipText}>Mother: {mother.name}</Text>
                </Pressable>
              )}
              {spouses.map((sp) => {
                const pInfo = member.partnerships?.find((p) => p.partnerId === sp.id);
                return (
                  <Pressable key={sp.id} style={styles.chip} onPress={() => onSelectMember(sp.id)}>
                    <Text style={styles.chipText}>
                      {pInfo?.relationshipType || 'Spouse'}: {sp.name}
                    </Text>
                  </Pressable>
                );
              })}
              {children.map((c) => (
                <Pressable key={c.id} style={styles.chip} onPress={() => onSelectMember(c.id)}>
                  <Text style={styles.chipText}>Child: {c.name}</Text>
                </Pressable>
              ))}
            </View>

            {places.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>SAVED PLACES ({places.length})</Text>
                <View style={styles.detailCard}>
                  {places.map((p) => (
                    <Text key={p.placeId} style={styles.infoLine}>
                      📍 {p.placeLabel}: {p.latitude.toFixed(4)}, {p.longitude.toFixed(4)} {p.notes ? `(${p.notes})` : ''}
                    </Text>
                  ))}
                </View>
              </>
            )}

            {invitation?.referNo && (
              <View style={styles.inviteCard}>
                <Text style={styles.sectionLabel}>REFERRAL INVITE</Text>
                <Text style={styles.infoLine}>
                  ReferNo: {invitation.referNo} · {invitation.status}
                </Text>
                <Pressable
                  style={styles.smallBtn}
                  onPress={() =>
                    void Share.share({
                      message: `Join our Vanshavali family tree using ReferNo: ${invitation.referNo}\n${getApiBaseUrl()}/register?referno=${encodeURIComponent(invitation.referNo)}`,
                    })
                  }
                >
                  <Text style={styles.smallBtnText}>Share Invite Link</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.approvalRow}>
              <Text style={styles.infoLine}>Community Validations: {approvals.length}</Text>
              <Pressable style={styles.smallBtn} onPress={() => void handleToggleApprove()} disabled={approving}>
                <Text style={styles.smallBtnText}>
                  {approving ? '…' : alreadyApprovedByMe ? '✓ Validated (Undo)' : '✓ Validate Profile'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.attachHeader}>
              <Text style={styles.sectionLabel}>{t('attachmentsTitle').toUpperCase()} ({attachments.length})</Text>
              {canEdit && (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable style={styles.smallBtn} onPress={() => void handlePickPhotoAttachment()} disabled={uploading}>
                    <Text style={styles.smallBtnText}>{uploading ? '…' : '+ Photo'}</Text>
                  </Pressable>
                  <Pressable style={styles.smallBtn} onPress={() => void handlePickDocAttachment()} disabled={uploading}>
                    <Text style={styles.smallBtnText}>+ Doc</Text>
                  </Pressable>
                </View>
              )}
            </View>

            {loadingAtts ? (
              <ActivityIndicator color={COLORS.navy} />
            ) : attachments.length === 0 ? (
              <Text style={styles.mutedLine}>No uploaded photos or documents yet.</Text>
            ) : (
              attachments.map((att) => (
                <View key={att.attachmentId} style={styles.attRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.attTitle}>{att.title}</Text>
                    <Text style={styles.mutedLine}>{att.category} · {Math.max(1, Math.round(att.sizeBytes / 1024))} KB</Text>
                  </View>
                  {canEdit && (
                    <Pressable
                      onPress={() =>
                        void deleteMemberAttachment(treeId, member.id, att.attachmentId).then(() =>
                          setAttachments((prev) => prev.filter((x) => x.attachmentId !== att.attachmentId)),
                        )
                      }
                    >
                      <Text style={{ color: COLORS.danger, fontWeight: '700', fontSize: 12 }}>Delete</Text>
                    </Pressable>
                  )}
                </View>
              ))
            )}
          </ScrollView>

          {(canEdit || canDelete) && (
            <View style={styles.footer}>
              {canEdit && (
                <Pressable style={styles.editBtn} onPress={() => onEdit(member)}>
                  <Text style={styles.editBtnText}>Edit Member</Text>
                </Pressable>
              )}
              {canDelete && (
                <Pressable style={styles.deleteBtn} onPress={() => onDelete(member)}>
                  <Text style={styles.deleteBtnText}>Delete</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,34,61,0.5)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: COLORS.bgCream, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  header: { backgroundColor: COLORS.navy, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: COLORS.gold, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: COLORS.navy, fontWeight: '800', fontSize: 16 },
  title: { color: '#fff', fontSize: 18, fontWeight: '800' },
  subtitle: { color: '#E2E8F0', fontSize: 13, marginTop: 2 },
  closeBtn: { padding: 8 },
  closeText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  body: { padding: 18, gap: 10 },
  sectionLabel: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginTop: 6 },
  detailCard: { backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: COLORS.border, gap: 4 },
  memorialCard: { backgroundColor: COLORS.deceasedBg, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#FDE68A', gap: 4 },
  infoLine: { color: COLORS.navy, fontSize: 13.5, lineHeight: 19 },
  quote: { color: COLORS.deceased, fontStyle: 'italic', marginTop: 4, fontSize: 13 },
  notes: { color: COLORS.textMuted, fontSize: 13, marginTop: 6 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: COLORS.bgGoldPill, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  chipText: { color: COLORS.navy, fontSize: 12.5, fontWeight: '700' },
  inviteCard: { backgroundColor: COLORS.bgSoft, borderRadius: 14, padding: 12, gap: 8 },
  approvalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  attachHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  smallBtn: { backgroundColor: COLORS.navy, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' },
  smallBtnText: { color: COLORS.gold, fontSize: 12, fontWeight: '800' },
  attRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  attTitle: { color: COLORS.navy, fontSize: 13.5, fontWeight: '700' },
  mutedLine: { color: COLORS.textMuted, fontSize: 12 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  editBtn: { flex: 1, backgroundColor: COLORS.gold, borderRadius: 999, paddingVertical: 13, alignItems: 'center' },
  editBtnText: { color: COLORS.navy, fontWeight: '800', fontSize: 14 },
  deleteBtn: { backgroundColor: COLORS.dangerBg, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 13, alignItems: 'center' },
  deleteBtnText: { color: COLORS.danger, fontWeight: '800', fontSize: 14 },
});
