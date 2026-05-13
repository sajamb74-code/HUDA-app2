import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet,
  Linking, Alert, ActivityIndicator, TextInput, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAccessToken } from '../services/api';

const GREEN = '#1B5E3B';
const RED   = '#ef4444';
const LIGHT = '#f0fdf4';
const API   = process.env.EXPO_PUBLIC_API_URL;

const CONTACTS = (t: any) => [
  { label: t('emergency.ambulance'), number: '911',       icon: 'medkit-outline',        color: '#ef4444' },
  { label: t('emergency.police'),    number: '999',       icon: 'shield-outline',        color: '#3b82f6' },
  { label: t('emergency.fire'),     number: '998',       icon: 'flame-outline',         color: '#f97316' },
  { label: t('emergency.haramSecurity'), number: '920000814', icon: 'call-outline', color: GREEN },
];

const NEARBY = (t: any, lang: string) => [
  { label: t('emergency.ambulance'), dist: lang === 'ar' ? '120م' : '120m', icon: 'car-outline' },
  { label: lang === 'ar' ? 'عيادة الطوارئ' : 'Emergency Clinic', dist: lang === 'ar' ? '250م' : '250m', icon: 'medical-outline' },
  { label: lang === 'ar' ? 'مركز أمني' : 'Security Center', dist: lang === 'ar' ? '80م' : '80m', icon: 'shield-checkmark-outline' },
];

