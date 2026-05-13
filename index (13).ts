import {
  ScrollView, View, Text, TouchableOpacity,
  StatusBar, StyleSheet, Dimensions, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const { width } = Dimensions.get('window');
const GREEN = '#1B5E3B';
const LIGHT = '#f0fdf4';

const quickActions = (lang: string) => [
  { icon: 'map-outline',          label: lang === 'ar' ? 'التنقل' : 'Navigation', screen: 'Navigation',   color: GREEN,     bg: LIGHT },
  { icon: 'people-outline',       label: lang === 'ar' ? 'مجموعتي' : 'My Group', screen: 'Groups',        color: '#7C3AED', bg: '#f5f3ff' },
  { icon: 'compass-outline',      label: 'AR',                                     screen: 'AR', color: '#0369A1', bg: '#eff6ff' },
  { icon: 'alert-circle-outline', label: lang === 'ar' ? 'طوارئ' : 'Emergency',   screen: 'Emergency',    color: '#DC2626', bg: '#fff1f2' },
];

const PRAYER_NAMES: Record<string, Record<string, string>> = {
  ar: { Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' },
  en: { Fajr: 'Fajr', Dhuhr: 'Dhuhr', Asr: 'Asr', Maghrib: 'Maghrib', Isha: 'Isha' },
};

const USER_TYPE_LABEL: Record<string, Record<string, string>> = {
  ar: { hajj: 'حاج', umrah: 'معتمر', visitor: 'زائر' },
  en: { hajj: 'Pilgrim', umrah: 'Umrah', visitor: 'Visitor' },
};

const GREETING: Record<string, string> = {
  ar: 'مرحباً',
  en: 'Welcome,',
};

interface Prayer  { name: string; time: string; next?: boolean }
interface CrowdItem { zone_ar: string; pct: number; color: string }

const AZKAR = [
  { ar: 'لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ، لَبَّيْكَ لَا شَرِيكَ لَكَ لَبَّيْكَ، إِنَّ الْحَمْدَ وَالنِّعْمَةَ لَكَ وَالْمُلْكَ لَا شَرِيكَ لَك', en: 'Here I am O Allah, here I am. Here I am, You have no partner, here I am. Verily all praise, grace and sovereignty belong to You. You have no partner.', category_ar: 'التلبية', category_en: 'Talbiyah' },
  { ar: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ', en: 'Glory be to Allah and His is the praise, Glory be to Allah the Almighty.', category_ar: 'تسبيح', category_en: 'Tasbih' },
  { ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَة', en: 'O Allah, I ask You for pardon and well-being in this life and the next.', category_ar: 'دعاء', category_en: 'Dua' },
  { ar: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', en: 'Our Lord, give us good in this world and good in the Hereafter, and protect us from the torment of the Fire.', category_ar: 'دعاء الطواف', category_en: 'Tawaf Dua' },
  { ar: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', en: 'There is no god but Allah alone, He has no partner, to Him belongs all sovereignty and praise, and He is over all things capable.', category_ar: 'ذكر', category_en: 'Dhikr' },
  { ar: 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ الَّذِي لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ وَأَتُوبُ إِلَيْهِ', en: 'I seek forgiveness from Allah the Almighty, there is no god but He, the Living, the Self-Subsisting, and I repent to Him.', category_ar: 'استغفار', category_en: 'Istighfar' },
  { ar: 'اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّد', en: 'O Allah, send blessings and peace upon our Prophet Muhammad.', category_ar: 'صلاة على النبي', category_en: 'Salawat' },
  { ar: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ', en: 'Allah is sufficient for us and He is the best Disposer of affairs.', category_ar: 'توكل', category_en: 'Tawakkul' },
];

function crowdColor(pct: number) {
  if (pct >= 80) return '#DC2626';
  if (pct >= 55) return '#EA580C';
  return '#16A34A';
}

function nextPrayer(prayers: Prayer[]): Prayer[] {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  let found = false;
  return prayers.map(p => {
    const [h, m] = p.time.split(':').map(Number);
    const pMins  = h * 60 + m;
    if (!found && pMins > mins) { found = true; return { ...p, next: true }; }
    return { ...p, next: false };
  });
}



export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const { i18n } = useTranslation();
  const lang = i18n.language === 'ar' ? 'ar' : 'en';
  const [prayers,   setPrayers]   = useState<Prayer[]>([]);
  const [crowd,     setCrowd]     = useState<CrowdItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [prayersLoaded, setPrayersLoaded] = useState(false);
  const [userName,  setUserName]  = useState<string>('');
  const [userType,  setUserType]  = useState<string>('');
  const [azkarIndex, setAzkarIndex] = useState(0);

  const fetchAll = useCallback(async () => {
    const API = process.env.EXPO_PUBLIC_API_URL;
    const TIMEOUT = 5000; // 5 seconds timeout

    // Helper: fetch with timeout
    const fetchWithTimeout = (url: string, opts?: RequestInit) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT);
      return fetch(url, { ...opts, signal: controller.signal })
        .finally(() => clearTimeout(timer));
    };

    // Profile (optional - silent fail)
    const token = await (await import('../services/api')).getAccessToken();
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        const profileRes = await fetchWithTimeout(`${API}/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (profileRes.ok) {
          const profileJson = await profileRes.json();
          setUserName(profileJson.data?.name ?? '');
          setUserType(profileJson.data?.user_type ?? payload.user_type ?? '');
        }
      } catch {}
    }

    // Prayer times + Crowd (parallel with timeout)
    const [prayerRes, crowdRes] = await Promise.allSettled([
      fetchWithTimeout('https://api.aladhan.com/v1/timingsByCity?city=Makkah&country=SA&method=4'),
      fetchWithTimeout(`${API}/home/crowd`),
    ]);

    // Prayer times
    if (prayerRes.status === 'fulfilled' && prayerRes.value.ok) {
      try {
        const json = await prayerRes.value.json();
        const t    = json.data?.timings ?? {};
        const list = ['Fajr','Dhuhr','Asr','Maghrib','Isha'].map(k => ({
          name: PRAYER_NAMES[lang][k],
          time: (t[k] ?? '00:00').substring(0, 5),
        }));
        setPrayers(nextPrayer(list));
      } catch (e) { console.log('prayer parse error', e); }
    }
    setPrayersLoaded(true);

    // Crowd data (optional)
    if (crowdRes.status === 'fulfilled' && crowdRes.value.ok) {
      try {
        const json = await crowdRes.value.json();
        setCrowd((json.data ?? []).map((c: any) => ({
          zone_ar: c.zone_ar,
          pct:     c.pct,
          color:   crowdColor(c.pct),
        })));
      } catch (e) { console.log('crowd parse error', e); }
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Auto-rotate azkar every 15 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setAzkarIndex(prev => (prev + 1) % AZKAR.length);
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  async function onRefresh() {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />

      {/* ── Header ── */}
      <View style={s.header}>
        <View>
          <Text style={s.logo}>هُدى</Text>
          <Text style={s.logoSub}>{lang === 'ar' ? 'الحرم المكي الشريف' : 'The Holy Mosque of Mecca'}</Text>
        </View>
        <TouchableOpacity style={s.notifBtn}>
          <Ionicons name="notifications-outline" size={22} color={GREEN} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
      >

        {/* ── Hero Card ── */}
        <LinearGradient
          colors={[GREEN, '#2D7A52']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={s.hero}
        >
          <Text style={s.heroLabel}>
            {userType
              ? `${GREETING[lang]} ${USER_TYPE_LABEL[lang][userType] ?? userType}${userName ? ' ' + userName.split(' ')[0] : ''}`
              : lang === 'ar' ? 'مرحباً بالحجاج والمعتمرين' : 'Welcome to Huda'}
          </Text>
          <Text style={s.heroTitle}>{lang === 'ar' ? 'تعلّم. تنقّل. لبّيك.' : 'Learn. Navigate. Labbayk.'}</Text>
          <View style={s.heroBadgeRow}>
            <View style={s.heroBadge}>
              <Ionicons name="people" size={13} color={GREEN} />
              <Text style={s.heroBadgeText}>{lang === 'ar' ? '٢.٣ مليون حاج اليوم' : '2.3M Pilgrims today'}</Text>
            </View>
            {prayers.find(p => p.next) && (
              <View style={[s.heroBadge, { backgroundColor: '#fef9c3' }]}>
                <Ionicons name="time-outline" size={13} color="#92400e" />
                <Text style={[s.heroBadgeText, { color: '#92400e' }]}>
                  {prayers.find(p => p.next)!.name} · {prayers.find(p => p.next)!.time}
                </Text>
              </View>
            )}
          </View>
        </LinearGradient>

        {/* ── Live Alert ── */}
        <View style={s.alert}>
          <View style={s.alertDot} />
          <Text style={s.alertText} numberOfLines={1}>
            {lang === 'ar' ? '⚡ ازدحام في المطاف ٨٥٪ · استخدم الطوابق العليا' : '⚡ Tawaf crowded 85% · Use upper floors'}
          </Text>
        </View>

        {/* ── Quick Actions ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{lang === 'ar' ? 'وصول سريع' : 'Quick Access'}</Text>
          <View style={s.actionsGrid}>
            {quickActions(lang).map((a: any) => (
              <TouchableOpacity
                key={a.label}
                style={[s.actionCard, { backgroundColor: a.bg }]}
                onPress={() => navigation.navigate(a.screen as any)}
                activeOpacity={0.75}
              >
                <View style={[s.actionIcon, { backgroundColor: a.color }]}>
                  <Ionicons name={a.icon as any} size={22} color="#fff" />
                </View>
                <Text style={[s.actionLabel, { color: a.color }]}>{a.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* ── Prayer Times ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{lang === 'ar' ? 'أوقات الصلاة' : 'Prayer Times'}</Text>
          <View style={s.card}>
            <View style={s.prayerRow}>
              {prayers.length === 0
                ? <Text style={{ color: '#94a3b8', textAlign: 'center', flex: 1 }}>
                    {prayersLoaded ? (lang === 'ar' ? 'تعذر تحميل أوقات الصلاة' : 'Failed to load prayer times') : (lang === 'ar' ? 'جارٍ التحميل…' : 'Loading...')}
                  </Text>
                : prayers.map((p: Prayer) => (
                  <View key={p.name} style={[s.prayerItem, p.next && s.prayerNext]}>
                    <Text style={[s.prayerName, p.next && s.prayerNextText]}>{p.name}</Text>
                    <Text style={[s.prayerTime, p.next && s.prayerNextText]}>{p.time}</Text>
                  </View>
                ))
              }
            </View>
          </View>
        </View>

        {/* ── Crowd Status ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{lang === 'ar' ? 'حالة الازدحام' : 'Crowd Status'}</Text>
          <View style={s.card}>
            {crowd.map(z => (
              <View key={z.zone_ar} style={s.crowdRow}>
                <View style={s.crowdMeta}>
                  <Text style={s.crowdZone}>{z.zone_ar}</Text>
                  <Text style={[s.crowdPct, { color: z.color }]}>{z.pct}%</Text>
                </View>
                <View style={s.barBg}>
                  <View style={[s.barFill, { width: `${z.pct}%`, backgroundColor: z.color }]} />
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* ── Azkar Card ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{lang === 'ar' ? 'أذكار وأدعية' : 'Azkar & Duas'}</Text>
          <LinearGradient
            colors={['#fefce8', '#fef9c3']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={s.azkarCard}
          >
            <View style={s.azkarHeader}>
              <View style={s.azkarCategoryBadge}>
                <Ionicons name="sparkles" size={12} color="#92400e" />
                <Text style={s.azkarCategoryText}>
                  {lang === 'ar' ? AZKAR[azkarIndex].category_ar : AZKAR[azkarIndex].category_en}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setAzkarIndex((azkarIndex + 1) % AZKAR.length)}
                style={s.azkarNextBtn}
              >
                <Ionicons name="refresh" size={16} color="#92400e" />
              </TouchableOpacity>
            </View>
            <Text style={s.azkarText}>
              {lang === 'ar' ? AZKAR[azkarIndex].ar : AZKAR[azkarIndex].en}
            </Text>
            <View style={s.azkarFooter}>
              <Text style={s.azkarCounter}>{azkarIndex + 1}/{AZKAR.length}</Text>
              <View style={s.azkarDots}>
                {AZKAR.map((_, i) => (
                  <View key={i} style={[s.azkarDot, i === azkarIndex && s.azkarDotActive]} />
                ))}
              </View>
            </View>
          </LinearGradient>
        </View>

        {/* ── Services ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{lang === 'ar' ? 'خدمات المعاقين وكبار السن' : 'Accessibility & Elderly Services'}</Text>
          <View style={s.card}>
            {[
              { icon: 'accessibility-outline', text: lang === 'ar' ? 'طواف كبار السن — الدور الأرضي' : 'Elderly Tawaf — Ground Floor' },
              { icon: 'car-outline',           text: lang === 'ar' ? 'عربات القولف من جميع البوابات' : 'Golf carts from all gates' },
              { icon: 'medkit-outline',        text: lang === 'ar' ? 'كراسي المقعدين · ٢٥ نقطة توزيع' : 'Wheelchairs · 25 distribution points' },
            ].map(item => (
              <View key={item.text} style={s.serviceRow}>
                <View style={s.serviceIcon}>
                  <Ionicons name={item.icon as any} size={16} color={GREEN} />
                </View>
                <Text style={s.serviceText}>{item.text}</Text>
              </View>
            ))}
          </View>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root:           { flex: 1, backgroundColor: '#f8fafc' },
  header:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  logo:           { fontSize: 22, fontWeight: '800', color: GREEN },
  logoSub:        { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  notifBtn:       { width: 38, height: 38, borderRadius: 19, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center' },

  hero:           { marginHorizontal: 16, marginTop: 16, borderRadius: 20, padding: 22, gap: 10 },
  heroLabel:      { color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: '500' },
  heroTitle:      { color: '#fff', fontSize: 24, fontWeight: '800' },
  heroBadgeRow:   { flexDirection: 'row', gap: 8, marginTop: 4 },
  heroBadge:      { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#f0fdf4', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  heroBadgeText:  { fontSize: 11, color: GREEN, fontWeight: '600' },

  alert:          { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff7ed', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: '#fed7aa' },
  alertDot:       { width: 7, height: 7, borderRadius: 4, backgroundColor: '#f97316' },
  alertText:      { flex: 1, fontSize: 12, color: '#c2410c', fontWeight: '500' },

  section:        { marginHorizontal: 16, marginTop: 20 },
  sectionTitle:   { fontSize: 15, fontWeight: '700', color: '#1e293b', marginBottom: 10, textAlign: 'right' },

  actionsGrid:    { flexDirection: 'row', gap: 10 },
  actionCard:     { flex: 1, borderRadius: 16, paddingVertical: 16, alignItems: 'center', gap: 8 },
  actionIcon:     { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  actionLabel:    { fontSize: 12, fontWeight: '700' },

  card:           { backgroundColor: '#fff', borderRadius: 16, padding: 16, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },

  prayerRow:      { flexDirection: 'row', justifyContent: 'space-between' },
  prayerItem:     { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
  prayerNext:     { backgroundColor: GREEN },
  prayerName:     { fontSize: 11, color: '#64748b', fontWeight: '500' },
  prayerTime:     { fontSize: 12, color: '#1e293b', fontWeight: '700', marginTop: 4 },
  prayerNextText: { color: '#fff' },

  crowdRow:       { marginBottom: 12 },
  crowdMeta:      { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  crowdZone:      { fontSize: 13, color: '#334155', fontWeight: '600' },
  crowdPct:       { fontSize: 13, fontWeight: '700' },
  barBg:          { height: 7, backgroundColor: '#f1f5f9', borderRadius: 4, overflow: 'hidden' },
  barFill:        { height: '100%', borderRadius: 4 },

  serviceRow:     { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  serviceIcon:    { width: 30, height: 30, borderRadius: 10, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center' },
  serviceText:    { flex: 1, fontSize: 13, color: '#334155', textAlign: 'right' },

  azkarCard:          { borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#fde68a' },
  azkarHeader:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  azkarCategoryBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fef3c7', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  azkarCategoryText:  { fontSize: 11, fontWeight: '700', color: '#92400e' },
  azkarNextBtn:       { width: 32, height: 32, borderRadius: 16, backgroundColor: '#fef3c7', alignItems: 'center', justifyContent: 'center' },
  azkarText:          { fontSize: 16, lineHeight: 28, color: '#78350f', fontWeight: '600', textAlign: 'center', marginBottom: 14 },
  azkarFooter:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  azkarCounter:       { fontSize: 11, color: '#a16207', fontWeight: '500' },
  azkarDots:          { flexDirection: 'row', gap: 4 },
  azkarDot:           { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fde68a' },
  azkarDotActive:     { backgroundColor: '#d97706', width: 16 },
});
