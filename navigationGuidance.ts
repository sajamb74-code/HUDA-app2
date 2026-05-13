import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Switch, ActivityIndicator, Alert, DeviceEventEmitter, Modal, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { getAccessToken, clearTokens } from '../services/api';

const GREEN = '#1B5E3B';
const LIGHT = '#f0fdf4';

const USER_TYPE: Record<string, Record<string, string>> = {
  ar: { hajj: 'حاج', umrah: 'معتمر', visitor: 'زائر' },
  en: { hajj: 'Pilgrim', umrah: 'Umrah', visitor: 'Visitor' },
};
const GENDER: Record<string, Record<string, string>> = {
  ar: { male: 'ذكر', female: 'أنثى' },
  en: { male: 'Male', female: 'Female' },
};

type Gender = 'male' | 'female';
type UserType = 'hajj' | 'umrah' | 'visitor';

export default function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const lang = i18n.language === 'ar' ? 'ar' : 'en';
  const [user,    setUser]    = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notifs,  setNotifs]  = useState(true);

  // Edit modal state
  const [editVisible, setEditVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGender, setEditGender] = useState<Gender | ''>('');
  const [editNationality, setEditNationality] = useState('');
  const [editPermit, setEditPermit] = useState('');
  const [editUserType, setEditUserType] = useState<UserType>('visitor');
  const [saving, setSaving] = useState(false);

  const fetchProfile = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const res   = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        setUser(json.data);
      }
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { fetchProfile(); }, [fetchProfile]);

  function openEdit() {
    setEditName(user?.name ?? '');
    setEditGender(user?.gender ?? '');
    setEditNationality(user?.nationality ?? '');
    setEditPermit(user?.permit_number ?? '');
    setEditUserType(user?.user_type ?? 'visitor');
    setEditVisible(true);
  }

  async function handleSaveProfile() {
    setSaving(true);
    try {
      const token = await getAccessToken();
      const fields: Record<string, any> = {};
      if (editName.trim()) fields.name = editName.trim();
      if (editGender) fields.gender = editGender;
      if (editNationality.trim()) fields.nationality = editNationality.trim();
      if (editPermit.trim()) fields.permit_number = editPermit.trim();
      if (editUserType) fields.user_type = editUserType;

      const res = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/users/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(fields),
      });
      if (res.ok) {
        const json = await res.json();
        setUser(json.data);
        setEditVisible(false);
        Alert.alert('', lang === 'ar' ? 'تم حفظ البيانات بنجاح' : 'Profile updated successfully');
      } else {
        Alert.alert('', lang === 'ar' ? 'فشل في الحفظ' : 'Failed to save');
      }
    } catch {
      Alert.alert('', lang === 'ar' ? 'تعذر الاتصال بالخادم' : 'Network error');
    }
    setSaving(false);
  }

  async function handleLogout() {
    Alert.alert(t('profile.logout'), t('profile.logoutConfirm'), [
      { text: t('profile.cancel'), style: 'cancel' },
      { text: t('profile.exit'), style: 'destructive', onPress: async () => { await clearTokens(); DeviceEventEmitter.emit('logout'); } },
    ]);
  }

  const initials = user?.name ? user.name.split(' ').map((w: string) => w[0]).slice(0, 2).join('') : (lang === 'ar' ? '؟' : '?');

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>{t('profile.title')}</Text>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={GREEN} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>

          {/* Avatar */}
          <View style={s.avatarSection}>
            <View style={s.avatar}>
              <Text style={s.avatarText}>{initials}</Text>
            </View>
            <Text style={s.name}>{user?.name ?? '—'}</Text>
            <Text style={s.phone}>{user?.phone ?? ''}</Text>
            <View style={s.typeBadge}>
              <Ionicons name="shield-checkmark" size={13} color={GREEN} />
              <Text style={s.typeBadgeText}>
                {USER_TYPE[lang][user?.user_type] ?? user?.user_type ?? '—'} · 2026
              </Text>
            </View>
          </View>

          {/* Edit Profile Button */}
          <TouchableOpacity style={s.editBtn} onPress={openEdit}>
            <Ionicons name="create-outline" size={18} color="#fff" />
            <Text style={s.editBtnText}>{lang === 'ar' ? 'تعديل البيانات' : 'Edit Profile'}</Text>
          </TouchableOpacity>

          {/* Info Card */}
          <View style={s.card}>
            {[
              { icon: 'person-outline',      label: t('profile.name'),          value: user?.name ?? '—' },
              { icon: 'call-outline',         label: lang === 'ar' ? 'الجوال' : 'Phone',         value: user?.phone ?? '—' },
              { icon: 'male-female-outline',  label: t('profile.gender'),          value: GENDER[lang][user?.gender] ?? '—' },
              { icon: 'flag-outline',         label: lang === 'ar' ? 'الجنسية' : 'Nationality',        value: user?.nationality ?? '—' },
              { icon: 'card-outline',         label: lang === 'ar' ? 'رقم التصريح' : 'Permit No.',    value: user?.permit_number ?? '—' },
              { icon: 'language-outline',     label: t('profile.language'),          value: user?.language === 'ar' ? 'العربية' : 'English' },
            ].map(item => (
              <View key={item.label} style={s.infoRow}>
                <View style={s.infoIcon}>
                  <Ionicons name={item.icon as any} size={16} color={GREEN} />
                </View>
                <Text style={s.infoLabel}>{item.label}</Text>
                <Text style={s.infoValue}>{item.value}</Text>
              </View>
            ))}
          </View>

          {/* Settings */}
          <Text style={s.sectionTitle}>{t('profile.settings')}</Text>
          <View style={s.card}>
            <View style={s.settingRow}>
              <View style={s.infoIcon}><Ionicons name="notifications-outline" size={16} color={GREEN} /></View>
              <Text style={s.settingLabel}>{t('profile.notifications')}</Text>
              <Switch
                value={notifs}
                onValueChange={setNotifs}
                trackColor={{ false: '#e2e8f0', true: GREEN }}
                thumbColor="#fff"
              />
            </View>
            <View style={[s.settingRow, { borderTopWidth: 1, borderTopColor: '#f1f5f9', marginTop: 4, paddingTop: 12 }]}>
              <View style={s.infoIcon}><Ionicons name="language-outline" size={16} color={GREEN} /></View>
              <Text style={s.settingLabel}>{t('profile.language')}</Text>
              <TouchableOpacity
                onPress={() => i18n.changeLanguage(i18n.language === 'ar' ? 'en' : 'ar')}
                style={s.langToggle}
              >
                <Text style={s.langToggleText}>{i18n.language === 'ar' ? 'AR' : 'EN'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Menu */}
          <Text style={s.sectionTitle}>{t('profile.links')}</Text>
          <View style={s.card}>
            {[
              { icon: 'help-circle-outline', label: t('profile.help') },
              { icon: 'document-text-outline', label: lang === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy' },
              { icon: 'star-outline', label: lang === 'ar' ? 'تقييم التطبيق' : 'Rate App' },
            ].map((item, i) => (
              <TouchableOpacity
                key={item.label}
                style={[s.menuRow, i > 0 && { borderTopWidth: 1, borderTopColor: '#f1f5f9' }]}
              >
                <View style={s.infoIcon}><Ionicons name={item.icon as any} size={16} color={GREEN} /></View>
                <Text style={s.menuLabel}>{item.label}</Text>
                <Ionicons name="chevron-back" size={16} color="#94a3b8" />
              </TouchableOpacity>
            ))}
          </View>

          {/* Staff Dashboard - only for staff users */}
          {user?.is_staff && (
            <TouchableOpacity
              style={s.staffBtn}
              onPress={() => navigation.navigate('StaffDashboard')}
            >
              <Ionicons name="shield-checkmark" size={18} color="#fff" />
              <Text style={s.staffBtnText}>{lang === 'ar' ? 'بوابة رجال الطوارئ' : 'Staff Emergency Portal'}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={18} color="#ef4444" />
            <Text style={s.logoutText}>{t('profile.logout')}</Text>
          </TouchableOpacity>
          <Text style={s.version}>{t('profile.version')}</Text>
        </ScrollView>
      )}

      {/* ── Edit Profile Modal ── */}
      <Modal visible={editVisible} animationType="slide" transparent onRequestClose={() => setEditVisible(false)}>
        <View style={s.modalOverlay}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalKeyboard}>
            <View style={s.modalSheet}>
              <View style={s.modalHandle} />
              <View style={s.modalHeader}>
                <Text style={s.modalTitle}>{lang === 'ar' ? 'تعديل البيانات' : 'Edit Profile'}</Text>
                <TouchableOpacity onPress={() => setEditVisible(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Ionicons name="close-circle" size={28} color="#94a3b8" />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={s.modalContent} keyboardShouldPersistTaps="handled">
                {/* Name */}
                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>{lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}</Text>
                  <TextInput
                    style={s.fieldInput}
                    value={editName}
                    onChangeText={setEditName}
                    placeholder={lang === 'ar' ? 'أدخل اسمك' : 'Enter your name'}
                    placeholderTextColor="#cbd5e1"
                    textAlign={lang === 'ar' ? 'right' : 'left'}
                  />
                </View>

                {/* Gender */}
                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>{lang === 'ar' ? 'الجنس' : 'Gender'}</Text>
                  <View style={s.chipRow}>
                    {(['male', 'female'] as Gender[]).map(g => (
                      <TouchableOpacity
                        key={g}
                        style={[s.chip, editGender === g && s.chipActive]}
                        onPress={() => setEditGender(g)}
                      >
                        <Ionicons name={g === 'male' ? 'male' : 'female'} size={16} color={editGender === g ? '#fff' : GREEN} />
                        <Text style={[s.chipText, editGender === g && s.chipTextActive]}>
                          {GENDER[lang][g]}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* User Type */}
                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>{lang === 'ar' ? 'نوع الزيارة' : 'Visit Type'}</Text>
                  <View style={s.chipRow}>
                    {(['hajj', 'umrah', 'visitor'] as UserType[]).map(ut => (
                      <TouchableOpacity
                        key={ut}
                        style={[s.chip, editUserType === ut && s.chipActive]}
                        onPress={() => setEditUserType(ut)}
                      >
                        <Text style={[s.chipText, editUserType === ut && s.chipTextActive]}>
                          {USER_TYPE[lang][ut]}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Nationality */}
                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>{lang === 'ar' ? 'الجنسية' : 'Nationality'}</Text>
                  <TextInput
                    style={s.fieldInput}
                    value={editNationality}
                    onChangeText={setEditNationality}
                    placeholder={lang === 'ar' ? 'مثال: سعودي' : 'e.g. Saudi'}
                    placeholderTextColor="#cbd5e1"
                    textAlign={lang === 'ar' ? 'right' : 'left'}
                  />
                </View>

                {/* Permit Number */}
                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>{lang === 'ar' ? 'رقم التصريح' : 'Permit Number'}</Text>
                  <TextInput
                    style={s.fieldInput}
                    value={editPermit}
                    onChangeText={setEditPermit}
                    placeholder="HJ-2026-001"
                    placeholderTextColor="#cbd5e1"
                    textAlign="left"
                  />
                </View>

                {/* Save Button */}
                <TouchableOpacity
                  style={[s.saveBtn, saving && { opacity: 0.6 }]}
                  onPress={handleSaveProfile}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle" size={20} color="#fff" />
                      <Text style={s.saveBtnText}>{lang === 'ar' ? 'حفظ التغييرات' : 'Save Changes'}</Text>
                    </>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root:          { flex: 1, backgroundColor: '#f8fafc' },
  header:        { paddingHorizontal: 20, paddingVertical: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  title:         { fontSize: 20, fontWeight: '800', color: '#1e293b' },
  avatarSection: { alignItems: 'center', paddingVertical: 24 },
  avatar:        { width: 80, height: 80, borderRadius: 40, backgroundColor: LIGHT, borderWidth: 3, borderColor: GREEN, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  avatarText:    { color: GREEN, fontSize: 28, fontWeight: '800' },
  name:          { fontSize: 20, fontWeight: '700', color: '#1e293b' },
  phone:         { fontSize: 13, color: '#94a3b8', marginTop: 3 },
  typeBadge:     { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: LIGHT, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, marginTop: 10, borderWidth: 1, borderColor: '#bbf7d0' },
  typeBadgeText: { color: GREEN, fontSize: 12, fontWeight: '600' },
  editBtn:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: GREEN, borderRadius: 14, padding: 13, marginBottom: 16 },
  editBtnText:   { color: '#fff', fontWeight: '700', fontSize: 15 },
  card:          { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 16, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  sectionTitle:  { fontSize: 13, fontWeight: '700', color: '#94a3b8', marginBottom: 8, textAlign: 'right', textTransform: 'uppercase', letterSpacing: 0.5 },
  infoRow:       { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  infoIcon:      { width: 30, height: 30, borderRadius: 8, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center' },
  infoLabel:     { flex: 1, fontSize: 13, color: '#64748b' },
  infoValue:     { fontSize: 13, fontWeight: '600', color: '#1e293b' },
  settingRow:    { flexDirection: 'row', alignItems: 'center', gap: 10 },
  settingLabel:  { flex: 1, fontSize: 14, color: '#1e293b' },
  langToggle:    { backgroundColor: LIGHT, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8 },
  langToggleText:{ color: GREEN, fontWeight: '700', fontSize: 13 },
  menuRow:       { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  menuLabel:     { flex: 1, fontSize: 14, color: '#1e293b' },
  staffBtn:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: GREEN, borderRadius: 14, padding: 14, marginBottom: 12 },
  staffBtnText:  { color: '#fff', fontWeight: '700', fontSize: 15 },
  logoutBtn:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#fff1f2', borderRadius: 14, padding: 14, marginBottom: 12 },
  logoutText:    { color: '#ef4444', fontWeight: '700', fontSize: 15 },
  version:       { textAlign: 'center', fontSize: 11, color: '#cbd5e1', marginBottom: 8 },

  // Edit Modal Styles
  modalOverlay:  { flex: 1, backgroundColor: '#00000060', justifyContent: 'flex-end' },
  modalKeyboard: { flex: 1, justifyContent: 'flex-end' },
  modalSheet:    { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '85%', paddingBottom: Platform.OS === 'ios' ? 34 : 16 },
  modalHandle:   { width: 40, height: 4, borderRadius: 2, backgroundColor: '#e2e8f0', alignSelf: 'center', marginTop: 10, marginBottom: 4 },
  modalHeader:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  modalTitle:    { fontSize: 18, fontWeight: '700', color: '#1e293b' },
  modalContent:  { padding: 20, gap: 18 },

  fieldGroup:    { gap: 8 },
  fieldLabel:    { fontSize: 13, fontWeight: '600', color: '#64748b' },
  fieldInput:    { borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#1e293b', backgroundColor: '#f8fafc' },

  chipRow:       { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  chip:          { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1.5, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  chipActive:    { borderColor: GREEN, backgroundColor: GREEN },
  chipText:      { color: '#64748b', fontWeight: '600', fontSize: 13 },
  chipTextActive:{ color: '#fff' },

  saveBtn:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: GREEN, borderRadius: 14, paddingVertical: 16, marginTop: 8 },
  saveBtnText:   { color: '#fff', fontWeight: '700', fontSize: 16 },
});
