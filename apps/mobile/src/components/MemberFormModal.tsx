import { AppIcon, IconLabel } from './AppIcon';
import * as Location from 'expo-location';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS } from '../theme/tokens';
import type {
  FamilyMember,
  Gender,
  LifeStatus,
  MemberInvitationInfo,
  MemberPlaceInfo,
  PartnershipType,
} from '../types/models';

export type MemberFormSavePayload = {
  member: Partial<FamilyMember>;
  editingId: string | null;
  profileScope: 'Self' | 'Behalf';
  referNo: string;
  shouldSaveInvite: boolean;
  places: Array<{ placeLabel: string; latitude: number; longitude: number; notes: string | null }>;
};

type MemberFormModalProps = {
  visible: boolean;
  editingMember: FamilyMember | null;
  editingInvitation?: MemberInvitationInfo | null;
  editingPlaces?: MemberPlaceInfo[];
  members: readonly FamilyMember[];
  saving: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSave: (payload: MemberFormSavePayload) => void;
};

export function MemberFormModal({
  visible,
  editingMember,
  editingInvitation,
  editingPlaces = [],
  members,
  saving,
  errorMessage,
  onClose,
  onSave,
}: MemberFormModalProps) {
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('male');
  const [status, setStatus] = useState<LifeStatus>('Living');
  const [dob, setDob] = useState('');
  const [dod, setDod] = useState('');
  const [passingPlace, setPassingPlace] = useState('');
  const [restingPlace, setRestingPlace] = useState('');
  const [causeOfDeath, setCauseOfDeath] = useState('');
  const [tribute, setTribute] = useState('');
  const [fid, setFid] = useState('');
  const [mid, setMid] = useState('');
  const [spouseId, setSpouseId] = useState('');
  const [partnershipType, setPartnershipType] = useState<PartnershipType>('Married');
  const [partnershipStartDate, setPartnershipStartDate] = useState('');
  const [partnershipEndDate, setPartnershipEndDate] = useState('');
  const [occupation, setOccupation] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [birthplace, setBirthplace] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [profileScope, setProfileScope] = useState<'Self' | 'Behalf'>('Behalf');
  const [referNo, setReferNo] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [placeNotes, setPlaceNotes] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLocalError(null);
    if (editingMember) {
      setName(editingMember.name);
      setGender(editingMember.gender);
      setStatus(editingMember.status);
      setDob(editingMember.dob);
      setDod(editingMember.dod);
      setPassingPlace(editingMember.passingPlace ?? '');
      setRestingPlace(editingMember.restingPlace ?? '');
      setCauseOfDeath(editingMember.causeOfDeath ?? '');
      setTribute(editingMember.tribute ?? '');
      setFid(editingMember.fid ?? '');
      setMid(editingMember.mid ?? '');
      const spId = editingMember.pids[0] ?? '';
      setSpouseId(spId);
      const pInfo = editingMember.partnerships?.find((p) => p.partnerId === spId);
      setPartnershipType(pInfo?.relationshipType ?? 'Married');
      setPartnershipStartDate(pInfo?.startDate ?? '');
      setPartnershipEndDate(pInfo?.endDate ?? '');
      setOccupation(editingMember.occupation);
      setBloodGroup(editingMember.bloodGroup);
      setBirthplace(editingMember.birthplace);
      setCity(editingMember.city);
      setPhone(editingMember.phone);
      setEmail(editingInvitation?.email || editingMember.email || '');
      setNotes(editingMember.notes);
      setProfileScope(editingInvitation?.profileScope ?? 'Behalf');
      setReferNo(editingInvitation?.referNo ?? '');
      const firstPlace = editingPlaces[0];
      setLat(firstPlace ? String(firstPlace.latitude) : '');
      setLng(firstPlace ? String(firstPlace.longitude) : '');
      setPlaceNotes(firstPlace?.notes ?? '');
    } else {
      setName('');
      setGender('male');
      setStatus('Living');
      setDob('');
      setDod('');
      setPassingPlace('');
      setRestingPlace('');
      setCauseOfDeath('');
      setTribute('');
      setFid('');
      setMid('');
      setSpouseId('');
      setPartnershipType('Married');
      setPartnershipStartDate('');
      setPartnershipEndDate('');
      setOccupation('');
      setBloodGroup('');
      setBirthplace('');
      setCity('');
      setPhone('');
      setEmail('');
      setNotes('');
      setProfileScope('Behalf');
      setReferNo('');
      setLat('');
      setLng('');
      setPlaceNotes('');
    }
  }, [visible, editingMember, editingInvitation, editingPlaces]);

  async function handleCaptureGps() {
    setCapturingGps(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Location permission required', 'Allow location access to capture GPS coordinates.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLat(pos.coords.latitude.toFixed(6));
      setLng(pos.coords.longitude.toFixed(6));
    } catch {
      Alert.alert('GPS unavailable', 'Could not read device location.');
    } finally {
      setCapturingGps(false);
    }
  }

  function handleSave() {
    setLocalError(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setLocalError('Enter the member full name.');
      return;
    }
    const emailTrimmed = email.trim();
    if (profileScope === 'Self' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      setLocalError('Enter a valid email address for Self validation.');
      return;
    }
    if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      setLocalError('Enter a valid email address.');
      return;
    }

    const places: MemberFormSavePayload['places'] = [];
    if (lat.trim() || lng.trim()) {
      const la = Number(lat.trim());
      const ln = Number(lng.trim());
      if (!Number.isFinite(la) || la < -90 || la > 90 || !Number.isFinite(ln) || ln < -180 || ln > 180) {
        setLocalError('Latitude must be between -90 and 90 and longitude between -180 and 180.');
        return;
      }
      places.push({ placeLabel: 'Current Home', latitude: la, longitude: ln, notes: placeNotes.trim() || null });
    }

    const deceased = status === 'Deceased';
    onSave({
      editingId: editingMember?.id ?? null,
      profileScope,
      referNo: referNo.trim().toUpperCase(),
      shouldSaveInvite: !deceased && (emailTrimmed.length > 0 || profileScope === 'Behalf' || referNo.trim().length > 0),
      places,
      member: {
        name: trimmedName,
        gender,
        status,
        dob: dob.trim() || '',
        dod: deceased ? dod.trim() || '' : '',
        passingPlace: deceased ? passingPlace.trim() : '',
        restingPlace: deceased ? restingPlace.trim() : '',
        causeOfDeath: deceased ? causeOfDeath.trim() : '',
        tribute: deceased ? tribute.trim() : '',
        fid: fid || null,
        mid: mid || null,
        pids: spouseId ? [spouseId] : [],
        partnerships: spouseId
          ? [
              {
                partnerId: spouseId,
                relationshipType: partnershipType,
                startDate: partnershipStartDate.trim(),
                endDate: partnershipEndDate.trim(),
                isCurrent: partnershipType === 'Married' || partnershipType === 'Partner',
              },
            ]
          : [],
        occupation: occupation.trim(),
        bloodGroup: bloodGroup.trim(),
        birthplace: birthplace.trim(),
        city: city.trim(),
        phone: phone.trim(),
        email: emailTrimmed,
        notes: notes.trim(),
      },
    });
  }

  const otherMembers = members.filter((m) => m.id !== editingMember?.id);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.modalCard}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{editingMember ? 'Edit Family Member' : 'Add Family Member'}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close member form" hitSlop={8}>
              <AppIcon name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {(localError || errorMessage) && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{localError || errorMessage}</Text>
              </View>
            )}

            <Text style={styles.label}>Full Name *</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g., Rohan Kulkarni" />

            <Text style={styles.label}>Gender</Text>
            <View style={styles.rowChips}>
              {(['male', 'female', 'other'] as const).map((g) => (
                <Pressable key={g} style={[styles.chip, gender === g && styles.chipActive]} onPress={() => setGender(g)}>
                  <Text style={[styles.chipText, gender === g && styles.chipTextActive]}>{g}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Life Status</Text>
            <View style={styles.rowChips}>
              {(['Living', 'Deceased'] as const).map((st) => (
                <Pressable key={st} style={[styles.chip, status === st && styles.chipActive]} onPress={() => setStatus(st)}>
                  <Text style={[styles.chipText, status === st && styles.chipTextActive]}>{st}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Date of Birth (YYYY-MM-DD)</Text>
            <TextInput style={styles.input} value={dob} onChangeText={setDob} placeholder="1990-05-15" />

            {status === 'Deceased' && (
              <View style={styles.memorialBox}>
                <Text style={styles.sectionHeading}>Memorial Details</Text>
                <TextInput style={styles.input} value={dod} onChangeText={setDod} placeholder="Date of Passing (YYYY-MM-DD)" />
                <TextInput style={styles.input} value={passingPlace} onChangeText={setPassingPlace} placeholder="Place of passing" />
                <TextInput style={styles.input} value={restingPlace} onChangeText={setRestingPlace} placeholder="Resting / memorial place" />
                <TextInput style={styles.input} value={causeOfDeath} onChangeText={setCauseOfDeath} placeholder="Cause of passing (optional)" />
                <TextInput style={styles.input} value={tribute} onChangeText={setTribute} placeholder="Remembrance tribute quote" multiline />
              </View>
            )}

            <Text style={styles.sectionHeading}>Family Connections</Text>
            <Text style={styles.label}>Father</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <Pressable style={[styles.chip, !fid && styles.chipActive]} onPress={() => setFid('')}>
                <Text style={[styles.chipText, !fid && styles.chipTextActive]}>None</Text>
              </Pressable>
              {otherMembers.filter((m) => m.gender !== 'female').map((m) => (
                <Pressable key={`f-${m.id}`} style={[styles.chip, fid === m.id && styles.chipActive]} onPress={() => setFid(m.id)}>
                  <Text style={[styles.chipText, fid === m.id && styles.chipTextActive]}>{m.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.label}>Mother</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <Pressable style={[styles.chip, !mid && styles.chipActive]} onPress={() => setMid('')}>
                <Text style={[styles.chipText, !mid && styles.chipTextActive]}>None</Text>
              </Pressable>
              {otherMembers.filter((m) => m.gender !== 'male').map((m) => (
                <Pressable key={`m-${m.id}`} style={[styles.chip, mid === m.id && styles.chipActive]} onPress={() => setMid(m.id)}>
                  <Text style={[styles.chipText, mid === m.id && styles.chipTextActive]}>{m.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.label}>Spouse / Partner</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <Pressable style={[styles.chip, !spouseId && styles.chipActive]} onPress={() => setSpouseId('')}>
                <Text style={[styles.chipText, !spouseId && styles.chipTextActive]}>None</Text>
              </Pressable>
              {otherMembers.map((m) => (
                <Pressable key={`sp-${m.id}`} style={[styles.chip, spouseId === m.id && styles.chipActive]} onPress={() => setSpouseId(m.id)}>
                  <Text style={[styles.chipText, spouseId === m.id && styles.chipTextActive]}>{m.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {spouseId !== '' && (
              <View style={styles.memorialBox}>
                <Text style={styles.label}>Partnership Type</Text>
                <View style={styles.rowChips}>
                  {(['Married', 'Partner', 'Divorced', 'Widowed'] as const).map((pt) => (
                    <Pressable key={pt} style={[styles.chip, partnershipType === pt && styles.chipActive]} onPress={() => setPartnershipType(pt)}>
                      <Text style={[styles.chipText, partnershipType === pt && styles.chipTextActive]}>{pt}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput style={styles.input} value={partnershipStartDate} onChangeText={setPartnershipStartDate} placeholder="Start Date (YYYY-MM-DD)" />
                <TextInput style={styles.input} value={partnershipEndDate} onChangeText={setPartnershipEndDate} placeholder="End Date (optional YYYY-MM-DD)" />
              </View>
            )}

            <Text style={styles.label}>Occupation</Text>
            <TextInput style={styles.input} value={occupation} onChangeText={setOccupation} placeholder="Occupation" />
            <Text style={styles.label}>Blood Group</Text>
            <TextInput style={styles.input} value={bloodGroup} onChangeText={setBloodGroup} placeholder="e.g., O+" />
            <Text style={styles.label}>Birthplace &amp; Current City</Text>
            <TextInput style={styles.input} value={birthplace} onChangeText={setBirthplace} placeholder="Birthplace" />
            <TextInput style={styles.input} value={city} onChangeText={setCity} placeholder="Current city" />
            <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Phone" keyboardType="phone-pad" />

            {status !== 'Deceased' && (
              <View style={styles.memorialBox}>
                <Text style={styles.sectionHeading}>Email Validation &amp; ReferNo Invite</Text>
                <View style={styles.rowChips}>
                  {(['Self', 'Behalf'] as const).map((sc) => (
                    <Pressable key={sc} style={[styles.chip, profileScope === sc && styles.chipActive]} onPress={() => setProfileScope(sc)}>
                      <Text style={[styles.chipText, profileScope === sc && styles.chipTextActive]}>
                        {sc === 'Self' ? 'For Myself' : 'On Behalf (Invite)'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" />
                {profileScope === 'Behalf' && (
                  <TextInput style={styles.input} value={referNo} onChangeText={(t) => setReferNo(t.toUpperCase())} placeholder="Custom ReferNo (blank = auto)" />
                )}
              </View>
            )}

            <View style={styles.gpsBox}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={styles.sectionHeading}>Saved GPS Location</Text>
                <Pressable style={styles.gpsBtn} onPress={() => void handleCaptureGps()} disabled={capturingGps}>
                  <IconLabel icon="pin" size={15} textStyle={styles.gpsBtnText}>{capturingGps ? 'Locating…' : 'Use Current GPS'}</IconLabel>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[styles.input, { flex: 1 }]} value={lat} onChangeText={setLat} placeholder="Latitude" keyboardType="numeric" />
                <TextInput style={[styles.input, { flex: 1 }]} value={lng} onChangeText={setLng} placeholder="Longitude" keyboardType="numeric" />
              </View>
              <TextInput style={styles.input} value={placeNotes} onChangeText={setPlaceNotes} placeholder="Address / landmark note" />
            </View>

            <Text style={styles.label}>Notes</Text>
            <TextInput style={styles.input} value={notes} onChangeText={setNotes} placeholder="Biography or notes" multiline />
          </ScrollView>

          <View style={styles.footer}>
            <Pressable style={styles.cancelBtn} onPress={onClose} disabled={saving}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={styles.saveBtn} onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.saveText}>Save Member</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,34,61,0.5)', justifyContent: 'flex-end' },
  modalCard: { maxHeight: '92%', backgroundColor: COLORS.bgCream, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  header: { backgroundColor: COLORS.navy, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  body: { padding: 16, gap: 6 },
  sectionHeading: { color: COLORS.goldDark, fontSize: 12, fontWeight: '800', marginTop: 6, marginBottom: 4 },
  label: { color: COLORS.navy, fontSize: 12.5, fontWeight: '700', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#D6CBB8',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#fff',
    color: COLORS.navy,
    fontSize: 14,
    marginBottom: 8,
  },
  rowChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff', marginRight: 6 },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.navy, textTransform: 'capitalize' },
  chipTextActive: { color: COLORS.gold },
  memorialBox: { backgroundColor: COLORS.bgSoft, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: COLORS.border, marginBottom: 8 },
  gpsBox: { backgroundColor: COLORS.bgSoft, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: COLORS.border, marginBottom: 8 },
  gpsBtn: { backgroundColor: COLORS.navy, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6 },
  gpsBtnText: { color: COLORS.gold, fontSize: 11.5, fontWeight: '800' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: 10, padding: 10, marginBottom: 8 },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '700' },
  footer: { flexDirection: 'row', gap: 10, padding: 14, backgroundColor: '#fff', borderTopWidth: 1, borderColor: COLORS.border },
  cancelBtn: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border },
  cancelText: { color: COLORS.navy, fontWeight: '700' },
  saveBtn: { flex: 1, backgroundColor: COLORS.gold, borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  saveText: { color: COLORS.navy, fontWeight: '800', fontSize: 15 },
});