export default function EmergencyScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'ar' ? 'ar' : 'en';
  const contacts = CONTACTS(t);
  const nearby = NEARBY(t, lang);
  const [sending,   setSending]   = useState(false);
  const [sent,      setSent]      = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [notes,     setNotes]     = useState('');
  const [type,      setType]      = useState<'medical'|'lost_person'|'fire'|'other'>('medical');

  async function sendSOS() {
    setSending(true);
    try {
      const token = await getAccessToken();
      const res   = await fetch(`${API}/emergency`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type, notes, latitude: null, longitude: null }),
      });
      if (res.ok) {
        setSent(true);
        setShowModal(false);
        setTimeout(() => setSent(false), 8000);
      } else {
        Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'تعذر إرسال الطلب، حاول مجدداً' : 'Failed to send request, try again');
      }
    } catch {
      Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'تعذر الاتصال بالخادم' : 'Cannot connect to server');
    }
    setSending(false);
  }

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>{t('emergency.title')}</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>

        {/* SOS Button */}
        {sent ? (
          <View style={s.sentBox}>
            <Ionicons name="checkmark-circle" size={52} color="#22c55e" />
            <Text style={s.sentTitle}>{t('emergency.sent')}</Text>
            <Text style={s.sentSub}>{t('emergency.sentSub')}</Text>
          </View>
        ) : (
          <TouchableOpacity style={s.sosBtn} onPress={() => setShowModal(true)} activeOpacity={0.85}>
            <Ionicons name="alert-circle" size={52} color="#fff" />
            <Text style={s.sosBtnTitle}>{t('emergency.sos')}</Text>
            <Text style={s.sosBtnSub}>{t('emergency.sosSub')}</Text>
          </TouchableOpacity>
        )}

        {/* Emergency Contacts */}
        <Text style={s.sectionTitle}>{t('emergency.contacts')}</Text>
        <View style={s.contactsGrid}>
          {contacts.map((c: any) => (
            <TouchableOpacity
              key={c.label}
              style={[s.contactCard, { borderColor: c.color + '30' }]}
              onPress={() => Linking.openURL(`tel:${c.number}`)}
            >
              <View style={[s.contactIcon, { backgroundColor: c.color + '15' }]}>
                <Ionicons name={c.icon as any} size={22} color={c.color} />
              </View>
              <Text style={s.contactLabel}>{c.label}</Text>
              <Text style={[s.contactNumber, { color: c.color }]}>{c.number}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Nearby */}
        <Text style={s.sectionTitle}>{t('emergency.nearby')}</Text>
        <View style={s.card}>
          {nearby.map((h: any, i: number) => (
            <View key={h.label} style={[s.nearbyRow, i > 0 && { borderTopWidth: 1, borderTopColor: '#f1f5f9' }]}>
              <View style={s.nearbyIcon}>
                <Ionicons name={h.icon as any} size={18} color={GREEN} />
              </View>
              <Text style={s.nearbyLabel}>{h.label}</Text>
              <View style={s.distBadge}>
                <Ionicons name="location-outline" size={11} color={GREEN} />
                <Text style={s.distText}>{h.dist}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Tips */}
        <Text style={s.sectionTitle}>{t('emergency.tips')}</Text>
        <View style={s.card}>
          {[
            t('emergency.tip1'),
            t('emergency.tip2'),
            t('emergency.tip3'),
            t('emergency.tip4'),
          ].map((tip, i) => (
            <View key={i} style={[s.tipRow, i > 0 && { borderTopWidth: 1, borderTopColor: '#f1f5f9' }]}>
              <View style={s.tipNum}><Text style={s.tipNumText}>{i + 1}</Text></View>
              <Text style={s.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* SOS Modal */}
      <Modal visible={showModal} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modal}>
            <Text style={s.modalTitle}>{t('emergency.requestHelp')}</Text>
            <Text style={s.modalSub}>{t('emergency.selectType')}</Text>

            <View style={s.typeGrid}>
              {([
                { key: 'medical', label: lang === 'ar' ? 'طبي' : 'Medical',    icon: 'medkit-outline' },
                { key: 'lost_person', label: lang === 'ar' ? 'ضائع' : 'Lost', icon: 'locate-outline' },
                { key: 'fire',    label: lang === 'ar' ? 'حريق' : 'Fire',   icon: 'flame-outline' },
                { key: 'other',   label: lang === 'ar' ? 'أخرى' : 'Other',   icon: 'ellipsis-horizontal-outline' },
              ] as const).map(t => (
                <TouchableOpacity
                  key={t.key}
                  style={[s.typeBtn, type === t.key && s.typeBtnActive]}
                  onPress={() => setType(t.key)}
                >
                  <Ionicons name={t.icon} size={20} color={type === t.key ? '#fff' : GREEN} />
                  <Text style={[s.typeBtnText, type === t.key && { color: '#fff' }]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={s.notesInput}
              placeholder="ملاحظات إضافية (اختياري)"
              value={notes}
              onChangeText={setNotes}
              multiline
              textAlign="right"
            />

            <TouchableOpacity style={s.sendBtn} onPress={sendSOS} disabled={sending}>
              {sending
                ? <ActivityIndicator color="#fff" />
                : <><Ionicons name="alert-circle" size={18} color="#fff" /><Text style={s.sendBtnText}>{lang === 'ar' ? 'إرسال طلب المساعدة' : 'Send Help Request'}</Text></>
              }
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowModal(false)}>
              <Text style={s.cancelText}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root:          { flex: 1, backgroundColor: '#f8fafc' },
  header:        { paddingHorizontal: 20, paddingVertical: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  title:         { fontSize: 20, fontWeight: '800', color: '#1e293b' },
  sosBtn:        { backgroundColor: RED, borderRadius: 24, padding: 30, alignItems: 'center', marginBottom: 24, shadowColor: RED, shadowOpacity: 0.35, shadowRadius: 20, elevation: 10 },
  sosBtnTitle:   { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 8 },
  sosBtnSub:     { color: 'rgba(255,255,255,0.8)', fontSize: 13, marginTop: 4 },
  sentBox:       { backgroundColor: '#f0fdf4', borderRadius: 24, padding: 30, alignItems: 'center', marginBottom: 24, borderWidth: 1, borderColor: '#bbf7d0' },
  sentTitle:     { fontSize: 18, fontWeight: '700', color: '#166534', marginTop: 10 },
  sentSub:       { fontSize: 13, color: '#4ade80', marginTop: 4 },
  sectionTitle:  { fontSize: 13, fontWeight: '700', color: '#94a3b8', marginBottom: 10 },
  contactsGrid:  { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  contactCard:   { width: '47%', backgroundColor: '#fff', borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 1 },
  contactIcon:   { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  contactLabel:  { fontSize: 13, fontWeight: '600', color: '#1e293b' },
  contactNumber: { fontSize: 17, fontWeight: '800', marginTop: 3 },
  card:          { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 20, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
  nearbyRow:     { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  nearbyIcon:    { width: 36, height: 36, borderRadius: 10, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center' },
  nearbyLabel:   { flex: 1, fontSize: 14, color: '#1e293b', fontWeight: '500' },
  distBadge:     { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: LIGHT, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  distText:      { color: GREEN, fontSize: 12, fontWeight: '600' },
  tipRow:        { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  tipNum:        { width: 26, height: 26, borderRadius: 13, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center' },
  tipNumText:    { color: GREEN, fontWeight: '700', fontSize: 12 },
  tipText:       { flex: 1, fontSize: 13, color: '#475569' },
  modalOverlay:  { flex: 1, backgroundColor: '#00000060', justifyContent: 'flex-end' },
  modal:         { backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, gap: 14 },
  modalTitle:    { fontSize: 20, fontWeight: '800', color: '#1e293b', textAlign: 'center' },
  modalSub:      { fontSize: 13, color: '#94a3b8', textAlign: 'center', marginTop: -8 },
  typeGrid:      { flexDirection: 'row', gap: 8 },
  typeBtn:       { flex: 1, alignItems: 'center', gap: 5, backgroundColor: LIGHT, borderRadius: 12, paddingVertical: 12 },
  typeBtnActive: { backgroundColor: RED },
  typeBtnText:   { fontSize: 12, fontWeight: '600', color: GREEN },
  notesInput:    { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 12, fontSize: 14, minHeight: 70 },
  sendBtn:       { backgroundColor: RED, borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sendBtnText:   { color: '#fff', fontWeight: '700', fontSize: 15 },
  cancelText:    { textAlign: 'center', color: '#94a3b8', paddingVertical: 4 },
});
