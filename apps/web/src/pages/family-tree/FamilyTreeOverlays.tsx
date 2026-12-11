import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Icon } from '../../components/Icons';
import { MemberCard } from '../../components/MemberCard';
import { useLanguage } from '../../i18n/translations';
import type { DashboardTree } from '../dashboardData';
import {
  buildInviteRegisterUrl,
  buildMemberInviteMessage,
  buildWhatsAppInviteUrl,
  deleteMemberAttachment,
  fetchMemberAttachments,
  getAttachmentDownloadUrl,
  uploadMemberAttachment,
} from './familyTreeApi';
import type {
  DeletedTreeMember,
  MemberApprovalInfo,
  MemberAttachmentItem,
  MemberInvitationInfo,
  MemberLocationInfo,
  MemberPlaceInfo,
  ProfileScope,
  TreeMemorialItem,
  TreeMutationInput,
} from './familyTreeApi';
import { parseGedcomToImportMembers } from './treeExport';
import {
  avatarDataUri,
  calcAgeYears,
  formatDate,
  formatLifespanCompact,
  getById,
  getChildren,
  getRelationship,
  getSiblings,
  hasHiddenParents,
  isDeceased,
  yearsSince,
} from './treeEngine';
import type { FamilyMember, Gender, LifeStatus, NodePosition, PartnershipType } from './types';

function AvatarImage({ img, gender, deceased }: { img?: string; gender: Gender; deceased: boolean }) {
  const fallback = avatarDataUri(gender, deceased);
  return (
    <img
      src={img || fallback}
      alt=""
      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      onError={(event) => {
        if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
      }}
    />
  );
}

export type InviteShareActionsProps = {
  referNo: string;
  memberName: string;
  email?: string | null;
  phone?: string | null;
  canSendEmail?: boolean;
  onSendEmail?: () => Promise<MemberInvitationInfo | null>;
};

