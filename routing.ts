import { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, ScrollView,
  StyleSheet, Modal, ActivityIndicator, Alert, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import * as Speech from 'expo-speech';

// ─── Languages ───
const languages = [
  { code: 'ar', name: 'العربية', nameEn: 'Arabic', flag: '🇸🇦' },
  { code: 'en', name: 'English', nameEn: 'English', flag: '🇬🇧' },
  { code: 'ur', name: 'اردو', nameEn: 'Urdu', flag: '🇵🇰' },
  { code: 'fr', name: 'Français', nameEn: 'French', flag: '🇫🇷' },
  { code: 'id', name: 'Bahasa', nameEn: 'Indonesian', flag: '🇮🇩' },
  { code: 'tr', name: 'Türkçe', nameEn: 'Turkish', flag: '🇹🇷' },
  { code: 'ms', name: 'Melayu', nameEn: 'Malay', flag: '🇲🇾' },
  { code: 'fa', name: 'فارسی', nameEn: 'Persian', flag: '🇮🇷' },
  { code: 'bn', name: 'বাংলা', nameEn: 'Bengali', flag: '🇧🇩' },
  { code: 'hi', name: 'हिन्दी', nameEn: 'Hindi', flag: '🇮🇳' },
];

// ─── Quick Phrases (Hajj-related) ───
interface QuickPhrase { ar: string; en: string; icon: string }
const quickPhrases: QuickPhrase[] = [
  { ar: 'أين المطاف؟', en: 'Where is the Tawaf area?', icon: 'navigate-circle' },
  { ar: 'أين دورات المياه؟', en: 'Where are the restrooms?', icon: 'water' },
  { ar: 'أحتاج مساعدة', en: 'I need help', icon: 'medkit' },
  { ar: 'أين ماء زمزم؟', en: 'Where is Zamzam water?', icon: 'cafe' },
  { ar: 'أنا ضائع', en: 'I am lost', icon: 'location' },
  { ar: 'أين أقرب مصعد؟', en: 'Where is the nearest elevator?', icon: 'arrow-up-circle' },
  { ar: 'كم المسافة إلى الكعبة؟', en: 'How far is the Kaaba?', icon: 'trail-sign' },
  { ar: 'أين المسعى؟', en: 'Where is the Sai area?', icon: 'walk' },
  { ar: 'أنا مريض', en: 'I am sick', icon: 'fitness' },
  { ar: 'شكراً جزيلاً', en: 'Thank you very much', icon: 'heart' },
];

// ─── Real Translation via MyMemory API (free, no key) ───
async function translateText(text: string, from: string, to: string): Promise<string> {
  const params = new URLSearchParams({
    q: text,
    langpair: `${from}|${to}`,
  });
  const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
  console.log(`[Translate] ${from} → ${to}: "${text}"`);
  console.log(`[Translate] URL: ${url}`);
  const res = await fetch(url);
  const json = await res.json();
  console.log(`[Translate] Response status: ${json.responseStatus}`);
  console.log(`[Translate] Result: ${json.responseData?.translatedText}`);
  if (json.responseStatus === 200 && json.responseData?.translatedText) {
    let result = json.responseData.translatedText;
    try { result = decodeURIComponent(result); } catch {}
    return result;
  }
  throw new Error(json.responseData?.translatedText || 'Translation failed');
}

interface HistoryItem { id: number; from: string; to: string; source: string; result: string }

export default function TranslationScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'ar' ? 'ar' : 'en';
  const isRTL = lang === 'ar';

  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [sourceLang, setSourceLang] = useState('ar');
  const [targetLang, setTargetLang] = useState('en');
  const [isTranslating, setIsTranslating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [langPicker, setLangPicker] = useState<'source' | 'target' | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState('');

  const getLang = (code: string) => languages.find(l => l.code === code);
  const getLangLabel = (code: string) => {
    const l = getLang(code);
    return l ? `${l.flag} ${l.name}` : code;
  };

  const doTranslate = useCallback(async (text?: string) => {
    const input = (text ?? sourceText).trim();
    if (!input) return;
    if (text) setSourceText(input);
    setError('');
    setIsTranslating(true);
    try {
      const result = await translateText(input, sourceLang, targetLang);
      setTranslatedText(result);
      setHistory(h => [
        { id: Date.now(), from: sourceLang, to: targetLang, source: input, result },
        ...h.slice(0, 19),
      ]);
    } catch (e: any) {
      setError(lang === 'ar' ? 'تعذرت الترجمة، تحقق من الاتصال' : 'Translation failed, check connection');
    }
    setIsTranslating(false);
  }, [sourceText, sourceLang, targetLang, lang]);

  const swap = () => {
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    setSourceText(translatedText);
    setTranslatedText(sourceText);
  };

  const copyResult = () => {
    if (!translatedText) return;
    // Use Alert as simple feedback since we can't use Clipboard from expo-secure-store
    try {
      const { setStringAsync } = require('expo-clipboard');
      setStringAsync(translatedText);
    } catch {
      // Fallback: old Clipboard API
      try {
        const RNClip = require('react-native').Clipboard;
        RNClip?.setString?.(translatedText);
      } catch {}
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const speak = (text: string, langCode: string) => {
    Speech.speak(text, { language: langCode, rate: 0.9 });
  };

  const isSourceRTL = ['ar', 'ur', 'fa'].includes(sourceLang);
  const isTargetRTL = ['ar', 'ur', 'fa'].includes(targetLang);

  return (
    <SafeAreaView style={s.safe}>
      {/* ── Header ── */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          <View style={s.headerIconWrap}>
            <Ionicons name="language" size={22} color="#fff" />
          </View>
          <Text style={s.headerTitle}>{lang === 'ar' ? 'المترجم الفوري' : 'Live Translator'}</Text>
        </View>
        <View style={s.headerBadge}>
          <View style={s.liveDot} />
          <Text style={s.headerBadgeText}>{lang === 'ar' ? 'مباشر' : 'LIVE'}</Text>
        </View>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled">

        {/* ── Language Selector ── */}
        <View style={s.langRow}>
          <TouchableOpacity style={s.langBtn} onPress={() => setLangPicker('source')}>
            <Text style={s.langBtnText}>{getLangLabel(sourceLang)}</Text>
            <Ionicons name="chevron-down" size={14} color="#64748b" />
          </TouchableOpacity>

          <TouchableOpacity style={s.swapBtn} onPress={swap} activeOpacity={0.7}>
            <Ionicons name="swap-horizontal" size={20} color="#1B5E3B" />
          </TouchableOpacity>

          <TouchableOpacity style={[s.langBtn, s.langBtnTarget]} onPress={() => setLangPicker('target')}>
            <Text style={[s.langBtnText, { color: '#1B5E3B' }]}>{getLangLabel(targetLang)}</Text>
            <Ionicons name="chevron-down" size={14} color="#1B5E3B" />
          </TouchableOpacity>
        </View>

        {/* ── Source Input ── */}
        <View style={s.card}>
          <View style={s.cardTop}>
            <Text style={s.cardLabel}>{lang === 'ar' ? 'النص المصدر' : 'Source Text'}</Text>
            <View style={s.cardActions}>
              {sourceText.length > 0 && (
                <TouchableOpacity onPress={() => { setSourceText(''); setTranslatedText(''); setError(''); }} style={s.smallBtn}>
                  <Ionicons name="close-circle" size={18} color="#94a3b8" />
                </TouchableOpacity>
              )}
              {sourceText.length > 0 && (
                <TouchableOpacity onPress={() => speak(sourceText, sourceLang)} style={s.smallBtn}>
                  <Ionicons name="volume-medium" size={18} color="#64748b" />
                </TouchableOpacity>
              )}
            </View>
          </View>
          <TextInput
            style={[s.input, { textAlign: isSourceRTL ? 'right' : 'left' }]}
            value={sourceText}
            onChangeText={(t) => { setSourceText(t); setError(''); }}
            placeholder={lang === 'ar' ? 'اكتب أو الصق النص هنا...' : 'Type or paste text here...'}
            placeholderTextColor="#cbd5e1"
            multiline
            maxLength={500}
          />
          <View style={s.inputFooter}>
            <Text style={s.charCount}>{sourceText.length}/500</Text>
          </View>
        </View>

        {/* ── Translate Button ── */}
        <TouchableOpacity
          style={[s.translateBtn, (!sourceText.trim() || isTranslating) && s.translateBtnDisabled]}
          onPress={() => doTranslate()}
          disabled={!sourceText.trim() || isTranslating}
          activeOpacity={0.8}
        >
          {isTranslating ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <>
              <Ionicons name="language" size={22} color="#fff" />
              <Text style={s.translateBtnText}>{lang === 'ar' ? 'ترجم الآن' : 'Translate Now'}</Text>
            </>
          )}
        </TouchableOpacity>

        {/* ── Error ── */}
        {error ? (
          <View style={s.errorBox}>
            <Ionicons name="alert-circle" size={16} color="#dc2626" />
            <Text style={s.errorText}>{error}</Text>
          </View>
        ) : null}

        {/* ── Result ── */}
        {translatedText ? (
          <View style={s.resultCard}>
            <View style={s.cardTop}>
              <Text style={s.resultLabel}>{lang === 'ar' ? 'الترجمة' : 'Translation'}</Text>
              <View style={s.cardActions}>
                <TouchableOpacity onPress={copyResult} style={s.smallBtn}>
                  <Ionicons name={copied ? 'checkmark-circle' : 'copy-outline'} size={18} color={copied ? '#16a34a' : '#16a34a'} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => speak(translatedText, targetLang)} style={s.smallBtn}>
                  <Ionicons name="volume-medium" size={18} color="#16a34a" />
                </TouchableOpacity>
              </View>
            </View>
            <Text style={[s.resultText, { textAlign: isTargetRTL ? 'right' : 'left' }]}>{translatedText}</Text>
          </View>
        ) : null}

        {/* ── Quick Phrases ── */}
        <Text style={s.sectionTitle}>
          <Ionicons name="flash" size={14} color="#C9A227" />
          {'  '}{lang === 'ar' ? 'عبارات سريعة للحج والعمرة' : 'Quick Hajj & Umrah Phrases'}
        </Text>
        <View style={s.phrasesGrid}>
          {quickPhrases.map((p, i) => (
            <TouchableOpacity
              key={i}
              style={s.phraseChip}
              onPress={() => {
                const text = sourceLang === 'ar' ? p.ar : p.en;
                setSourceText(text);
                doTranslate(text);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name={p.icon as any} size={14} color="#1B5E3B" />
              <Text style={s.phraseText} numberOfLines={1}>
                {lang === 'ar' ? p.ar : p.en}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── History ── */}
        {history.length > 0 && (
          <>
            <TouchableOpacity style={s.historyToggle} onPress={() => setShowHistory(!showHistory)}>
              <Ionicons name="time-outline" size={16} color="#94a3b8" />
              <Text style={s.historyToggleText}>
                {lang === 'ar' ? `سجل الترجمات (${history.length})` : `History (${history.length})`}
              </Text>
              <Ionicons name={showHistory ? 'chevron-up' : 'chevron-down'} size={14} color="#94a3b8" />
            </TouchableOpacity>

            {showHistory && history.map((h) => (
              <TouchableOpacity
                key={h.id}
                style={s.historyItem}
                onPress={() => {
                  setSourceText(h.source);
                  setTranslatedText(h.result);
                  setSourceLang(h.from);
                  setTargetLang(h.to);
                }}
                activeOpacity={0.7}
              >
                <View style={s.historyLangRow}>
                  <Text style={s.historyLangTag}>{getLang(h.from)?.flag} {h.from.toUpperCase()}</Text>
                  <Ionicons name="arrow-forward" size={10} color="#cbd5e1" />
                  <Text style={s.historyLangTag}>{getLang(h.to)?.flag} {h.to.toUpperCase()}</Text>
                </View>
                <Text style={s.historySource} numberOfLines={1}>{h.source}</Text>
                <Text style={s.historyResult} numberOfLines={1}>{h.result}</Text>
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>

      {/* ── Language Picker Modal ── */}
      <Modal visible={!!langPicker} transparent animationType="slide" onRequestClose={() => setLangPicker(null)}>
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.modalHandle} />
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>{lang === 'ar' ? 'اختر اللغة' : 'Choose Language'}</Text>
              <TouchableOpacity onPress={() => setLangPicker(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="close-circle" size={28} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <ScrollView>
              {languages.map((l) => {
                const selected = langPicker === 'source' ? sourceLang === l.code : targetLang === l.code;
                return (
                  <TouchableOpacity
                    key={l.code}
                    style={[s.modalItem, selected && s.modalItemSelected]}
                    onPress={() => {
                      if (langPicker === 'source') setSourceLang(l.code);
                      else setTargetLang(l.code);
                      setLangPicker(null);
                    }}
                  >
                    <Text style={s.modalItemFlag}>{l.flag}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.modalItemName, selected && { color: '#1B5E3B', fontWeight: '700' }]}>{l.name}</Text>
                      <Text style={s.modalItemNameEn}>{l.nameEn}</Text>
                    </View>
                    {selected && <Ionicons name="checkmark-circle" size={22} color="#1B5E3B" />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f8fafc' },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, backgroundColor: '#1B5E3B' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerIconWrap: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#ffffff20', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 19, fontWeight: '700' },
  headerBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#ffffff20', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#4ade80' },
  headerBadgeText: { color: '#4ade80', fontSize: 11, fontWeight: '700' },

  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },

  langRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 8, marginBottom: 14, gap: 6, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  langBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#f1f5f9', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 8 },
  langBtnTarget: { backgroundColor: '#1B5E3B10' },
  langBtnText: { fontWeight: '600', fontSize: 13, color: '#334155' },
  swapBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#1B5E3B15', alignItems: 'center', justifyContent: 'center' },

  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 14, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  cardLabel: { color: '#94a3b8', fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  cardActions: { flexDirection: 'row', gap: 6 },
  smallBtn: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  input: { fontSize: 17, color: '#1e293b', minHeight: 90, textAlignVertical: 'top', lineHeight: 26 },
  inputFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  charCount: { color: '#cbd5e1', fontSize: 11 },

  translateBtn: { backgroundColor: '#1B5E3B', borderRadius: 14, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 14, shadowColor: '#1B5E3B', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  translateBtnDisabled: { opacity: 0.5 },
  translateBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },

  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fef2f2', borderRadius: 10, padding: 10, marginBottom: 14 },
  errorText: { color: '#dc2626', fontSize: 13 },

  resultCard: { backgroundColor: '#f0fdf4', borderRadius: 16, padding: 14, marginBottom: 14, borderWidth: 1, borderColor: '#bbf7d0' },
  resultLabel: { color: '#16a34a', fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  resultText: { fontSize: 18, color: '#1e293b', lineHeight: 28 },

  sectionTitle: { color: '#64748b', fontWeight: '700', fontSize: 13, marginBottom: 10, marginTop: 4 },
  phrasesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  phraseChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, shadowColor: '#000', shadowOpacity: 0.02, shadowRadius: 4, elevation: 1 },
  phraseText: { color: '#334155', fontSize: 12, fontWeight: '500', maxWidth: 160 },

  historyToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14 },
  historyToggleText: { color: '#94a3b8', fontSize: 13, fontWeight: '500' },
  historyItem: { backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 8, borderLeftWidth: 3, borderLeftColor: '#1B5E3B' },
  historyLangRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  historyLangTag: { color: '#94a3b8', fontSize: 10, fontWeight: '700' },
  historySource: { color: '#1e293b', fontSize: 13, marginBottom: 2 },
  historyResult: { color: '#1B5E3B', fontSize: 13, fontWeight: '600' },

  modalOverlay: { flex: 1, backgroundColor: '#00000060', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '65%', paddingBottom: Platform.OS === 'ios' ? 34 : 16 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#e2e8f0', alignSelf: 'center', marginTop: 10, marginBottom: 4 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#1e293b' },
  modalItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, gap: 12, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  modalItemSelected: { backgroundColor: '#f0fdf4' },
  modalItemFlag: { fontSize: 22 },
  modalItemName: { fontSize: 16, color: '#334155', fontWeight: '500' },
  modalItemNameEn: { fontSize: 12, color: '#94a3b8', marginTop: 1 },
});
