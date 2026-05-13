import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, SafeAreaView, ActivityIndicator,
  ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { changeLanguage } from '../../i18n/i18n';
import { updateProfile } from '../../services/authService';

interface Props {
  onDone: () => void;
}

type Gender = 'male' | 'female';

export default function CompleteProfileScreen({ onDone }: Props) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'ar';

  const [name, setName]           = useState('');
  const [gender, setGender]       = useState<Gender | null>(null);
  const [nationality, setNat]     = useState('');
  const [permitNo, setPermit]     = useState('');
  const [loading, setLoading]     = useState(false);

  async function toggleLanguage() {
    const newLang = i18n.language === 'ar' ? 'en' : 'ar';
    await changeLanguage(newLang);
  }

  async function handleSave() {
    setLoading(true);
    try {
      const fields: Record<string, any> = {};
      if (name.trim())       fields.name         = name.trim();
      if (gender)            fields.gender        = gender;
      if (nationality.trim()) fields.nationality  = nationality.trim();
      if (permitNo.trim())   fields.permit_number = permitNo.trim();
      if (Object.keys(fields).length > 0) await updateProfile(fields);
    } finally {
      setLoading(false);
      onDone();
    }
  }

  return (
    <SafeAreaView style={s.root}>
      {/* Language Toggle */}
      <TouchableOpacity style={s.langBtn} onPress={toggleLanguage}>
        <Ionicons name="globe-outline" size={18} color={GREEN} />
        <Text style={s.langBtnText}>{isRTL ? 'EN' : 'عربي'}</Text>
      </TouchableOpacity>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled">
          <Text style={[s.title, isRTL && s.rtl]}>{t('profile.completeProfile')}</Text>

          <View style={s.field}>
            <Text style={[s.label, isRTL && s.rtl]}>{t('profile.name')}</Text>
            <TextInput
              style={[s.input, isRTL && s.inputRTL]}
              value={name}
              onChangeText={setName}
              textAlign={isRTL ? 'right' : 'left'}
              placeholder={t('profile.name')}
              placeholderTextColor="#aaa"
            />
          </View>

          <View style={s.field}>
            <Text style={[s.label, isRTL && s.rtl]}>{t('profile.gender')}</Text>
            <View style={s.row}>
              {(['male', 'female'] as Gender[]).map(g => (
                <TouchableOpacity
                  key={g}
                  style={[s.chip, gender === g && s.chipActive]}
                  onPress={() => setGender(g)}
                >
                  <Text style={[s.chipText, gender === g && s.chipTextActive]}>
                    {t(`profile.${g}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={s.field}>
            <Text style={[s.label, isRTL && s.rtl]}>{t('profile.nationality')}</Text>
            <TextInput
              style={[s.input, isRTL && s.inputRTL]}
              value={nationality}
              onChangeText={setNat}
              textAlign={isRTL ? 'right' : 'left'}
              placeholder="SA"
              placeholderTextColor="#aaa"
              autoCapitalize="characters"
              maxLength={3}
            />
          </View>

          <View style={s.field}>
            <Text style={[s.label, isRTL && s.rtl]}>{t('profile.permitNumber')}</Text>
            <TextInput
              style={[s.input, isRTL && s.inputRTL]}
              value={permitNo}
              onChangeText={setPermit}
              textAlign={isRTL ? 'right' : 'left'}
              placeholder="HJ-2024-001"
              placeholderTextColor="#aaa"
            />
          </View>

          <TouchableOpacity style={[s.btn, loading && s.btnDisabled]} onPress={handleSave} disabled={loading}>
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={s.btnText}>{t('profile.save')}</Text>
            }
          </TouchableOpacity>

          <TouchableOpacity style={s.skipBtn} onPress={onDone}>
            <Text style={s.skipText}>{t('profile.skip')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const GREEN = '#1B5E3B';

const s = StyleSheet.create({
  root:          { flex: 1, backgroundColor: '#fff', position: 'relative' },
  langBtn:       { position: 'absolute', top: 50, right: 20, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f0fdf4', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, zIndex: 10 },
  langBtnText:   { fontSize: 14, fontWeight: '600', color: GREEN },
  inner:         { padding: 24, gap: 20 },
  title:         { fontSize: 22, fontWeight: 'bold', color: '#111', marginBottom: 4 },
  rtl:           { textAlign: 'right' },
  field:         { gap: 8 },
  label:         { fontSize: 14, color: '#555', fontWeight: '600' },
  input:         { borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#111' },
  inputRTL:      { textAlign: 'right' },
  row:           { flexDirection: 'row', gap: 10 },
  chip:          { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, borderWidth: 1.5, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  chipActive:    { borderColor: GREEN, backgroundColor: '#f0fdf4' },
  chipText:      { color: '#666', fontWeight: '500' },
  chipTextActive:{ color: GREEN, fontWeight: '700' },
  btn:           { backgroundColor: GREEN, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  btnDisabled:   { opacity: 0.6 },
  btnText:       { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  skipBtn:       { alignItems: 'center', paddingVertical: 8 },
  skipText:      { color: '#888', fontSize: 14 },
});