export function InviteShareActions({
  referNo,
  memberName,
  email,
  phone,
  canSendEmail = true,
  onSendEmail,
}: InviteShareActionsProps) {
  const [copiedKind, setCopiedKind] = useState<'refer' | 'link' | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ sent: boolean; text: string } | null>(null);

  useEffect(() => {
    setCopiedKind(null);
    setEmailFeedback(null);
  }, [referNo, email]);

  const cleanReferNo = referNo.trim().toUpperCase();
  if (!cleanReferNo) return null;

  const inviteUrl = buildInviteRegisterUrl(cleanReferNo, email);
  const inviteMessage = buildMemberInviteMessage(cleanReferNo, inviteUrl);
  const whatsappUrl = buildWhatsAppInviteUrl(memberName, cleanReferNo, inviteUrl, phone);

  function copyValue(text: string, kind: 'refer' | 'link') {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 2000);
    });
  }

  async function handleEmailClick() {
    if (!onSendEmail || sendingEmail) return;
    setSendingEmail(true);
    setEmailFeedback(null);
    try {
      const updated = await onSendEmail();
      if (updated) {
        setEmailFeedback({
          sent: Boolean(updated.emailSent),
          text: updated.emailStatusMessage || (updated.emailSent ? `Notification sent to ${updated.email}.` : 'Could not send email.'),
        });
      }
    } catch (error) {
      setEmailFeedback({
        sent: false,
        text: error instanceof Error ? error.message : 'Failed to send email notification.',
      });
    } finally {
      setSendingEmail(false);
    }
  }

  return (
    <div className="ft-invite-actions-wrap">
      <div className="ft-invite-actions">
        <button className="ft-btn" type="button" onClick={() => copyValue(cleanReferNo, 'refer')}>
          <Icon name={copiedKind === 'refer' ? 'check' : 'copy'} size={15} /> {copiedKind === 'refer' ? 'ReferNo Copied' : 'Copy ReferNo'}
        </button>
        <button className="ft-btn" type="button" onClick={() => copyValue(inviteMessage, 'link')}>
          <Icon name={copiedKind === 'link' ? 'check' : 'link'} size={15} /> {copiedKind === 'link' ? 'Invite Copied' : 'Copy Invite'}
        </button>
        <a
          className="ft-btn ft-btn-whatsapp"
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="phone" size={15} /> Send via WhatsApp
        </a>
        {canSendEmail && onSendEmail && (
          <button
            className="ft-btn ft-btn-gold"
            type="button"
            disabled={sendingEmail}
            onClick={() => void handleEmailClick()}
          >
            <Icon name="mail" size={15} /> {sendingEmail ? 'Sending Email…' : 'Send Email Notification'}
          </button>
        )}
      </div>
      {emailFeedback && (
        <div className={`ft-invite-feedback ${emailFeedback.sent ? 'is-ok' : 'is-warn'}`}>
          <span>{emailFeedback.text}</span>
          {!emailFeedback.sent && emailFeedback.text.includes('Dashboard') && (
            <a className="ft-map-link" href="/dashboard#dashboard-email">
              Configure Gmail Sender <Icon name="arrowRight" size={14} />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export type MemberSaveExtras = {
  profileScope: ProfileScope;
  referNo: string;
  shouldSaveInvite: boolean;
  places: Array<{
    placeLabel: string;
    latitude: number;
    longitude: number;
    notes: string | null;
  }>;
  shouldSavePlaces: boolean;
  pendingPhotoDataUrl: string | null;
};

type MemberDetailsDrawerProps = {
  treeId: number | null;
  member: FamilyMember | null;
  members: readonly FamilyMember[];
  positions: Record<string, NodePosition>;
  focalId: string;
  invitation: MemberInvitationInfo | null;
  location: MemberLocationInfo | null;
  places: readonly MemberPlaceInfo[];
  approvals: readonly MemberApprovalInfo[];
  currentUserId: number;
  isDefaultRoot: boolean;
  canEdit: boolean;
  canApproveOther: boolean;
  canSetDefaultRoot?: boolean;
  isAdmin: boolean;
  saving?: boolean;
  onClose: () => void;
  onJumpToMember: (id: string) => void;
  onSwitchTree: (id: string) => void;
  onSetFocal: (id: string) => void;
  onSetDefaultRoot: (id: string) => void;
  onEdit: (member: FamilyMember) => void;
  onDelete: (member: FamilyMember, permanent?: boolean) => void;
  onApproveMember?: (memberId: string, validationNote?: string | null) => Promise<void>;
  onRevokeApproval?: (memberId: string) => Promise<void>;
  onSendInviteEmail?: (memberId: string, email?: string | null, referNo?: string | null) => Promise<MemberInvitationInfo | null>;
};

function formatCoordPair(lat: number | null | undefined, lng: number | null | undefined): string {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return '—';
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function MemberDetailsDrawer({
  treeId,
  member,
  members,
  positions,
  focalId,
  invitation,
  location,
  places,
  approvals,
  currentUserId,
  isDefaultRoot,
  canEdit,
  canApproveOther,
  canSetDefaultRoot = canEdit,
  isAdmin,
  saving = false,
  onClose,
  onJumpToMember,
  onSwitchTree,
  onSetFocal,
  onSetDefaultRoot,
  onEdit,
  onDelete,
  onApproveMember,
  onRevokeApproval,
  onSendInviteEmail,
}: MemberDetailsDrawerProps) {
  const { t, tRelation } = useLanguage();
  const myApproval = member ? approvals.find((a) => a.approvedByUserId === currentUserId) ?? null : null;
  const [validationNote, setValidationNote] = useState(myApproval?.validationNote ?? '');
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<MemberAttachmentItem[]>([]);
  const [loadingAttachments, setLoadingAttachments] = useState(false);
  const [attFormOpen, setAttFormOpen] = useState(false);
  const [attFile, setAttFile] = useState<File | null>(null);
  const [attTitle, setAttTitle] = useState('');
  const [attCategory, setAttCategory] = useState<'Photo' | 'Document' | 'Certificate' | 'Story'>('Photo');
  const [attNotes, setAttNotes] = useState('');
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);

  useEffect(() => {
    setValidationNote(myApproval?.validationNote ?? '');
    setApprovalError(null);
    setAttFormOpen(false);
    setAttError(null);
    setAttFile(null);
    setAttTitle('');
    setAttNotes('');
  }, [member?.id, myApproval?.validationNote]);

  useEffect(() => {
    if (!treeId || !member?.id) {
      setAttachments([]);
      return;
    }
    const controller = new AbortController();
    setLoadingAttachments(true);
    void fetchMemberAttachments(treeId, member.id, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setAttachments(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAttachments([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingAttachments(false);
      });
    return () => controller.abort();
  }, [treeId, member?.id]);

  if (!member) {
    return <aside className="ft-drawer" aria-hidden="true" />;
  }

  const deceased = isDeceased(member);
  const focal = getById(members, focalId);
  const rel = getRelationship(members, focalId, member.id);
  const livedAge = calcAgeYears(member.dob, deceased ? member.dod : null);
  const showSwitchTree = hasHiddenParents(members, positions, member);

  const relChips: Array<{ tag: string; person: FamilyMember }> = [];
  const father = getById(members, member.fid);
  const mother = getById(members, member.mid);
  if (father) relChips.push({ tag: 'Father', person: father });
  if (mother) relChips.push({ tag: 'Mother', person: mother });
  for (const sid of member.pids) {
    const sp = getById(members, sid);
    if (sp) {
      const pInfo = member.partnerships?.find((p) => p.partnerId === sid);
      const baseTag = sp.gender === 'female' ? 'Wife' : sp.gender === 'male' ? 'Husband' : 'Spouse';
      const statusSuffix =
        pInfo?.relationshipType && pInfo.relationshipType !== 'Married'
          ? ` (${pInfo.relationshipType})`
          : '';
      const dateSuffix = pInfo?.startDate ? ` · ${pInfo.startDate.slice(0, 4)}` : '';
      relChips.push({
        tag: `${baseTag}${statusSuffix}${dateSuffix}`,
        person: sp,
      });
    }
  }
  for (const sib of getSiblings(members, member)) {
    relChips.push({
      tag: sib.gender === 'female' ? 'Sister' : sib.gender === 'male' ? 'Brother' : 'Sibling',
      person: sib,
    });
  }
  for (const child of getChildren(members, member.id)) {
    relChips.push({
      tag: child.gender === 'female' ? 'Daughter' : child.gender === 'male' ? 'Son' : 'Child',
      person: child,
    });
  }

  return (
    <aside className="ft-drawer open" aria-label="Member details">
      <div className={`ft-drawer-header ${deceased ? 'deceased' : member.gender || 'other'}`}>
        <MemberCard
          id={member.id}
          idPrefix="FT-"
          displayName={member.name}
          subtitle={member.id === focalId ? 'Current perspective (Me)' : focal ? `${rel.label} of ${focal.name}` : rel.label}
          location={member.city}
          status={deceased ? 'In loving memory' : 'Living'}
          photoUrl={member.img}
        />
        <button className="ft-drawer-close" type="button" onClick={onClose} aria-label="Close details">
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="ft-drawer-body">
        {showSwitchTree && (
          <button
            className={`ft-btn ${deceased ? 'ft-btn-gold' : 'ft-btn-primary'}`}
            type="button"
            style={{ width: '100%', marginBottom: 10 }}
            onClick={() => onSwitchTree(member.id)}
          >
            <Icon name="sprout" size={16} /> View {member.name}&apos;s Parental Family Tree
          </button>
        )}

        {deceased && (
          <div className="ft-memorial-card">
            <div className="ft-memorial-card-title"><Icon name="sparkles" size={16} /> Memorial &amp; Passing Details</div>
            <div className="ft-memorial-grid">
              <div className="ft-memorial-item">
                <div className="ft-memorial-label">Date of Passing</div>
                <div className="ft-memorial-value">{formatDate(member.dod)}</div>
              </div>
              <div className="ft-memorial-item">
                <div className="ft-memorial-label">Age at Passing</div>
                <div className="ft-memorial-value">{livedAge !== null ? `${livedAge} years` : '—'}</div>
              </div>
              <div className="ft-memorial-item">
                <div className="ft-memorial-label">Passed Away</div>
                <div className="ft-memorial-value">{member.dod ? yearsSince(member.dod) : '—'}</div>
              </div>
              <div className="ft-memorial-item">
                <div className="ft-memorial-label">Cause of Passing</div>
                <div className="ft-memorial-value">{member.causeOfDeath || '—'}</div>
              </div>
              <div className="ft-memorial-item full">
                <div className="ft-memorial-label">Place of Passing</div>
                <div className="ft-memorial-value">{member.passingPlace || '—'}</div>
              </div>
              <div className="ft-memorial-item full">
                <div className="ft-memorial-label">Resting / Memorial Place</div>
                <div className="ft-memorial-value">{member.restingPlace || '—'}</div>
              </div>
            </div>
            {member.tribute && <blockquote className="ft-tribute-quote">“{member.tribute}”</blockquote>}
          </div>
        )}

        <div className="ft-section-title">Relationship Path</div>
        <div className="ft-detail-item full">
          <div className="ft-detail-label">Relation to {focal ? focal.name : 'Selected'}</div>
          <div
            className="ft-detail-value"
            style={{ color: deceased ? '#b45309' : member.gender === 'female' ? '#be185d' : '#0284c7' }}
          >
            {tRelation(rel.label)}
          </div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 5, lineHeight: 1.5 }}>
            {rel.unconnectedReason ||
              (rel.steps.length === 0 ? (
                member.name
              ) : (
                rel.steps.map((step, index) => (
                  <div key={`${step.fromName}-${step.toName}-${index}`}>
                    <strong>{step.fromDeceased ? `Late ${step.fromName}` : step.fromName}</strong>
                     <Icon className="ft-relationship-arrow" name="arrowRight" size={13} /> ({step.relation}) <Icon className="ft-relationship-arrow" name="arrowRight" size={13} />
                    <strong>{step.toDeceased ? `Late ${step.toName}` : step.toName}</strong>
                  </div>
                ))
              ))}
          </div>
        </div>

        <div className="ft-section-title">Direct Family Connections</div>
        <div className="ft-rel-chips">
          {relChips.length > 0 ? (
            relChips.map((chip) => {
              const chipDeceased = isDeceased(chip.person);
              return (
                <button
                  key={`${chip.tag}-${chip.person.id}`}
                  type="button"
                  className={`ft-rel-chip${chipDeceased ? ' deceased-chip' : ''}`}
                  onClick={() => onJumpToMember(chip.person.id)}
                >
                  <span className="tag">{tRelation(chip.tag)}:</span>
                  {chipDeceased && <Icon name="sparkles" size={13} />}
                  {chip.person.name}
                </button>
              );
            })
          ) : (
            <span style={{ fontSize: 13, color: '#64748b' }}>No direct links yet.</span>
          )}
        </div>

        <div className="ft-section-title">Personal Details</div>
        <div className="ft-detail-grid">
          <div className="ft-detail-item">
            <div className="ft-detail-label">Date of Birth</div>
            <div className="ft-detail-value">{formatDate(member.dob)}</div>
          </div>
          <div className="ft-detail-item">
            <div className="ft-detail-label">{deceased ? 'Lifespan' : 'Current Age'}</div>
            <div className="ft-detail-value">
              {deceased ? formatLifespanCompact(member) : livedAge !== null ? `${livedAge} yrs` : '—'}
            </div>
          </div>
          <div className="ft-detail-item">
            <div className="ft-detail-label">Gender</div>
            <div className="ft-detail-value" style={{ textTransform: 'capitalize' }}>
              {member.gender || '—'}
            </div>
          </div>
          <div className="ft-detail-item">
            <div className="ft-detail-label">Blood Group</div>
            <div className="ft-detail-value">{member.bloodGroup || '—'}</div>
          </div>
          <div className="ft-detail-item full">
            <div className="ft-detail-label">Occupation</div>
            <div className="ft-detail-value">{member.occupation || '—'}</div>
          </div>
          <div className="ft-detail-item">
            <div className="ft-detail-label">Birthplace</div>
            <div className="ft-detail-value">{member.birthplace || '—'}</div>
          </div>
          <div className="ft-detail-item">
            <div className="ft-detail-label">{deceased ? 'Last City' : 'Current City'}</div>
            <div className="ft-detail-value">{member.city || '—'}</div>
          </div>
          {!deceased && (
            <>
              <div className="ft-detail-item">
                <div className="ft-detail-label">Phone</div>
                <div className="ft-detail-value">{member.phone || '—'}</div>
              </div>
              <div className="ft-detail-item">
                <div className="ft-detail-label">Email</div>
                <div className="ft-detail-value">
                  {member.email || invitation?.email || '—'}
                  {invitation && (
                    <div className={`ft-invite-badge ${invitation.status === 'Validated' ? 'is-valid' : 'is-pending'}`}>
                      {invitation.status === 'Validated'
                        ? 'Validated'
                        : `Pending Invite · ReferNo: ${invitation.referNo}`}
                    </div>
                  )}
                </div>
              </div>
              {invitation && invitation.status === 'Pending' && (
                <div className="ft-detail-item full">
                  <div className="ft-detail-label">Invite &amp; Referral Validation</div>
                  <div className="ft-invite-row">
                    <span>
                      Share ReferNo <strong>{invitation.referNo}</strong> so they can update their profile &amp; password at{' '}
                      <code>/register?referno={invitation.referNo}</code>
                    </span>
                    <InviteShareActions
                      referNo={invitation.referNo}
                      memberName={member.name}
                      email={invitation.email || member.email}
                      phone={member.phone}
                      canSendEmail={canEdit && Boolean(onSendInviteEmail)}
                      onSendEmail={
                        onSendInviteEmail
                          ? () => onSendInviteEmail(member.id, invitation.email || member.email, invitation.referNo)
                          : undefined
                      }
                    />
                  </div>
                </div>
              )}
            </>
          )}
          {places.length > 0 ? (
            <div className="ft-detail-item full">
              <div className="ft-detail-label">Saved Locations ({places.length})</div>
              <div className="ft-drawer-places">
                {places.map((p, index) => (
                  <div key={`${p.placeId ?? index}-${p.placeLabel}`} className="ft-drawer-place-row">
                    <div>
                      <strong>{p.placeLabel}</strong>
                      {p.notes ? <span className="ft-place-note"> · {p.notes}</span> : null}
                    </div>
                    <a
                      className="ft-map-link"
                      href={`https://www.google.com/maps?q=${p.latitude},${p.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Icon name="pin" size={14} /> {formatCoordPair(p.latitude, p.longitude)} <Icon name="arrowUpRight" size={13} />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          ) : (location &&
            (location.currentLat !== null ||
              location.residenceLat !== null ||
              location.currentLabel ||
              location.residenceLabel)) ? (
            <>
              <div className="ft-detail-item">
                <div className="ft-detail-label">Current Location (Lat, Lng)</div>
                <div className="ft-detail-value">
                  {location.currentLabel ? <div>{location.currentLabel}</div> : null}
                  {location.currentLat !== null && location.currentLng !== null ? (
                    <a
                      className="ft-map-link"
                      href={`https://www.google.com/maps?q=${location.currentLat},${location.currentLng}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Icon name="pin" size={14} /> {formatCoordPair(location.currentLat, location.currentLng)} <Icon name="arrowUpRight" size={13} />
                    </a>
                  ) : (
                    '—'
                  )}
                </div>
              </div>
              <div className="ft-detail-item">
                <div className="ft-detail-label">Residence Location (Lat, Lng)</div>
                <div className="ft-detail-value">
                  {location.residenceLabel ? <div>{location.residenceLabel}</div> : null}
                  {location.residenceLat !== null && location.residenceLng !== null ? (
                    <a
                      className="ft-map-link"
                      href={`https://www.google.com/maps?q=${location.residenceLat},${location.residenceLng}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Icon name="home" size={14} /> {formatCoordPair(location.residenceLat, location.residenceLng)} <Icon name="arrowUpRight" size={13} />
                    </a>
                  ) : (
                    '—'
                  )}
                </div>
              </div>
            </>
          ) : null}
          <div className="ft-detail-item full">
            <div className="ft-detail-label">
              Family Validations &amp; Approvals ({approvals.length})
            </div>
            {approvals.length > 0 ? (
              <div className="ft-approvals-list">
                {approvals.map((appItem) => (
                  <div key={appItem.approvalId} className="ft-approval-row">
                    <div>
                      <strong className="ft-approval-author"><Icon name="check" size={14} /> {appItem.approverName}</strong>{' '}
                      <small className="ft-approval-user">(@{appItem.approverUsername})</small>
                      {appItem.validationNote && (
                        <div className="ft-approval-note">{appItem.validationNote}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="ft-detail-value" style={{ fontWeight: 400, color: '#64748b' }}>
                No family validations yet.
              </div>
            )}

            {canApproveOther && onApproveMember && (
              <div className="ft-approval-actions">
                {!canEdit && (
                  <small className="ft-helper-text">
                    Existing member added by another user — you can give validation and approve this profile.
                  </small>
                )}
                <input
                  type="text"
                  maxLength={250}
                  className="ft-approval-input"
                  placeholder="Optional validation note (e.g., Confirmed details & relation)"
                  value={validationNote}
                  disabled={approving}
                  onChange={(e) => setValidationNote(e.target.value)}
                />
                {approvalError && <small style={{ color: '#b91c1c' }}>{approvalError}</small>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="ft-btn ft-btn-gold"
                    disabled={approving}
                    onClick={async () => {
                      setApproving(true);
                      setApprovalError(null);
                      try {
                        await onApproveMember(member.id, validationNote);
                      } catch (error) {
                        setApprovalError(error instanceof Error ? error.message : 'Could not save validation.');
                      } finally {
                        setApproving(false);
                      }
                    }}
                  >
                    <Icon name="check" size={15} /> {approving ? 'Saving…' : myApproval ? 'Update Validation' : 'Validate & Approve'}
                  </button>
                  {myApproval && onRevokeApproval && (
                    <button
                      type="button"
                      className="ft-btn"
                      disabled={approving}
                      onClick={async () => {
                        setApproving(true);
                        setApprovalError(null);
                        try {
                          await onRevokeApproval(member.id);
                        } catch (error) {
                          setApprovalError(error instanceof Error ? error.message : 'Could not withdraw validation.');
                        } finally {
                          setApproving(false);
                        }
                      }}
                    >
                      Withdraw Approval
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {treeId && <div className="ft-detail-item full">
            <div className="ft-attachments-header">
              <div className="ft-detail-label">{t('attachmentsTitle')} ({attachments.length})</div>
              {canEdit && treeId && (
                <button
                  type="button"
                  className="ft-btn"
                  style={{ padding: '4px 9px', fontSize: 11.5 }}
                  onClick={() => {
                    setAttError(null);
                    setAttFormOpen((prev) => !prev);
                  }}
                >
                  <Icon name={attFormOpen ? 'close' : 'upload'} size={15} /> {attFormOpen ? 'Cancel' : 'Upload File'}
                </button>
              )}
            </div>

            {attFormOpen && treeId && (
              <div className="ft-attachment-form">
                {attError && (
                  <p className="ft-form-error" role="alert" style={{ marginBottom: 8 }}>
                    {attError}
                  </p>
                )}
                <div className="ft-name-grid">
                  <div className="ft-form-field">
                    <label htmlFor="ft-att-category">Category</label>
                    <select
                      id="ft-att-category"
                      value={attCategory}
                      onChange={(e) => setAttCategory(e.target.value as 'Photo' | 'Document' | 'Certificate' | 'Story')}
                    >
                      <option value="Photo">Photo</option>
                      <option value="Document">Document / PDF</option>
                      <option value="Certificate">Certificate</option>
                      <option value="Story">Story / Letter</option>
                    </select>
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-att-title">Title</label>
                    <input
                      id="ft-att-title"
                      maxLength={120}
                      placeholder="e.g., Wedding Photo 1995"
                      value={attTitle}
                      onChange={(e) => setAttTitle(e.target.value)}
                    />
                  </div>
                </div>
                <div className="ft-form-field" style={{ marginTop: 6 }}>
                  <label htmlFor="ft-att-file">Choose JPG, PNG, WebP, or PDF (max 2 MB)</label>
                  <input
                    id="ft-att-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                    onChange={(e) => setAttFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <div className="ft-form-field" style={{ marginTop: 6 }}>
                  <label htmlFor="ft-att-notes">Notes (optional)</label>
                  <input
                    id="ft-att-notes"
                    maxLength={300}
                    placeholder="Caption or year…"
                    value={attNotes}
                    onChange={(e) => setAttNotes(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="ft-btn ft-btn-primary"
                  style={{ marginTop: 8 }}
                  disabled={uploadingAtt || !attFile}
                  onClick={async () => {
                    if (!attFile || !treeId) return;
                    setUploadingAtt(true);
                    setAttError(null);
                    try {
                      const created = await uploadMemberAttachment(treeId, member.id, {
                        file: attFile,
                        title: attTitle,
                        category: attCategory,
                        notes: attNotes,
                      });
                      setAttachments((prev) => [created, ...prev]);
                      setAttFormOpen(false);
                      setAttFile(null);
                      setAttTitle('');
                      setAttNotes('');
                    } catch (err) {
                      setAttError(err instanceof Error ? err.message : 'Could not upload file.');
                    } finally {
                      setUploadingAtt(false);
                    }
                  }}
                >
                  {uploadingAtt ? 'Uploading…' : 'Save Attachment'}
                </button>
              </div>
            )}

            {loadingAttachments ? (
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>Loading attachments…</div>
            ) : attachments.length === 0 ? (
              <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>No photos or documents uploaded yet.</div>
            ) : (
              <div className="ft-attachments-grid">
                {attachments.map((att) => {
                  const downloadUrl = treeId ? getAttachmentDownloadUrl(treeId, member.id, att.attachmentId) : '#';
                  const isImage = att.contentType.startsWith('image/');
                  const canRemove = canEdit || att.uploadedByUserId === currentUserId;
                  return (
                    <div key={att.attachmentId} className="ft-attachment-card">
                      {isImage ? (
                        <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="ft-attachment-thumb">
                          <img src={downloadUrl} alt={att.title} loading="lazy" />
                        </a>
                      ) : (
                        <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="ft-attachment-doc">
                          <Icon name="file" size={14} /> PDF
                        </a>
                      )}
                      <div className="ft-attachment-meta">
                        <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="ft-attachment-title">
                          {att.title}
                        </a>
                        <small>
                          {att.category} · {Math.max(1, Math.round(att.sizeBytes / 1024))} KB
                        </small>
                        {att.notes && <small>{att.notes}</small>}
                      </div>
                      {canRemove && treeId && (
                        <button
                          type="button"
                          className="ft-btn"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          aria-label={`Delete ${att.title}`}
                          onClick={async () => {
                            if (!window.confirm(`Remove "${att.title}"?`)) return;
                            try {
                              await deleteMemberAttachment(treeId, member.id, att.attachmentId);
                              setAttachments((prev) => prev.filter((x) => x.attachmentId !== att.attachmentId));
                            } catch (err) {
                              setAttError(err instanceof Error ? err.message : 'Could not delete attachment.');
                            }
                          }}
                        >
                          <Icon name="close" size={16} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>}

          <div className="ft-detail-item full">
            <div className="ft-detail-label">Notes / Biography</div>
            <div className="ft-detail-value" style={{ fontWeight: 400 }}>
              {member.notes || '—'}
            </div>
          </div>
        </div>
      </div>

      <div className="ft-drawer-footer ft-drawer-footer--wrap">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="ft-btn" type="button" onClick={() => onSetFocal(member.id)}>
            Set as &quot;Me&quot;
          </button>
          {canSetDefaultRoot && !isDefaultRoot && (
            <button
              className="ft-btn"
              type="button"
              disabled={saving}
              onClick={() => onSetDefaultRoot(member.id)}
            >
              Set as Root
            </button>
          )}
        </div>
        {canEdit && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="ft-btn ft-btn-primary" type="button" disabled={saving} onClick={() => onEdit(member)}>
            Edit
          </button>
          <button className="ft-btn ft-btn-danger" type="button" disabled={saving} onClick={() => onDelete(member, false)}>
            Delete
          </button>
          {isAdmin && (
            <button
              className="ft-btn"
              type="button"
              disabled={saving}
              title="Permanently delete member from database"
              onClick={() => onDelete(member, true)}
            >
              Purge
            </button>
          )}
        </div>}
      </div>
    </aside>
  );
}

const TITLE_OPTIONS = ['', 'Mr', 'Mrs', 'Ms', 'Miss'] as const;
const KNOWN_TITLES = new Set<string>(['Mr', 'Mrs', 'Ms', 'Miss']);

const PLACE_LABEL_OPTIONS = [
  'Current Home',
  'Home Town',
  'Office',
  'Farm Land',
  'Farm House',
  'Ancestral Home',
  'School / College',
  'Other',
] as const;

type PlaceFormRow = {
  uid: string;
  placeLabel: string;
  latitude: string;
  longitude: string;
  notes: string;
};

type MemberFormState = {
  title: string;
  firstName: string;
  middleName: string;
  lastName: string;
  isMarriedFemale: boolean;
  gender: Gender;
  status: LifeStatus;
  dob: string;
  dod: string;
  passingPlace: string;
  restingPlace: string;
  causeOfDeath: string;
  tribute: string;
  fid: string;
  mid: string;
  spouseId: string;
  partnershipType: PartnershipType;
  partnershipStartDate: string;
  partnershipEndDate: string;
  partnershipIsCurrent: boolean;
  occupation: string;
  bloodGroup: string;
  birthplace: string;
  city: string;
  phone: string;
  email: string;
  profileScope: ProfileScope;
  referNo: string;
  places: PlaceFormRow[];
  img: string;
  pendingPhotoDataUrl: string | null;
  notes: string;
};

function splitFullName(fullName: string): { title: string; firstName: string; middleName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { title: '', firstName: '', middleName: '', lastName: '' };

  let title = '';
  const firstCandidate = parts[0].replace(/\.$/, '');
  if (KNOWN_TITLES.has(firstCandidate) && parts.length > 1) {
    title = firstCandidate;
    parts.shift();
  }

  if (parts.length === 1) return { title, firstName: parts[0], middleName: '', lastName: '' };
  if (parts.length === 2) return { title, firstName: parts[0], middleName: '', lastName: parts[1] };
  return {
    title,
    firstName: parts[0],
    middleName: parts.slice(1, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

function buildCombinedName(title: string, first: string, middle: string, last: string): string {
  return [title.trim(), first.trim(), middle.trim(), last.trim()].filter(Boolean).join(' ');
}

function createEmptyPlaceRow(label = 'Current Home'): PlaceFormRow {
  return {
    uid: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    placeLabel: label,
    latitude: '',
    longitude: '',
    notes: '',
  };
}

function buildInitialPlaces(
  existingPlaces: readonly MemberPlaceInfo[],
  legacyLocation: MemberLocationInfo | null,
): PlaceFormRow[] {
  if (existingPlaces.length > 0) {
    return existingPlaces.map((p, idx) => ({
      uid: `place-${p.placeId ?? idx}`,
      placeLabel: p.placeLabel || 'Current Home',
      latitude: String(p.latitude),
      longitude: String(p.longitude),
      notes: p.notes ?? '',
    }));
  }

  const migrated: PlaceFormRow[] = [];
  if (legacyLocation?.currentLat !== null && legacyLocation?.currentLat !== undefined && legacyLocation?.currentLng !== null && legacyLocation?.currentLng !== undefined) {
    migrated.push({
      uid: 'legacy-current',
      placeLabel: 'Current Home',
      latitude: String(legacyLocation.currentLat),
      longitude: String(legacyLocation.currentLng),
      notes: legacyLocation.currentLabel ?? '',
    });
  }
  if (legacyLocation?.residenceLat !== null && legacyLocation?.residenceLat !== undefined && legacyLocation?.residenceLng !== null && legacyLocation?.residenceLng !== undefined) {
    migrated.push({
      uid: 'legacy-residence',
      placeLabel: 'Home Town',
      latitude: String(legacyLocation.residenceLat),
      longitude: String(legacyLocation.residenceLng),
      notes: legacyLocation.residenceLabel ?? '',
    });
  }
  return migrated.length > 0 ? migrated : [createEmptyPlaceRow('Current Home')];
}

function toInitialForm(
  member: FamilyMember | null,
  invitation: MemberInvitationInfo | null,
  location: MemberLocationInfo | null,
  places: readonly MemberPlaceInfo[],
): MemberFormState {
  if (!member) {
    return {
      title: '',
      firstName: '',
      middleName: '',
      lastName: '',
      isMarriedFemale: false,
      gender: 'male',
      status: 'Living',
      dob: '',
      dod: '',
      passingPlace: '',
      restingPlace: '',
      causeOfDeath: '',
      tribute: '',
      fid: '',
      mid: '',
      spouseId: '',
      partnershipType: 'Married',
      partnershipStartDate: '',
      partnershipEndDate: '',
      partnershipIsCurrent: true,
      occupation: '',
      bloodGroup: '',
      birthplace: '',
      city: '',
      phone: '',
      email: '',
      profileScope: 'Behalf',
      referNo: '',
      places: [createEmptyPlaceRow('Current Home')],
      img: '',
      pendingPhotoDataUrl: null,
      notes: '',
    };
  }
  const parsed = splitFullName(member.name);
  const marriedFemale =
    parsed.title === 'Mrs' || (member.gender === 'female' && member.pids.length > 0);
  const primarySpouseId = member.pids[0] || '';
  const primaryPartnership = member.partnerships?.find((p) => p.partnerId === primarySpouseId);
  return {
    title: parsed.title || (marriedFemale ? 'Mrs' : ''),
    firstName: parsed.firstName,
    middleName: parsed.middleName,
    lastName: parsed.lastName,
    isMarriedFemale: marriedFemale,
    gender: member.gender,
    status: isDeceased(member) ? 'Deceased' : 'Living',
    dob: member.dob || '',
    dod: member.dod || '',
    passingPlace: member.passingPlace || '',
    restingPlace: member.restingPlace || '',
    causeOfDeath: member.causeOfDeath || '',
    tribute: member.tribute || '',
    fid: member.fid || '',
    mid: member.mid || '',
    spouseId: primarySpouseId,
    partnershipType: primaryPartnership?.relationshipType ?? 'Married',
    partnershipStartDate: primaryPartnership?.startDate || '',
    partnershipEndDate: primaryPartnership?.endDate || '',
    partnershipIsCurrent:
      primaryPartnership?.isCurrent ??
      ((primaryPartnership?.relationshipType ?? 'Married') !== 'Divorced' &&
        (primaryPartnership?.relationshipType ?? 'Married') !== 'Widowed'),
    occupation: member.occupation || '',
    bloodGroup: member.bloodGroup || '',
    birthplace: member.birthplace || '',
    city: member.city || '',
    phone: member.phone || '',
    email: member.email || invitation?.email || '',
    profileScope: invitation?.profileScope ?? 'Behalf',
    referNo: invitation?.referNo ?? '',
    places: buildInitialPlaces(places, location),
    img: member.img || '',
    pendingPhotoDataUrl: null,
    notes: member.notes || '',
  };
}

type MemberFormModalProps = {
  open: boolean;
  editingMember: FamilyMember | null;
  editingInvitation: MemberInvitationInfo | null;
  editingLocation: MemberLocationInfo | null;
  editingPlaces: readonly MemberPlaceInfo[];
  members: readonly FamilyMember[];
  saving?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSave: (data: Omit<FamilyMember, 'id'>, existingId: string | null, extras: MemberSaveExtras) => void;
  onSendInviteEmail?: (memberId: string, email?: string | null, referNo?: string | null) => Promise<MemberInvitationInfo | null>;
};

function parseRequiredCoord(raw: string, min: number, max: number, label: string): { value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { value: null, error: `${label} must be between ${min} and ${max}.` };
  }
  return { value: Number(num.toFixed(6)) };
}

function cropImageToSquareJpeg(source: CanvasImageSource, sourceWidth: number, sourceHeight: number): string {
  const size = 320;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const minSide = Math.min(sourceWidth, sourceHeight);
  const sx = (sourceWidth - minSide) / 2;
  const sy = (sourceHeight - minSide) / 2;
  ctx.drawImage(source, sx, sy, minSide, minSide, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export function MemberFormModal({
  open,
  editingMember,
  editingInvitation,
  editingLocation,
  editingPlaces,
  members,
  saving = false,
  errorMessage = null,
  onClose,
  onSave,
  onSendInviteEmail,
}: MemberFormModalProps) {
  const [form, setForm] = useState<MemberFormState>(() =>
    toInitialForm(editingMember, editingInvitation, editingLocation, editingPlaces),
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    const nextForm = toInitialForm(editingMember, editingInvitation, editingLocation, editingPlaces);
    setForm(nextForm);
    setValidationError(null);
    setCameraError(null);
    setGpsStatus(null);

    // Auto-capture live GPS coordinates when opening a member without coordinates
    const hasCoords = nextForm.places.some((p) => p.latitude.trim() !== '' && p.longitude.trim() !== '');
    if (!hasCoords && navigator.geolocation) {
      setGpsStatus('Fetching live GPS coordinates…');
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = position.coords.latitude.toFixed(6);
          const lng = position.coords.longitude.toFixed(6);
          setForm((prev) => {
            if (prev.places.length === 0) return prev;
            const first = prev.places[0];
            if (first.latitude.trim() || first.longitude.trim()) return prev;
            const updated = [...prev.places];
            updated[0] = { ...first, latitude: lat, longitude: lng };
            return { ...prev, places: updated };
          });
          setGpsStatus(`Live GPS ready: ${lat}, ${lng}`);
        },
        () => {
          setGpsStatus('Auto-GPS unavailable (permission denied or off). Enter coordinates manually or click Refresh GPS.');
        },
        { enableHighAccuracy: true, timeout: 8000 },
      );
    }

    return () => {
      stopCamera();
    };
  }, [open, editingMember, editingInvitation, editingLocation, editingPlaces]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraOpen]);

  if (!open) return null;

  const excludeId = editingMember?.id ?? null;
  const fatherOptions = members.filter((m) => m.id !== excludeId && m.gender !== 'female');
  const motherOptions = members.filter((m) => m.id !== excludeId && m.gender !== 'male');
  const spouseOptions = members.filter((m) => m.id !== excludeId);
  const combinedFullName = buildCombinedName(form.title, form.firstName, form.middleName, form.lastName);
  const previewAvatar = form.pendingPhotoDataUrl || form.img || avatarDataUri(form.gender, form.status === 'Deceased');

  function suggestNamePartsFromRelations(
    nextGender: Gender,
    nextMarried: boolean,
    nextFid: string,
    nextSpouseId: string,
    currentMiddle: string,
    currentLast: string,
    force = false,
  ) {
    const father = getById(members, nextFid);
    const spouse = getById(members, nextSpouseId);
    let middle = currentMiddle;
    let last = currentLast;

    if (nextGender === 'female' && nextMarried) {
      if ((force || !middle.trim()) && father) {
        const fp = splitFullName(father.name);
        if (fp.lastName) middle = fp.lastName;
      }
      if ((force || !last.trim()) && spouse) {
        const sp = splitFullName(spouse.name);
        if (sp.lastName) last = sp.lastName;
      }
    } else {
      if ((force || !middle.trim()) && father) {
        const fp = splitFullName(father.name);
        if (fp.firstName) middle = fp.firstName;
      }
      if ((force || !last.trim()) && father) {
        const fp = splitFullName(father.name);
        if (fp.lastName) last = fp.lastName;
      }
    }
    return { middleName: middle, lastName: last };
  }

  function captureLiveGpsForRow(uid: string) {
    if (!navigator.geolocation) {
      setGpsStatus('Live GPS is not supported by this browser.');
      return;
    }
    setGpsStatus('Capturing live GPS coordinates…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setForm((prev) => ({
          ...prev,
          places: prev.places.map((row) =>
            row.uid === uid ? { ...row, latitude: lat, longitude: lng } : row,
          ),
        }));
        setGpsStatus(`Captured GPS: ${lat}, ${lng}`);
      },
      (err) => {
        setGpsStatus(`Could not get live GPS (${err.message}).`);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function handlePhotoFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const dataUrl = cropImageToSquareJpeg(img, img.naturalWidth, img.naturalHeight);
        if (dataUrl) {
          setForm((prev) => ({ ...prev, pendingPhotoDataUrl: dataUrl }));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  async function handleStartCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Camera permission denied.');
    }
  }

  function handleCaptureCameraFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const dataUrl = cropImageToSquareJpeg(video, video.videoWidth, video.videoHeight);
    if (dataUrl) {
      setForm((prev) => ({ ...prev, pendingPhotoDataUrl: dataUrl }));
    }
    stopCamera();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form.firstName.trim()) {
      setValidationError('Please enter the first name.');
      return;
    }
    if (!editingMember && !form.lastName.trim()) {
      setValidationError(
        form.gender === 'female' && form.isMarriedFemale
          ? "Please enter the last name (husband's last name)."
          : "Please enter the last name (father's surname).",
      );
      return;
    }

    const emailTrimmed = form.email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (form.profileScope === 'Self') {
      if (!emailTrimmed || !emailPattern.test(emailTrimmed)) {
        setValidationError('Enter a valid email address to validate your own profile.');
        return;
      }
    } else if (emailTrimmed && !emailPattern.test(emailTrimmed)) {
      setValidationError('Enter a valid email address for the invitation.');
      return;
    }

    const referTrimmed = form.referNo.trim();
    if (referTrimmed && !/^[A-Za-z0-9-]+$/.test(referTrimmed)) {
      setValidationError('Referral number can only contain letters, numbers, and hyphens.');
      return;
    }

    const validatedPlaces: MemberSaveExtras['places'] = [];
    for (const row of form.places) {
      const hasAny = row.latitude.trim() !== '' || row.longitude.trim() !== '' || row.notes.trim() !== '';
      if (!hasAny) continue;
      const lat = parseRequiredCoord(row.latitude, -90, 90, `${row.placeLabel} latitude`);
      if (lat.error) { setValidationError(lat.error); return; }
      const lng = parseRequiredCoord(row.longitude, -180, 180, `${row.placeLabel} longitude`);
      if (lng.error) { setValidationError(lng.error); return; }
      if (lat.value === null || lng.value === null) {
        setValidationError(`Provide both latitude and longitude for ${row.placeLabel}.`);
        return;
      }
      validatedPlaces.push({
        placeLabel: row.placeLabel,
        latitude: lat.value,
        longitude: lng.value,
        notes: row.notes.trim() || null,
      });
    }

    setValidationError(null);
    const deceased = form.status === 'Deceased';

    onSave(
      {
        name: combinedFullName,
        gender: form.gender,
        status: form.status,
        dob: form.dob,
        dod: deceased ? form.dod : '',
        passingPlace: deceased ? form.passingPlace.trim() : '',
        restingPlace: deceased ? form.restingPlace.trim() : '',
        causeOfDeath: deceased ? form.causeOfDeath.trim() : '',
        tribute: deceased ? form.tribute.trim() : '',
        fid: form.fid || null,
        mid: form.mid || null,
        pids: form.spouseId
          ? [form.spouseId, ...(editingMember?.pids.filter((id) => id !== form.spouseId && id !== editingMember.pids[0]) ?? [])]
          : [],
        partnerships: form.spouseId
          ? [
              {
                partnerId: form.spouseId,
                relationshipType: form.partnershipType,
                startDate: form.partnershipStartDate,
                endDate: form.partnershipEndDate,
                isCurrent: form.partnershipIsCurrent,
              },
              ...(editingMember?.partnerships?.filter((p) => p.partnerId !== form.spouseId && p.partnerId !== editingMember.pids[0]) ?? []),
            ]
          : [],
        occupation: form.occupation.trim(),
        bloodGroup: form.bloodGroup.trim(),
        birthplace: form.birthplace.trim(),
        city: form.city.trim(),
        phone: form.phone.trim(),
        email: emailTrimmed,
        img: form.img.trim(),
        notes: form.notes.trim(),
      },
      excludeId,
      {
        profileScope: form.profileScope,
        referNo: referTrimmed,
        shouldSaveInvite: !deceased && (emailTrimmed.length > 0 || form.profileScope === 'Behalf' || referTrimmed.length > 0),
        places: validatedPlaces,
        shouldSavePlaces: validatedPlaces.length > 0 || editingPlaces.length > 0,
        pendingPhotoDataUrl: form.pendingPhotoDataUrl,
      },
    );
  }

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-member-modal-title">
      <div className="ft-modal ft-modal--wide">
        <div className="ft-modal-header">
          <span id="ft-member-modal-title">{editingMember ? 'Edit Family Member' : 'Add Family Member'}</span>
          <button className="ft-btn" type="button" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="ft-modal-body">
            {(validationError || errorMessage) && (
              <p className="ft-form-error" role="alert">
                {validationError || errorMessage}
              </p>
            )}

            <div className="ft-modal-two-col">
              {/* LEFT PANE: Face Photo, Full Name Structure, Personal Info, Relations */}
              <div className="ft-modal-col">
                <div className="ft-structured-box">
                  <div className="ft-structured-header">
                    <span>Face Photo</span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <label className="ft-btn" style={{ cursor: 'pointer' }}>
                        <Icon name="upload" size={16} /> Upload Image
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={handlePhotoFileChange}
                        />
                      </label>
                      {!cameraOpen ? (
                        <button type="button" className="ft-btn" onClick={handleStartCamera}>
                          <Icon name="camera" size={16} /> Capture Camera
                        </button>
                      ) : (
                        <button type="button" className="ft-btn" onClick={stopCamera}>
                          Close Camera
                        </button>
                      )}
                      {(form.pendingPhotoDataUrl || form.img) && (
                        <button
                          type="button"
                          className="ft-btn"
                          onClick={() => setForm((prev) => ({ ...prev, pendingPhotoDataUrl: null, img: '' }))}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="ft-photo-row">
                    <img src={previewAvatar} alt="Member face preview" className="ft-photo-preview" />
                    <div className="ft-form-field" style={{ flex: 1 }}>
                      <label htmlFor="ft-f-img">Or Photo URL (optional)</label>
                      <input
                        id="ft-f-img"
                        placeholder="https://... (uploaded/captured photo saves automatically)"
                        value={form.img}
                        onChange={(e) => setForm((prev) => ({ ...prev, img: e.target.value }))}
                      />
                    </div>
                  </div>

                  {cameraError && <p className="ft-form-error" style={{ marginBottom: 0 }}>{cameraError}</p>}

                  {cameraOpen && (
                    <div className="ft-camera-box">
                      <video ref={videoRef} autoPlay playsInline muted className="ft-camera-video" />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="ft-btn ft-btn-primary" onClick={handleCaptureCameraFrame}>
                          Capture Face Photo
                        </button>
                        <button type="button" className="ft-btn" onClick={stopCamera}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="ft-structured-box">
                  <div className="ft-structured-header">
                    <span>Full Name Structure *</span>
                    <button
                      type="button"
                      className="ft-btn"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          ...suggestNamePartsFromRelations(
                            prev.gender,
                            prev.isMarriedFemale,
                            prev.fid,
                            prev.spouseId,
                            prev.middleName,
                            prev.lastName,
                            true,
                          ),
                        }))
                      }
                    >
                      Auto-fill from Father / Spouse
                    </button>
                  </div>
                  <div className="ft-name-grid--with-title">
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-title">Title</label>
                      <select
                        id="ft-f-title"
                        value={form.title}
                        onChange={(e) => {
                          const nextTitle = e.target.value;
                          setForm((prev) => {
                            const nextGender: Gender =
                              nextTitle === 'Mrs' || nextTitle === 'Ms' || nextTitle === 'Miss'
                                ? 'female'
                                : nextTitle === 'Mr'
                                  ? 'male'
                                  : prev.gender;
                            const nextMarried =
                              nextTitle === 'Mrs'
                                ? true
                                : nextTitle === 'Ms' || nextTitle === 'Miss' || nextTitle === 'Mr'
                                  ? false
                                  : prev.isMarriedFemale;
                            return {
                              ...prev,
                              title: nextTitle,
                              gender: nextGender,
                              isMarriedFemale: nextMarried,
                              ...suggestNamePartsFromRelations(
                                nextGender,
                                nextMarried,
                                prev.fid,
                                prev.spouseId,
                                prev.middleName,
                                prev.lastName,
                                false,
                              ),
                            };
                          });
                        }}
                      >
                        {TITLE_OPTIONS.map((t) => (
                          <option key={t || 'none'} value={t}>
                            {t || '—'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-first">First Name *</label>
                      <input
                        id="ft-f-first"
                        required
                        placeholder="e.g., Abhilash"
                        value={form.firstName}
                        onChange={(e) => setForm((prev) => ({ ...prev, firstName: e.target.value }))}
                      />
                    </div>
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-middle">
                        {form.gender === 'female' && form.isMarriedFemale
                          ? 'Middle (Before-Marriage Last Name)'
                          : "Middle (Father's Name)"}
                      </label>
                      <input
                        id="ft-f-middle"
                        placeholder={
                          form.gender === 'female' && form.isMarriedFemale
                            ? 'e.g., Dixit'
                            : 'e.g., Abhimanyu'
                        }
                        value={form.middleName}
                        onChange={(e) => setForm((prev) => ({ ...prev, middleName: e.target.value }))}
                      />
                    </div>
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-last">
                        {form.gender === 'female' && form.isMarriedFemale
                          ? "Last (Husband's Last Name) *"
                          : "Last (Father's Surname) *"}
                      </label>
                      <input
                        id="ft-f-last"
                        placeholder="e.g., Mahamuni"
                        value={form.lastName}
                        onChange={(e) => setForm((prev) => ({ ...prev, lastName: e.target.value }))}
                      />
                    </div>
                  </div>
                  {form.gender === 'female' && (
                    <label className="ft-inline-check">
                      <input
                        type="checkbox"
                        checked={form.isMarriedFemale}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setForm((prev) => ({
                            ...prev,
                            isMarriedFemale: checked,
                            title: checked ? 'Mrs' : prev.title === 'Mrs' ? 'Ms' : prev.title,
                            ...suggestNamePartsFromRelations(
                              prev.gender,
                              checked,
                              prev.fid,
                              prev.spouseId,
                              prev.middleName,
                              prev.lastName,
                              false,
                            ),
                          }));
                        }}
                      />
                      <span>
                        Married (Mrs) — Middle = before-marriage last name, Last = husband&apos;s last name
                      </span>
                    </label>
                  )}
                  <div className="ft-name-preview">
                    Combined Full Name: <strong>{combinedFullName || '—'}</strong>
                  </div>
                </div>

                <div className="ft-form-grid ft-form-grid--three">
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-gender">Gender *</label>
                    <select
                      id="ft-f-gender"
                      value={form.gender}
                      onChange={(e) => {
                        const nextGender = e.target.value as Gender;
                        setForm((prev) => ({
                          ...prev,
                          gender: nextGender,
                          isMarriedFemale:
                            nextGender === 'female' ? Boolean(prev.spouseId) || prev.isMarriedFemale : false,
                        }));
                      }}
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-status">Life Status *</label>
                    <select
                      id="ft-f-status"
                      value={form.status}
                      onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as LifeStatus }))}
                    >
                      <option value="Living">Living</option>
                      <option value="Deceased">Deceased (Memorial)</option>
                    </select>
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-dob">Date of Birth</label>
                    <input
                      id="ft-f-dob"
                      type="date"
                      value={form.dob}
                      onChange={(e) => setForm((prev) => ({ ...prev, dob: e.target.value }))}
                    />
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-blood">Blood Group</label>
                    <input
                      id="ft-f-blood"
                      placeholder="e.g., B+"
                      value={form.bloodGroup}
                      onChange={(e) => setForm((prev) => ({ ...prev, bloodGroup: e.target.value }))}
                    />
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-occupation">Occupation</label>
                    <input
                      id="ft-f-occupation"
                      placeholder="e.g., Engineer"
                      value={form.occupation}
                      onChange={(e) => setForm((prev) => ({ ...prev, occupation: e.target.value }))}
                    />
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-phone">Phone</label>
                    <input
                      id="ft-f-phone"
                      placeholder="+91 ..."
                      value={form.phone}
                      onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                    />
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-birthplace">Birthplace</label>
                    <input
                      id="ft-f-birthplace"
                      placeholder="City, State"
                      value={form.birthplace}
                      onChange={(e) => setForm((prev) => ({ ...prev, birthplace: e.target.value }))}
                    />
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-city">Current / Last City</label>
                    <input
                      id="ft-f-city"
                      placeholder="City, State"
                      value={form.city}
                      onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                    />
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-fid">Father</label>
                    <select
                      id="ft-f-fid"
                      value={form.fid}
                      onChange={(e) => {
                        const nextFid = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          fid: nextFid,
                          ...suggestNamePartsFromRelations(
                            prev.gender,
                            prev.isMarriedFemale,
                            nextFid,
                            prev.spouseId,
                            prev.middleName,
                            prev.lastName,
                            false,
                          ),
                        }));
                      }}
                    >
                      <option value="">— None —</option>
                      {fatherOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {`${isDeceased(m) ? 'Late ' : ''}${m.name} (${m.id})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-mid">Mother</label>
                    <select
                      id="ft-f-mid"
                      value={form.mid}
                      onChange={(e) => setForm((prev) => ({ ...prev, mid: e.target.value }))}
                    >
                      <option value="">— None —</option>
                      {motherOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {`${isDeceased(m) ? 'Late ' : ''}${m.name} (${m.id})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="ft-form-field">
                    <label htmlFor="ft-f-spouse">Spouse / Partner</label>
                    <select
                      id="ft-f-spouse"
                      value={form.spouseId}
                      onChange={(e) => {
                        const nextSpouse = e.target.value;
                        const existingRel = editingMember?.partnerships?.find((p) => p.partnerId === nextSpouse);
                        setForm((prev) => {
                          const nextType = existingRel?.relationshipType ?? 'Married';
                          const nextMarried =
                            prev.gender === 'female'
                              ? (Boolean(nextSpouse) && nextType === 'Married') || prev.isMarriedFemale
                              : false;
                          return {
                            ...prev,
                            spouseId: nextSpouse,
                            partnershipType: nextType,
                            partnershipStartDate: existingRel?.startDate || '',
                            partnershipEndDate: existingRel?.endDate || '',
                            partnershipIsCurrent: existingRel?.isCurrent ?? (nextType === 'Married' || nextType === 'Partner'),
                            isMarriedFemale: nextMarried,
                            title: nextMarried ? 'Mrs' : prev.title,
                            ...suggestNamePartsFromRelations(
                              prev.gender,
                              nextMarried,
                              prev.fid,
                              nextSpouse,
                              prev.middleName,
                              prev.lastName,
                              false,
                            ),
                          };
                        });
                      }}
                    >
                      <option value="">— None —</option>
                      {spouseOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {`${isDeceased(m) ? 'Late ' : ''}${m.name} (${m.id})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  {form.spouseId && (
                    <div className="ft-form-field full ft-partnership-fieldset">
                      <div className="ft-partnership-title">Partnership Details</div>
                      <div className="ft-name-grid">
                        <div className="ft-form-field">
                          <label htmlFor="ft-f-partner-type">Relationship Status</label>
                          <select
                            id="ft-f-partner-type"
                            value={form.partnershipType}
                            onChange={(e) => {
                              const nextType = e.target.value as PartnershipType;
                              setForm((prev) => ({
                                ...prev,
                                partnershipType: nextType,
                                partnershipIsCurrent: nextType === 'Married' || nextType === 'Partner',
                              }));
                            }}
                          >
                            <option value="Married">Married</option>
                            <option value="Partner">Partner</option>
                            <option value="Divorced">Divorced</option>
                            <option value="Widowed">Widowed</option>
                          </select>
                        </div>
                        <div className="ft-form-field">
                          <label htmlFor="ft-f-partner-start">Start / Marriage Date</label>
                          <input
                            id="ft-f-partner-start"
                            type="date"
                            value={form.partnershipStartDate}
                            onChange={(e) => setForm((prev) => ({ ...prev, partnershipStartDate: e.target.value }))}
                          />
                        </div>
                        <div className="ft-form-field">
                          <label htmlFor="ft-f-partner-end">End Date (optional)</label>
                          <input
                            id="ft-f-partner-end"
                            type="date"
                            value={form.partnershipEndDate}
                            onChange={(e) => setForm((prev) => ({ ...prev, partnershipEndDate: e.target.value }))}
                          />
                        </div>
                      </div>
                      <label className="ft-inline-check" style={{ marginTop: 6 }}>
                        <input
                          type="checkbox"
                          checked={form.partnershipIsCurrent}
                          onChange={(e) => setForm((prev) => ({ ...prev, partnershipIsCurrent: e.target.checked }))}
                        />
                        <span>Current active partnership</span>
                      </label>
                    </div>
                  )}
                  <div className="ft-form-field full">
                    <label htmlFor="ft-f-notes">Biography / Notes</label>
                    <textarea
                      id="ft-f-notes"
                      rows={2}
                      value={form.notes}
                      onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>

              {/* RIGHT PANE: Email Invite, Multi-Place Live GPS, Memorial */}
              <div className="ft-modal-col">
                {form.status !== 'Deceased' && (
                  <div className="ft-structured-box">
                    <div className="ft-structured-header">
                      <span>Email Validation &amp; Referral Invite</span>
                      {editingInvitation && (
                        <span className={`ft-invite-badge ${editingInvitation.status === 'Validated' ? 'is-valid' : 'is-pending'}`}>
                          <Icon name={editingInvitation.status === 'Validated' ? 'check' : 'clock'} size={14} /> {editingInvitation.status === 'Validated' ? 'Validated' : `Pending · ${editingInvitation.referNo}`}
                        </span>
                      )}
                    </div>
                    <div className="ft-scope-toggle" role="radiogroup" aria-label="Profile entry mode">
                      <label className={`ft-scope-option${form.profileScope === 'Self' ? ' is-selected' : ''}`}>
                        <input
                          type="radio"
                          name="ft-profile-scope"
                          value="Self"
                          checked={form.profileScope === 'Self'}
                          onChange={() => setForm((prev) => ({ ...prev, profileScope: 'Self' }))}
                        />
                        <span>For myself (Validate email)</span>
                      </label>
                      <label className={`ft-scope-option${form.profileScope === 'Behalf' ? ' is-selected' : ''}`}>
                        <input
                          type="radio"
                          name="ft-profile-scope"
                          value="Behalf"
                          checked={form.profileScope === 'Behalf'}
                          onChange={() => setForm((prev) => ({ ...prev, profileScope: 'Behalf' }))}
                        />
                        <span>On behalf (Invite + ReferNo)</span>
                      </label>
                    </div>

                    <div className="ft-form-grid">
                      <div className="ft-form-field">
                        <label htmlFor="ft-f-email">
                          {form.profileScope === 'Self' ? 'Your Email Address *' : 'Invite Email (optional)'}
                        </label>
                        <input
                          id="ft-f-email"
                          type="email"
                          required={form.profileScope === 'Self'}
                          placeholder="name@example.com"
                          value={form.email}
                          onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                        />
                      </div>

                      {form.profileScope === 'Behalf' && (
                        <div className="ft-form-field">
                          <label htmlFor="ft-f-referno">Referral No (referno)</label>
                          <input
                            id="ft-f-referno"
                            placeholder="Auto-generated on save"
                            value={form.referNo}
                            onChange={(e) => setForm((prev) => ({ ...prev, referNo: e.target.value.toUpperCase() }))}
                          />
                        </div>
                      )}
                    </div>

                    <small className="ft-helper-text">
                      {form.profileScope === 'Self'
                        ? 'Validates your email immediately when saved.'
                        : 'Assigns a ReferNo so the member is validated once they sign up and update their profile & password.'}
                    </small>

                    {form.profileScope === 'Behalf' && (form.referNo.trim() || editingInvitation?.referNo) && (
                      <InviteShareActions
                        referNo={form.referNo.trim() || editingInvitation?.referNo || ''}
                        memberName={buildCombinedName(form.title, form.firstName, form.middleName, form.lastName) || editingMember?.name || ''}
                        email={form.email.trim() || editingInvitation?.email}
                        phone={form.phone.trim() || editingMember?.phone}
                        canSendEmail={Boolean(editingMember && onSendInviteEmail)}
                        onSendEmail={
                          editingMember && onSendInviteEmail
                            ? async () => {
                                const updated = await onSendInviteEmail(
                                  editingMember.id,
                                  form.email.trim() || editingInvitation?.email || null,
                                  form.referNo.trim() || editingInvitation?.referNo || null,
                                );
                                if (updated?.referNo) {
                                  setForm((prev) => ({
                                    ...prev,
                                    referNo: updated.referNo,
                                    email: updated.email || prev.email,
                                  }));
                                }
                                return updated;
                              }
                            : undefined
                        }
                      />
                    )}

                    {form.profileScope === 'Behalf' &&
                      editingMember &&
                      onSendInviteEmail &&
                      !form.referNo.trim() &&
                      !editingInvitation?.referNo && (
                        <div className="ft-invite-actions-wrap">
                          <div className="ft-invite-actions">
                            <button
                              type="button"
                              className="ft-btn ft-btn-gold"
                              disabled={!form.email.trim()}
                              onClick={async () => {
                                const updated = await onSendInviteEmail(
                                  editingMember.id,
                                  form.email.trim(),
                                  null,
                                );
                                if (updated?.referNo) {
                                  setForm((prev) => ({
                                    ...prev,
                                    referNo: updated.referNo,
                                    email: updated.email || prev.email,
                                  }));
                                }
                              }}
                            >
                              Generate ReferNo &amp; Send Email Notification
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                )}

                <div className="ft-structured-box">
                  <div className="ft-structured-header">
                    <span>Live Lat / Long Locations ({form.places.length})</span>
                    <button
                      type="button"
                      className="ft-btn"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          places: [...prev.places, createEmptyPlaceRow('Home Town')],
                        }))
                      }
                    >
                      <Icon name="plus" size={15} /> Add Location
                    </button>
                  </div>
                  {gpsStatus && <small className="ft-helper-text">{gpsStatus}</small>}

                  <div className="ft-places-list">
                    {form.places.map((row, idx) => (
                      <div key={row.uid} className="ft-location-block">
                        <div className="ft-location-title-row">
                          <div className="ft-form-field" style={{ flex: 1 }}>
                            <label htmlFor={`ft-place-label-${row.uid}`}>Place #{idx + 1} Type</label>
                            <select
                              id={`ft-place-label-${row.uid}`}
                              value={row.placeLabel}
                              onChange={(e) => {
                                const val = e.target.value;
                                setForm((prev) => ({
                                  ...prev,
                                  places: prev.places.map((p) =>
                                    p.uid === row.uid ? { ...p, placeLabel: val } : p,
                                  ),
                                }));
                              }}
                            >
                              {PLACE_LABEL_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div style={{ display: 'flex', gap: 6, alignSelf: 'flex-end' }}>
                            <button
                              type="button"
                              className="ft-btn"
                              onClick={() => captureLiveGpsForRow(row.uid)}
                            >
                              <Icon name="pin" size={15} /> Live GPS
                            </button>
                            {form.places.length > 1 && (
                              <button
                                type="button"
                                className="ft-btn"
                                aria-label="Remove location"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    places: prev.places.filter((p) => p.uid !== row.uid),
                                  }))
                                }
                              >
                                <Icon name="close" size={16} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="ft-name-grid">
                          <div className="ft-form-field">
                            <label htmlFor={`ft-place-lat-${row.uid}`}>Latitude</label>
                            <input
                              id={`ft-place-lat-${row.uid}`}
                              type="number"
                              step="0.000001"
                              placeholder="18.520430"
                              value={row.latitude}
                              onChange={(e) => {
                                const val = e.target.value;
                                setForm((prev) => ({
                                  ...prev,
                                  places: prev.places.map((p) =>
                                    p.uid === row.uid ? { ...p, latitude: val } : p,
                                  ),
                                }));
                              }}
                            />
                          </div>
                          <div className="ft-form-field">
                            <label htmlFor={`ft-place-lng-${row.uid}`}>Longitude</label>
                            <input
                              id={`ft-place-lng-${row.uid}`}
                              type="number"
                              step="0.000001"
                              placeholder="73.856744"
                              value={row.longitude}
                              onChange={(e) => {
                                const val = e.target.value;
                                setForm((prev) => ({
                                  ...prev,
                                  places: prev.places.map((p) =>
                                    p.uid === row.uid ? { ...p, longitude: val } : p,
                                  ),
                                }));
                              }}
                            />
                          </div>
                          <div className="ft-form-field">
                            <label htmlFor={`ft-place-note-${row.uid}`}>Address / Note</label>
                            <input
                              id={`ft-place-note-${row.uid}`}
                              placeholder="Village / Area"
                              value={row.notes}
                              onChange={(e) => {
                                const val = e.target.value;
                                setForm((prev) => ({
                                  ...prev,
                                  places: prev.places.map((p) =>
                                    p.uid === row.uid ? { ...p, notes: val } : p,
                                  ),
                                }));
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {form.status === 'Deceased' && (
                  <div className="ft-memorial-fieldset">
                    <div className="ft-memorial-fieldset-title"><Icon name="sparkles" size={16} /> Passing &amp; Memorial Details</div>
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-dod">Date of Passing</label>
                      <input
                        id="ft-f-dod"
                        type="date"
                        value={form.dod}
                        onChange={(e) => setForm((prev) => ({ ...prev, dod: e.target.value }))}
                      />
                    </div>
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-passing-place">Place of Passing</label>
                      <input
                        id="ft-f-passing-place"
                        placeholder="City / Hospital / Home"
                        value={form.passingPlace}
                        onChange={(e) => setForm((prev) => ({ ...prev, passingPlace: e.target.value }))}
                      />
                    </div>
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-resting-place">Resting / Memorial Place</label>
                      <input
                        id="ft-f-resting-place"
                        placeholder="Ancestral Village / Site"
                        value={form.restingPlace}
                        onChange={(e) => setForm((prev) => ({ ...prev, restingPlace: e.target.value }))}
                      />
                    </div>
                    <div className="ft-form-field">
                      <label htmlFor="ft-f-cause">Cause of Passing (optional)</label>
                      <input
                        id="ft-f-cause"
                        placeholder="e.g., Natural causes"
                        value={form.causeOfDeath}
                        onChange={(e) => setForm((prev) => ({ ...prev, causeOfDeath: e.target.value }))}
                      />
                    </div>
                    <div className="ft-form-field full">
                      <label htmlFor="ft-f-tribute">Memorial Tribute / Legacy</label>
                      <textarea
                        id="ft-f-tribute"
                        rows={2}
                        placeholder="A few words honoring their life and memory..."
                        value={form.tribute}
                        onChange={(e) => setForm((prev) => ({ ...prev, tribute: e.target.value }))}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="ft-modal-footer">
            <button className="ft-btn" type="button" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button className="ft-btn ft-btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save Member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type TreeFormModalProps = {
  open: boolean;
  editingTree: DashboardTree | null;
  members: readonly FamilyMember[];
  saving?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSave: (input: TreeMutationInput, existingTreeId: number | null) => void;
  onDelete?: (treeId: number, force: boolean) => void;
};

export function TreeFormModal({
  open,
  editingTree,
  members,
  saving = false,
  errorMessage = null,
  onClose,
  onSave,
  onDelete,
}: TreeFormModalProps) {
  const [treeName, setTreeName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultRootId, setDefaultRootId] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTreeName(editingTree?.treeName ?? '');
      setDescription(editingTree?.description ?? '');
      setDefaultRootId(editingTree?.defaultRootMemberId ? String(editingTree.defaultRootMemberId) : '');
      setValidationError(null);
    }
  }, [open, editingTree]);

  if (!open) return null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = treeName.trim();
    if (!trimmed) {
      setValidationError('Enter a family tree name.');
      return;
    }
    setValidationError(null);
    onSave(
      {
        treeName: trimmed,
        description: description.trim() || null,
        defaultRootMemberId: defaultRootId ? Number.parseInt(defaultRootId, 10) : null,
      },
      editingTree?.treeId ?? null,
    );
  }

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-tree-modal-title">
      <div className="ft-modal">
        <div className="ft-modal-header">
          <span id="ft-tree-modal-title">{editingTree ? 'Family Tree Settings' : 'Create Family Tree'}</span>
          <button className="ft-btn" type="button" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="ft-modal-body">
            {(validationError || errorMessage) && (
              <p className="ft-form-error" role="alert">
                {validationError || errorMessage}
              </p>
            )}
            <div className="ft-form-grid">
              <div className="ft-form-field full">
                <label htmlFor="ft-tree-name">Tree Name *</label>
                <input
                  id="ft-tree-name"
                  required
                  placeholder="e.g., Rao Family Tree"
                  value={treeName}
                  onChange={(e) => setTreeName(e.target.value)}
                />
              </div>
              <div className="ft-form-field full">
                <label htmlFor="ft-tree-desc">Description</label>
                <textarea
                  id="ft-tree-desc"
                  rows={2}
                  placeholder="Describe this family branch or heritage..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              {editingTree && members.length > 0 && (
                <div className="ft-form-field full">
                  <label htmlFor="ft-tree-root">Default Root Ancestor</label>
                  <select
                    id="ft-tree-root"
                    value={defaultRootId}
                    onChange={(e) => setDefaultRootId(e.target.value)}
                  >
                    <option value="">— Auto-select oldest ancestor —</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {`${isDeceased(m) ? 'Late ' : ''}${m.name} (${m.id})`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
          <div className="ft-modal-footer ft-modal-footer--split">
            <div>
              {editingTree && onDelete && (
                <button
                  className="ft-btn ft-btn-danger"
                  type="button"
                  disabled={saving}
                  onClick={() => onDelete(editingTree.treeId, members.length > 0)}
                >
                  Delete Tree
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="ft-btn" type="button" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button className="ft-btn ft-btn-primary" type="submit" disabled={saving}>
                {saving ? 'Saving…' : editingTree ? 'Save Changes' : 'Create Tree'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

type ImportMembersModalProps = {
  open: boolean;
  importing?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onImport: (members: unknown[]) => void;
};

export function ImportMembersModal({
  open,
  importing = false,
  errorMessage = null,
  onClose,
  onImport,
}: ImportMembersModalProps) {
  const [jsonText, setJsonText] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setJsonText('');
      setValidationError(null);
    }
  }, [open]);

  if (!open) return null;

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonText(reader.result);
        setValidationError(null);
      }
    };
    reader.readAsText(file);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const raw = jsonText.trim();
    if (/^0\s+(HEAD|@)/m.test(raw)) {
      const parsedGed = parseGedcomToImportMembers(raw);
      if (parsedGed.length < 1 || parsedGed.length > 1000) {
        setValidationError('GEDCOM file must contain between 1 and 1,000 individuals.');
        return;
      }
      setValidationError(null);
      onImport(parsedGed);
      return;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 1000) {
        setValidationError('Provide a JSON array or GEDCOM file with between 1 and 1,000 members.');
        return;
      }
      setValidationError(null);
      onImport(parsed);
    } catch {
      setValidationError('Invalid format. Choose a .json or .ged (GEDCOM) file exported from Family Tree Explorer or standard genealogy tools.');
    }
  }

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-import-modal-title">
      <div className="ft-modal">
        <div className="ft-modal-header">
          <span id="ft-import-modal-title" className="ft-heading-icon"><Icon name="upload" size={18} /> Import Family Members (JSON / GEDCOM)</span>
          <button className="ft-btn" type="button" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="ft-modal-body">
            {(validationError || errorMessage) && (
              <p className="ft-form-error" role="alert">
                {validationError || errorMessage}
              </p>
            )}
            <div className="ft-form-grid">
              <div className="ft-form-field full">
                <label htmlFor="ft-import-file">Choose a .json or .ged (GEDCOM) file</label>
                <input id="ft-import-file" type="file" accept="application/json,.json,.ged,text/plain" onChange={handleFileChange} />
              </div>
              <div className="ft-form-field full">
                <label htmlFor="ft-import-json">Or paste JSON array or GEDCOM text (1–1,000 members)</label>
                <textarea
                  id="ft-import-json"
                  rows={8}
                  placeholder='[{"id":"1","name":"Asha Rao","gender":"female","status":"Living","pids":["2"]}] or GEDCOM 5.5.1 (0 HEAD ...)'
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="ft-modal-footer">
            <button className="ft-btn" type="button" onClick={onClose} disabled={importing}>
              Cancel
            </button>
            <button className="ft-btn ft-btn-primary" type="submit" disabled={importing || !jsonText.trim()}>
              {importing ? 'Importing…' : 'Import into Database'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type RelationFinderModalProps = {
  open: boolean;
  members: readonly FamilyMember[];
  initialA: string;
  initialB: string;
  onClose: () => void;
};

export function RelationFinderModal({ open, members, initialA, initialB, onClose }: RelationFinderModalProps) {
  const { tRelation } = useLanguage();
  const [personA, setPersonA] = useState(initialA);
  const [personB, setPersonB] = useState(initialB);

  useEffect(() => {
    if (open) {
      setPersonA(initialA);
      setPersonB(initialB);
    }
  }, [open, initialA, initialB]);

  if (!open) return null;

  const res = getRelationship(members, personA, personB);
  const pA = getById(members, personA);
  const pB = getById(members, personB);
  const aLabel = pA ? (isDeceased(pA) ? `Late ${pA.name}` : pA.name) : '';
  const bLabel = pB ? (isDeceased(pB) ? `Late ${pB.name}` : pB.name) : '';

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-rel-modal-title">
      <div className="ft-modal">
        <div className="ft-modal-header">
          <span id="ft-rel-modal-title" className="ft-heading-icon"><Icon name="link" size={18} /> Relationship Finder (Any Two People)</span>
          <button className="ft-btn" type="button" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ft-modal-body">
          <div className="ft-form-grid">
            <div className="ft-form-field">
              <label htmlFor="ft-rel-a">Person A (Perspective)</label>
              <select id="ft-rel-a" value={personA} onChange={(e) => setPersonA(e.target.value)}>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {`${isDeceased(m) ? 'Late ' : ''}${m.name}`}
                  </option>
                ))}
              </select>
            </div>
            <div className="ft-form-field">
              <label htmlFor="ft-rel-b">Person B (Target)</label>
              <select id="ft-rel-b" value={personB} onChange={(e) => setPersonB(e.target.value)}>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {`${isDeceased(m) ? 'Late ' : ''}${m.name}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="ft-path-box">
            <div className="ft-path-result">
              {bLabel} — {tRelation(res.label)} ({aLabel})
            </div>
            <div className="ft-path-chain">
              {res.unconnectedReason ||
                (res.steps.length === 0 ? (
                  aLabel
                ) : (
                  res.steps.map((step, index) => (
                    <div key={`${step.fromName}-${step.toName}-${index}`}>
                      <strong>{step.fromDeceased ? `Late ${step.fromName}` : step.fromName}</strong>
                       <Icon className="ft-relationship-arrow" name="arrowRight" size={13} /> ({step.relation}) <Icon className="ft-relationship-arrow" name="arrowRight" size={13} />
                      <strong>{step.toDeceased ? `Late ${step.toName}` : step.toName}</strong>
                    </div>
                  ))
                ))}
            </div>
          </div>
        </div>
        <div className="ft-modal-footer">
          <button className="ft-btn ft-btn-primary" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

type MemorialGalleryModalProps = {
  open: boolean;
  members: readonly FamilyMember[];
  memorials: readonly TreeMemorialItem[] | null;
  loading?: boolean;
  focalId: string;
  onClose: () => void;
  onSelectMemorial: (id: string) => void;
};

export function MemorialGalleryModal({
  open,
  members,
  memorials,
  loading = false,
  focalId,
  onClose,
  onSelectMemorial,
}: MemorialGalleryModalProps) {
  if (!open) return null;

  const list: readonly TreeMemorialItem[] =
    memorials ??
    members.filter(isDeceased).map((m) => ({
      id: m.id,
      name: m.name,
      gender: m.gender,
      dob: m.dob,
      dod: m.dod,
      passingPlace: m.passingPlace || '',
      restingPlace: m.restingPlace || '',
      causeOfDeath: m.causeOfDeath || '',
      tribute: m.tribute || '',
      img: m.img,
    }));

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-mem-modal-title">
      <div className="ft-modal">
        <div className="ft-modal-header gold-header">
          <span id="ft-mem-modal-title" className="ft-heading-icon"><Icon name="sparkles" size={18} /> In Loving Memory — Family Memorials</span>
          <button
            className="ft-btn"
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', borderColor: 'rgba(255,255,255,0.4)' }}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ft-modal-body">
          <div className="ft-memorial-list">
            {loading && list.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>Loading memorials…</div>
            ) : list.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                No deceased family members recorded yet.
                <br />
                Edit any member and set Life Status to <strong>Deceased</strong> to highlight them in gold.
              </div>
            ) : (
              list.map((m) => {
                const rel = getRelationship(members, focalId, m.id).label;
                const syntheticMember: FamilyMember = {
                  id: m.id,
                  name: m.name,
                  gender: m.gender,
                  status: 'Deceased',
                  dob: m.dob,
                  dod: m.dod,
                  fid: null,
                  mid: null,
                  pids: [],
                  occupation: '',
                  bloodGroup: '',
                  birthplace: '',
                  city: '',
                  phone: '',
                  email: '',
                  img: m.img,
                  notes: '',
                };
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="ft-memorial-row"
                    onClick={() => onSelectMemorial(m.id)}
                  >
                    <div className="ft-memorial-row-left">
                      <div className="ft-memorial-row-avatar">
                        <AvatarImage img={m.img} gender={m.gender} deceased />
                      </div>
                      <div style={{ textAlign: 'left' }}>
                        <div className="ft-memorial-row-name"><Icon name="sparkles" size={13} /> Late {m.name}</div>
                        <div className="ft-memorial-row-meta">
                          {formatLifespanCompact(syntheticMember)} • Passed: {formatDate(m.dod)}
                          {m.passingPlace ? ` (${m.passingPlace})` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="ft-memorial-row-rel">{rel}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
        <div className="ft-modal-footer">
          <button className="ft-btn ft-btn-gold" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

type TrashMembersModalProps = {
  open: boolean;
  deletedMembers: readonly DeletedTreeMember[];
  loading?: boolean;
  saving?: boolean;
  canPermanentDelete?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onRestore: (memberId: string) => void;
  onPermanentDelete?: (member: DeletedTreeMember) => void;
};

export function TrashMembersModal({
  open,
  deletedMembers,
  loading = false,
  saving = false,
  canPermanentDelete = false,
  errorMessage = null,
  onClose,
  onRestore,
  onPermanentDelete,
}: TrashMembersModalProps) {
  if (!open) return null;

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-trash-modal-title">
      <div className="ft-modal">
        <div className="ft-modal-header">
          <span id="ft-trash-modal-title" className="ft-heading-icon"><Icon name="trash" size={18} /> Deleted Family Members ({deletedMembers.length})</span>
          <button className="ft-btn" type="button" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ft-modal-body">
          {errorMessage && (
            <p className="ft-form-error" role="alert">
              {errorMessage}
            </p>
          )}
          <div className="ft-trash-list">
            {loading && deletedMembers.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>Loading deleted members…</div>
            ) : deletedMembers.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                No deleted members available to restore in this tree.
              </div>
            ) : (
              deletedMembers.map((m) => (
                <div key={m.id} className="ft-trash-row">
                  <div className="ft-trash-row-info">
                    <div className="ft-trash-row-name">
                      {m.status === 'Deceased' && <Icon name="sparkles" size={13} />}
                      {m.status === 'Deceased' ? `Late ${m.name}` : m.name}
                    </div>
                    <div className="ft-trash-row-meta">
                      {[
                        m.dob ? `Born: ${formatDate(m.dob)}` : '',
                        m.city || '',
                        m.occupation || '',
                        m.deletedAtUtc ? `Removed: ${m.deletedAtUtc.slice(0, 10)}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'No additional details'}
                    </div>
                  </div>
                  <div className="ft-trash-row-actions">
                    <button
                      type="button"
                      className="ft-btn ft-btn-gold"
                      disabled={saving}
                      onClick={() => onRestore(m.id)}
                    >
                      <Icon name="undo" size={16} /> Restore
                    </button>
                    {canPermanentDelete && onPermanentDelete && (
                      <button
                        type="button"
                        className="ft-btn ft-btn-danger"
                        disabled={saving}
                        onClick={() => onPermanentDelete(m)}
                      >
                        Delete Forever
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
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
