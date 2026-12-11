import { AppIcon, IconLabel } from './AppIcon';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  calcAgeYears,
  formatDate,
  getById,
  getChildren,
  getInitials,
  getRelationship,
  getSiblings,
  isDeceased,
  yearsSince,
} from '../engine/treeEngine';
import { useLanguage } from '../i18n/translations';
import {
  approveMember,
  deleteMemberAttachment,
  getApiBaseUrl,
  getAttachmentUrl,
  getAuthHeaders,
  listAttachments,
  revokeMemberApproval,
  sendMemberInviteEmail,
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
  canApproveOther?: boolean;
  canSetDefaultRoot?: boolean;
  isDefaultRoot?: boolean;
  invitation?: MemberInvitationInfo | null;
  places?: MemberPlaceInfo[];
  approvals?: MemberApprovalInfo[];
  onClose: () => void;
  onSelectMember: (id: string) => void;
  onSetFocal?: (id: string) => void;
  onSwitchTree?: (id: string) => void;
  onSetDefaultRoot?: (id: string) => void;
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
  canApproveOther = true,
  canSetDefaultRoot = false,
  isDefaultRoot = false,
  invitation,
  places = [],
  approvals = [],
  onClose,
  onSelectMember,
  onSetFocal,
  onSwitchTree,
  onSetDefaultRoot,
  onEdit,
  onDelete,
  onApprovalsChanged,
}: MemberDetailSheetProps) {
  const { t, tRelation } = useLanguage();
  const [attachments, setAttachments] = useState<MemberAttachmentInfo[]>([]);
  const [loadingAtts, setLoadingAtts] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [validationNote, setValidationNote] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const authHeaders = useMemo(() => getAuthHeaders(), []);

  useEffect(() => {
    if (!visible || !member || !treeId) return;
    setPhotoFailed(false);
    setEmailStatus(null);
    const mine = approvals.find((a) => a.approvedByUserId === currentUserId);
    setValidationNote(mine?.validationNote ?? '');
    setLoadingAtts(true);
    void listAttachments(treeId, member.id)
      .then(setAttachments)
      .catch(() => setAttachments([]))
      .finally(() => setLoadingAtts(false));
  }, [visible, treeId, member, approvals, currentUserId]);

  if (!member) return null;

  const deceased = isDeceased(member);
  const age = calcAgeYears(member.dob, deceased ? member.dod : null);
  const focal = getById(members, focalId);
  const rel = getRelationship(members, focalId, member.id);
  const father = getById(members, member.fid);
  const mother = getById(members, member.mid);
  const siblings = getSiblings(members, member);
  const spouses = member.pids.map((id) => getById(members, id)).filter((x): x is FamilyMember => Boolean(x));
  const children = getChildren(members, member.id);
  const hasParents = Boolean((member.fid && getById(members, member.fid)) || (member.mid && getById(members, member.mid)));
  const alreadyApprovedByMe = approvals.some((a) => a.approvedByUserId === currentUserId);

  const registerUrl = invitation?.referNo
    ? `${getApiBaseUrl()}/register?referno=${encodeURIComponent(invitation.referNo.trim().toUpperCase())}${
        invitation.email ? `&email=${encodeURIComponent(invitation.email)}` : ''
      }`
    : '';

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
        await approveMember(treeId, member.id, validationNote.trim() || undefined);
      }
      onApprovalsChanged();
    } catch (err) {
      Alert.alert('Validation update', err instanceof Error ? err.message : 'Could not update validation.');
    } finally {
      setApproving(false);
    }
  }

  async function handleSendEmailInvite() {
    if (!member || !invitation?.referNo || sendingEmail) return;
    setSendingEmail(true);
    setEmailStatus(null);
    try {
      const updated = await sendMemberInviteEmail(treeId, member.id, {
        email: invitation.email || member.email || undefined,
        referNo: invitation.referNo,
      });
      setEmailStatus(
        updated.emailStatusMessage ||
          (updated.emailSent ? `Notification sent to ${updated.email || invitation.email}.` : 'Could not send email.'),
      );
    } catch (err) {
      setEmailStatus(err instanceof Error ? err.message : 'Failed to send invite email.');
    } finally {
      setSendingEmail(false);
    }
  }

  const inviteMessage = invitation?.referNo
    ? [
        'Hi! I’m inviting you to join our family tree on *Vanshavali*. Here’s how to get started.',
        '',
        '*1. Create your account*',
        `Open your invitation and fill in the registration form. Enter an email address you can access and choose a password. If the form asks for a referral code, use *${invitation.referNo.trim().toUpperCase()}*. Verify your email if prompted.`,
        '',
        registerUrl,
        '',
        '*2. Sign in and open our tree*',
        'Sign in with the email and password you just set. Tap *Family Tree* in the menu and select our family tree if you see more than one.',
        '',
        '*3. Add relatives and link them*',
        'Search for the relative first to see if they’re already in the tree. If they’re new, tap *Add Member*, enter their name and any details you know, and use the relationship fields to connect them to the right person. For example, when adding a child, select their existing parent in the child’s record. Tap *Save Member* and check that they appear on the correct branch.',
        '',
        'If you get stuck, reply here and I’ll help. Please keep your password private.',
      ].join('\n')
    : '';

  function openWhatsAppInvite() {
    if (!member || !invitation?.referNo) return;
    const digits = (member.phone ?? '').trim().startsWith('+') ? member.phone.replace(/\D/g, '') : '';
    const base = digits.length >= 10 ? `https://wa.me/${digits}` : 'https://wa.me/';
    void Linking.openURL(`${base}?text=${encodeURIComponent(inviteMessage)}`);
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={[styles.header, deceased && { backgroundColor: '#B45309' }]}>
            <View style={styles.avatar}>
              {member.img && !photoFailed ? (
                <Image
                  source={{ uri: member.img, headers: authHeaders }}
                  style={styles.avatarImg}
                  onError={() => setPhotoFailed(true)}
                />
              ) : (
                <Text style={styles.avatarText}>{getInitials(member.name)}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={styles.title}>{deceased ? `Late ${member.name}` : member.name}</Text>
                {isDefaultRoot && (
                  <View style={styles.rootBadge}>
                    <IconLabel icon="star" size={13} textStyle={styles.rootBadgeText}>Root</IconLabel>
                  </View>
                )}
              </View>
              <Text style={styles.subtitle}>
                {member.id === focalId
                  ? 'Current perspective (Me)'
                  : focal
                    ? `${tRelation(rel.label)} of ${focal.name}`
                    : tRelation(rel.label)}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close member details">
              <AppIcon name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {/* Quick action pills matching Web MemberDetailsDrawer */}
            <View style={styles.quickActions}>
              {onSetFocal && member.id !== focalId && (
                <Pressable style={styles.quickBtn} onPress={() => onSetFocal(member.id)}>
                  <IconLabel icon="compass" size={15} textStyle={styles.quickBtnText}>Set as “Me”</IconLabel>
                </Pressable>
              )}
              {onSwitchTree && hasParents && (
                <Pressable
                  style={styles.quickBtn}
                  onPress={() => {
                    onClose();
                    onSwitchTree(member.id);
                  }}
                >
                  <IconLabel icon="branch" size={15} textStyle={styles.quickBtnText}>View Parental Lineage</IconLabel>
                </Pressable>
              )}
              {onSetDefaultRoot && canSetDefaultRoot && !isDefaultRoot && (
                <Pressable style={styles.quickBtn} onPress={() => onSetDefaultRoot(member.id)}>
                  <IconLabel icon="star" size={15} textStyle={styles.quickBtnText}>Set Default Root</IconLabel>
                </Pressable>
              )}
            </View>

            {deceased && (
              <View style={styles.memorialCard}>
                <IconLabel icon="sparkles" size={15} textStyle={styles.sectionLabel}>MEMORIAL DETAILS</IconLabel>
                <Text style={styles.infoLine}>
                  Passing Date: {formatDate(member.dod)}
                  {member.dod ? ` (${yearsSince(member.dod)})` : ''}
                  {age !== null ? ` · Lived ${age} yrs` : ''}
                </Text>
                {member.passingPlace ? <Text style={styles.infoLine}>Passing Place: {member.passingPlace}</Text> : null}
                {member.restingPlace ? <Text style={styles.infoLine}>Resting Place: {member.restingPlace}</Text> : null}
                {member.causeOfDeath ? <Text style={styles.infoLine}>Cause: {member.causeOfDeath}</Text> : null}
                {member.tribute ? <Text style={styles.quote}>“{member.tribute}”</Text> : null}
              </View>
            )}

            <Text style={styles.sectionLabel}>PERSONAL DETAILS</Text>
            <View style={styles.detailCard}>
              <Text style={styles.infoLine}>
                Birth Date: {formatDate(member.dob)}
                {!deceased && age !== null ? ` · ${age} yrs` : ''}
              </Text>
              {member.occupation ? <Text style={styles.infoLine}>Occupation: {member.occupation}</Text> : null}
              {member.bloodGroup ? <Text style={styles.infoLine}>Blood Group: {member.bloodGroup}</Text> : null}
              {member.birthplace ? <Text style={styles.infoLine}>Birthplace: {member.birthplace}</Text> : null}
              {member.city ? <Text style={styles.infoLine}>City: {member.city}</Text> : null}

              {(member.phone || member.email) && (
                <View style={styles.contactRow}>
                  {member.phone ? (
                    <Pressable
                      style={styles.contactPill}
                      onPress={() => void Linking.openURL(`tel:${member.phone}`)}
                    >
                      <IconLabel icon="phone" size={15} textStyle={styles.contactText}>{member.phone}</IconLabel>
                    </Pressable>
                  ) : null}
                  {member.email ? (
                    <Pressable
                      style={styles.contactPill}
                      onPress={() => void Linking.openURL(`mailto:${member.email}`)}
                    >
                      <IconLabel icon="mail" size={15} textStyle={styles.contactText}>{member.email}</IconLabel>
                    </Pressable>
                  ) : null}
                </View>
              )}

              {member.notes ? <Text style={styles.notes}>{member.notes}</Text> : null}
            </View>

            {rel.steps.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>RELATIONSHIP PATH</Text>
                <View style={styles.detailCard}>
                  {rel.steps.map((s, idx) => (
                    <View key={`${s.fromName}-${idx}`} style={styles.relationshipStep}>
                      <Text style={styles.infoLine}>{s.fromName}</Text>
                      <AppIcon name="arrowRight" size={14} color={COLORS.textMuted} />
                      <Text style={styles.infoLine}>{s.relation}</Text>
                      <AppIcon name="arrowRight" size={14} color={COLORS.textMuted} />
                      <Text style={styles.infoLine}>{s.toName}</Text>
                    </View>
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
                const dateMeta = pInfo?.startDate ? ` (${pInfo.startDate.slice(0, 4)})` : '';
                return (
                  <Pressable key={sp.id} style={styles.chip} onPress={() => onSelectMember(sp.id)}>
                    <Text style={styles.chipText}>
                      {pInfo?.relationshipType || 'Spouse'}: {sp.name}
                      {dateMeta}
                    </Text>
                  </Pressable>
                );
              })}
              {siblings.map((sib) => (
                <Pressable key={sib.id} style={styles.chip} onPress={() => onSelectMember(sib.id)}>
                  <Text style={styles.chipText}>
                    {sib.gender === 'female' ? 'Sister' : sib.gender === 'male' ? 'Brother' : 'Sibling'}: {sib.name}
                  </Text>
                </Pressable>
              ))}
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
                    <View key={p.placeId} style={styles.placeRow}>
                      <View style={{ flex: 1 }}>
                        <IconLabel icon="pin" size={15} textStyle={styles.infoLine}>
                          {p.placeLabel}: {p.latitude.toFixed(4)}, {p.longitude.toFixed(4)}
                        </IconLabel>
                        {p.notes ? <Text style={styles.mutedLine}>{p.notes}</Text> : null}
                      </View>
                      <Pressable
                        style={styles.mapBtn}
                        onPress={() => void Linking.openURL(`https://maps.google.com/?q=${p.latitude},${p.longitude}`)}
                      >
                        <IconLabel icon="arrowUpRight" size={14} textStyle={styles.mapBtnText}>Maps</IconLabel>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </>
            )}

            {invitation?.referNo && (
              <View style={styles.inviteCard}>
                <Text style={styles.sectionLabel}>REFERRAL INVITE</Text>
                <Text style={styles.infoLine}>
                  ReferNo: <Text style={{ fontWeight: '800' }}>{invitation.referNo}</Text> · {invitation.status}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Pressable
                    style={styles.smallBtn}
                    onPress={() =>
                      void Share.share({
                        message: inviteMessage,
                      })
                    }
                  >
                    <Text style={styles.smallBtnText}>Share / Copy Invite</Text>
                  </Pressable>
                  <Pressable style={styles.waBtn} onPress={openWhatsAppInvite}>
                    <Text style={styles.waBtnText}>WhatsApp</Text>
                  </Pressable>
                  {canEdit && (
                    <Pressable
                      style={styles.goldBtn}
                      disabled={sendingEmail}
                      onPress={() => void handleSendEmailInvite()}
                    >
                      <Text style={styles.goldBtnText}>{sendingEmail ? 'Sending…' : 'Send Email'}</Text>
                    </Pressable>
                  )}
                </View>
                {emailStatus ? <Text style={styles.mutedLine}>{emailStatus}</Text> : null}
              </View>
            )}

            <View style={styles.detailCard}>
              <View style={styles.approvalHeader}>
                <Text style={styles.sectionLabel}>COMMUNITY VALIDATIONS ({approvals.length})</Text>
                {canApproveOther && (
                  <Pressable style={styles.smallBtn} onPress={() => void handleToggleApprove()} disabled={approving}>
                    <IconLabel icon={alreadyApprovedByMe ? 'undo' : 'check'} size={14} textStyle={styles.smallBtnText}>
                      {approving ? '…' : alreadyApprovedByMe ? 'Validated (Undo)' : 'Validate'}
                    </IconLabel>
                  </Pressable>
                )}
              </View>
              {canApproveOther && !alreadyApprovedByMe && (
                <TextInput
                  style={styles.noteInput}
                  value={validationNote}
                  onChangeText={setValidationNote}
                  placeholder="Optional validation note..."
                  placeholderTextColor="#94A3B8"
                />
              )}
              {approvals.map((ap) => (
                <IconLabel key={ap.approvalId} icon="check" size={14} textStyle={styles.mutedLine}>
                  {ap.approverName || ap.approvedByName || ap.approverUsername || ap.approvedByUsername}
                  {ap.validationNote ? ` — “${ap.validationNote}”` : ''}
                </IconLabel>
              ))}
            </View>

            <View style={styles.attachHeader}>
              <Text style={styles.sectionLabel}>{t('attachmentsTitle').toUpperCase()} ({attachments.length})</Text>
              {canEdit && (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable style={styles.smallBtn} onPress={() => void handlePickPhotoAttachment()} disabled={uploading}>
                    <IconLabel icon="camera" size={14} textStyle={styles.smallBtnText}>{uploading ? '…' : 'Photo'}</IconLabel>
                  </Pressable>
                  <Pressable style={styles.smallBtn} onPress={() => void handlePickDocAttachment()} disabled={uploading}>
                    <IconLabel icon="plus" size={14} textStyle={styles.smallBtnText}>Doc</IconLabel>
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
                  <Pressable
                    style={{ flex: 1 }}
                    onPress={() => void Linking.openURL(getAttachmentUrl(treeId, member.id, att.attachmentId))}
                  >
                    <Text style={styles.attTitle}>{att.title}</Text>
                    <Text style={styles.mutedLine}>
                      {att.category} · {Math.max(1, Math.round(att.sizeBytes / 1024))} KB · Tap to open
                    </Text>
                  </Pressable>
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
  relationshipStep: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    backgroundColor: COLORS.bgCream,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  header: { backgroundColor: COLORS.navy, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.gold,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { color: COLORS.navy, fontWeight: '800', fontSize: 16 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  rootBadge: { backgroundColor: COLORS.gold, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 },
  rootBadgeText: { color: COLORS.navy, fontSize: 10.5, fontWeight: '800' },
  subtitle: { color: '#E2E8F0', fontSize: 13, marginTop: 2 },
  closeBtn: { padding: 8 },
  body: { padding: 18, gap: 10 },
  quickActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickBtnText: { color: '#1D4ED8', fontSize: 12, fontWeight: '800' },
  sectionLabel: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  detailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  memorialCard: {
    backgroundColor: COLORS.deceasedBg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 4,
  },
  infoLine: { color: COLORS.navy, fontSize: 13.5, lineHeight: 19 },
  quote: { color: COLORS.deceased, fontStyle: 'italic', marginTop: 4, fontSize: 13 },
  notes: { color: COLORS.textMuted, fontSize: 13, marginTop: 4 },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  contactPill: {
    backgroundColor: '#F1F5F9',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  contactText: { color: '#0369A1', fontSize: 12, fontWeight: '700' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: COLORS.bgGoldPill, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  chipText: { color: COLORS.navy, fontSize: 12.5, fontWeight: '700' },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mapBtn: { backgroundColor: '#EFF6FF', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 },
  mapBtnText: { color: '#0369A1', fontSize: 11.5, fontWeight: '800' },
  inviteCard: { backgroundColor: COLORS.bgSoft, borderRadius: 14, padding: 12, gap: 8 },
  smallBtn: { backgroundColor: COLORS.navy, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' },
  smallBtnText: { color: COLORS.gold, fontSize: 12, fontWeight: '800' },
  waBtn: { backgroundColor: '#DCFCE7', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6 },
  waBtnText: { color: '#15803D', fontSize: 12, fontWeight: '800' },
  goldBtn: { backgroundColor: COLORS.gold, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6 },
  goldBtnText: { color: COLORS.navy, fontSize: 12, fontWeight: '800' },
  approvalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  noteInput: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12.5,
    color: COLORS.navy,
  },
  attachHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  attRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  attTitle: { color: COLORS.navy, fontSize: 13.5, fontWeight: '700' },
  mutedLine: { color: COLORS.textMuted, fontSize: 12 },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#FFFFFF',
  },
  editBtn: { flex: 1, backgroundColor: COLORS.gold, borderRadius: 999, paddingVertical: 13, alignItems: 'center' },
  editBtnText: { color: COLORS.navy, fontWeight: '800', fontSize: 14 },
  deleteBtn: { backgroundColor: COLORS.dangerBg, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 13, alignItems: 'center' },
  deleteBtnText: { color: COLORS.danger, fontWeight: '800', fontSize: 14 },
});
