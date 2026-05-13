/**
 * Staff Emergency Portal — بوابة رجال الطوارئ
 * =============================================
 * نظام متكامل لمتابعة ومراقبة طلبات الطوارئ من الحجاج والمعتمرين
 * يتضمن: تتبع مباشر، إحصائيات، إدارة طلبات، خوارزمية أولوية ذكية
 */
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet,
  RefreshControl, ActivityIndicator, Modal, TextInput, Alert,
  FlatList, Animated, DeviceEventEmitter,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getAccessToken, clearTokens } from '../services/api';

const GREEN = '#1B5E3B';
const RED = '#DC2626';
const ORANGE = '#EA580C';
const BLUE = '#2563EB';
const PURPLE = '#7C3AED';
const DARK = '#0f172a';
const API = process.env.EXPO_PUBLIC_API_URL;

interface EmergencyRequest {
  id: string;
  type: string;
  status: string;
  description?: string;
  user_name?: string;
  user_phone?: string;
  lat?: number;
  lng?: number;
  floor?: number;
  created_at: string;
  assigned_staff?: string;
  response_notes?: string;
}

interface Pilgrim {
  user_id: string;
  name?: string;
  phone?: string;
  user_type?: string;
  gender?: string;
  lat?: number;
  lng?: number;
  floor?: number;
  last_seen?: string;
}

interface DashStats {
  total: number;
  today: number;
  pending: number;
  in_progress: number;
  resolved: number;
  false_alarm: number;
  avg_response_min: number;
  by_type: Record<string, number>;
  by_status: Record<string, number>;
}

type TabKey = 'dashboard' | 'requests' | 'tracking' | 'analytics';

const STATUS_CONFIG: Record<string, { color: string; bg: string; label_ar: string; label_en: string; icon: string }> = {
  pending:     { color: '#DC2626', bg: '#fef2f2', label_ar: 'بانتظار الاستجابة', label_en: 'Pending',     icon: 'alert-circle' },
  assigned:    { color: '#D97706', bg: '#fffbeb', label_ar: 'تم التكليف',        label_en: 'Assigned',    icon: 'person' },
  in_progress: { color: '#EA580C', bg: '#fff7ed', label_ar: 'قيد المعالجة',      label_en: 'In Progress', icon: 'time' },
  dispatched:  { color: '#2563EB', bg: '#eff6ff', label_ar: 'تم الإرسال',        label_en: 'Dispatched',  icon: 'navigate' },
  en_route:    { color: '#0891B2', bg: '#ecfeff', label_ar: 'في الطريق',         label_en: 'En Route',    icon: 'car' },
  on_scene:    { color: '#7C3AED', bg: '#f5f3ff', label_ar: 'في الموقع',         label_en: 'On Scene',    icon: 'location' },
  resolved:    { color: '#16A34A', bg: '#f0fdf4', label_ar: 'تم الحل',           label_en: 'Resolved',    icon: 'checkmark-circle' },
  false_alarm: { color: '#6B7280', bg: '#f9fafb', label_ar: 'بلاغ كاذب',        label_en: 'False Alarm', icon: 'close-circle' },
};

const TYPE_CONFIG: Record<string, { icon: string; label_ar: string; label_en: string; color: string; priority: number }> = {
  medical:     { icon: 'medkit',   label_ar: 'طبي',       label_en: 'Medical',     color: '#DC2626', priority: 5 },
  fire:        { icon: 'flame',    label_ar: 'حريق',      label_en: 'Fire',        color: '#EA580C', priority: 5 },
  crowd:       { icon: 'people',   label_ar: 'ازدحام',    label_en: 'Crowd',       color: '#D97706', priority: 4 },
  lost_child:  { icon: 'happy',    label_ar: 'طفل ضائع',  label_en: 'Lost Child',  color: '#DB2777', priority: 4 },
  security:    { icon: 'shield',   label_ar: 'أمني',      label_en: 'Security',    color: '#1D4ED8', priority: 3 },
  lost_person: { icon: 'locate',   label_ar: 'ضائع',      label_en: 'Lost Person', color: '#7C3AED', priority: 3 },
  other:       { icon: 'ellipsis-horizontal', label_ar: 'أخرى', label_en: 'Other', color: '#6B7280', priority: 1 },
};

// ─── Priority Algorithm ───
function calculatePriority(req: EmergencyRequest): number {
  const typeConf = TYPE_CONFIG[req.type] || TYPE_CONFIG.other;
  let score = typeConf.priority * 20; // Base: 20-100

  // Time urgency: older pending requests get higher priority
  const ageMin = (Date.now() - new Date(req.created_at).getTime()) / 60000;
  if (req.status === 'pending') {
    score += Math.min(ageMin * 2, 50); // Up to +50 for 25min wait
  }

  // Status urgency
  if (req.status === 'pending') score += 30;
  else if (req.status === 'in_progress' || req.status === 'assigned') score += 10;

  return Math.round(score);
}

export default function StaffDashboardScreen() {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'ar' ? 'ar' : 'en';

  // ─── State ───
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [requests, setRequests] = useState<EmergencyRequest[]>([]);
  const [pilgrims, setPilgrims] = useState<Pilgrim[]>([]);
  const [stats, setStats] = useState<DashStats | null>(null);
  const [staffInfo, setStaffInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<EmergencyRequest | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [responseNotes, setResponseNotes] = useState('');
  const [updating, setUpdating] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'active' | 'resolved'>('all');
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // ─── Auth Fetch ───
  const authFetch = useCallback(async (path: string, opts?: RequestInit) => {
    const token = await getAccessToken();
    return fetch(`${API}${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(opts?.headers || {}) },
    });
  }, []);

  // ─── Data Fetching ───
  const fetchAll = useCallback(async () => {
    try {
      const [reqRes, statsRes, pilgrimRes, profileRes] = await Promise.allSettled([
        authFetch('/emergency'),
        authFetch('/emergency/stats'),
        authFetch('/emergency/pilgrims'),
        authFetch('/users/me'),
      ]);
      if (reqRes.status === 'fulfilled' && reqRes.value.ok) {
        const j = await reqRes.value.json();
        setRequests(j.data ?? []);
      }
      if (statsRes.status === 'fulfilled' && statsRes.value.ok) {
        const j = await statsRes.value.json();
        setStats(j.data);
      }
      if (pilgrimRes.status === 'fulfilled' && pilgrimRes.value.ok) {
        const j = await pilgrimRes.value.json();
        setPilgrims(j.data ?? []);
      }
      if (profileRes.status === 'fulfilled' && profileRes.value.ok) {
        const j = await profileRes.value.json();
        if (j.data?.staff) setStaffInfo(j.data);
      }
    } catch (e) { console.log('[StaffDash] fetch error:', e); }
    setLoading(false);
  }, [authFetch]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Auto-refresh every 15 seconds
  useEffect(() => {
    const interval = setInterval(fetchAll, 15000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  // Pulse animation for pending alerts
  useEffect(() => {
    const pending = requests.filter(r => r.status === 'pending').length;
    if (pending > 0) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.15, duration: 600, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [requests]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }

  async function updateStatus(reqId: string, newStatus: string) {
    setUpdating(true);
    try {
      const res = await authFetch(`/emergency/${reqId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus, response_notes: responseNotes }),
      });
      if (res.ok) {
        await fetchAll();
        setShowDetail(false);
        setResponseNotes('');
      } else {
        Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'تعذر تحديث الحالة' : 'Failed to update');
      }
    } catch {
      Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'خطأ في الاتصال' : 'Connection error');
    }
    setUpdating(false);
  }

  // ─── Computed ───
  const sortedRequests = useMemo(() => {
    let filtered = requests;
    if (filter === 'pending') filtered = requests.filter(r => r.status === 'pending');
    else if (filter === 'active') filtered = requests.filter(r => ['in_progress', 'dispatched', 'assigned', 'en_route', 'on_scene'].includes(r.status));
    else if (filter === 'resolved') filtered = requests.filter(r => r.status === 'resolved' || r.status === 'false_alarm');
    return [...filtered].sort((a, b) => calculatePriority(b) - calculatePriority(a));
  }, [requests, filter]);

  const pendingCount = requests.filter(r => r.status === 'pending').length;
  const activeCount = requests.filter(r => ['in_progress', 'dispatched', 'assigned', 'en_route', 'on_scene'].includes(r.status)).length;

  const floorGroups = useMemo(() => {
    const groups: Record<number, Pilgrim[]> = {};
    pilgrims.forEach(p => {
      const f = p.floor ?? 0;
      if (!groups[f]) groups[f] = [];
      groups[f].push(p);
    });
    return Object.entries(groups).sort(([a], [b]) => Number(a) - Number(b));
  }, [pilgrims]);

  // ─── Helpers ───
  function formatTime(dateStr: string) {
    const d = new Date(dateStr);
    const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMin < 1) return lang === 'ar' ? 'الآن' : 'Now';
    if (diffMin < 60) return lang === 'ar' ? `${diffMin} د` : `${diffMin}m`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return lang === 'ar' ? `${diffH} س` : `${diffH}h`;
    return d.toLocaleDateString();
  }

  function formatTimeFull(dateStr: string) {
    const d = new Date(dateStr);
    const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMin < 1) return lang === 'ar' ? 'الآن' : 'Just now';
    if (diffMin < 60) return lang === 'ar' ? `منذ ${diffMin} دقيقة` : `${diffMin} min ago`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return lang === 'ar' ? `منذ ${diffH} ساعة` : `${diffH}h ago`;
    return d.toLocaleDateString();
  }

  function openDetail(req: EmergencyRequest) {
    setSelectedRequest(req);
    setResponseNotes(req.response_notes || '');
    setShowDetail(true);
  }

  // ─── Loading ───
  if (loading) {
    return (
      <SafeAreaView style={s.root}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={RED} />
          <Text style={{ color: '#64748b', marginTop: 12 }}>{lang === 'ar' ? 'جاري تحميل البيانات...' : 'Loading data...'}</Text>
        </View>
      </SafeAreaView>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB: Dashboard Overview
  // ═══════════════════════════════════════════════════════════════════════════
  function renderDashboard() {
    return (
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      >
        {/* Live Status Banner */}
        {pendingCount > 0 && (
          <Animated.View style={[s.urgentBanner, { transform: [{ scale: pulseAnim }] }]}>
            <LinearGradient colors={[RED, '#991B1B']} style={s.urgentBannerInner}>
              <Ionicons name="warning" size={24} color="#fff" />
              <View style={{ flex: 1 }}>
                <Text style={s.urgentTitle}>{pendingCount} {lang === 'ar' ? 'طلب بانتظار الاستجابة' : 'pending request(s)'}</Text>
                <Text style={s.urgentSub}>{lang === 'ar' ? 'يتطلب تدخل فوري' : 'Requires immediate action'}</Text>
              </View>
              <TouchableOpacity onPress={() => { setActiveTab('requests'); setFilter('pending'); }}>
                <Ionicons name="arrow-forward-circle" size={28} color="#fff" />
              </TouchableOpacity>
            </LinearGradient>
          </Animated.View>
        )}

        {/* Key Metrics */}
        <View style={s.metricsRow}>
          <View style={[s.metricCard, { borderTopColor: RED }]}>
            <Ionicons name="alert-circle" size={20} color={RED} />
            <Text style={s.metricNum}>{stats?.pending ?? 0}</Text>
            <Text style={s.metricLabel}>{lang === 'ar' ? 'بانتظار' : 'Pending'}</Text>
          </View>
          <View style={[s.metricCard, { borderTopColor: ORANGE }]}>
            <Ionicons name="pulse" size={20} color={ORANGE} />
            <Text style={s.metricNum}>{stats?.in_progress ?? activeCount}</Text>
            <Text style={s.metricLabel}>{lang === 'ar' ? 'نشط' : 'Active'}</Text>
          </View>
          <View style={[s.metricCard, { borderTopColor: GREEN }]}>
            <Ionicons name="checkmark-done" size={20} color={GREEN} />
            <Text style={s.metricNum}>{stats?.resolved ?? 0}</Text>
            <Text style={s.metricLabel}>{lang === 'ar' ? 'تم حلها' : 'Resolved'}</Text>
          </View>
          <View style={[s.metricCard, { borderTopColor: BLUE }]}>
            <Ionicons name="speedometer" size={20} color={BLUE} />
            <Text style={s.metricNum}>{stats?.avg_response_min ?? 0}</Text>
            <Text style={s.metricLabel}>{lang === 'ar' ? 'متوسط دقيقة' : 'Avg min'}</Text>
          </View>
        </View>

        {/* Today Stats */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Ionicons name="today" size={16} color={DARK} />
            <Text style={s.cardTitle}>{lang === 'ar' ? 'إحصائيات اليوم' : "Today's Stats"}</Text>
          </View>
          <View style={s.todayRow}>
            <View style={s.todayItem}>
              <Text style={s.todayNum}>{stats?.today ?? 0}</Text>
              <Text style={s.todayLabel}>{lang === 'ar' ? 'طلب اليوم' : 'Today'}</Text>
            </View>
            <View style={s.todayItem}>
              <Text style={s.todayNum}>{stats?.total ?? requests.length}</Text>
              <Text style={s.todayLabel}>{lang === 'ar' ? 'إجمالي' : 'Total'}</Text>
            </View>
            <View style={s.todayItem}>
              <Text style={s.todayNum}>{pilgrims.length}</Text>
              <Text style={s.todayLabel}>{lang === 'ar' ? 'حاج متصل' : 'Online'}</Text>
            </View>
          </View>
        </View>

        {/* By Type Breakdown */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Ionicons name="pie-chart" size={16} color={DARK} />
            <Text style={s.cardTitle}>{lang === 'ar' ? 'حسب النوع' : 'By Type'}</Text>
          </View>
          {Object.entries(stats?.by_type ?? {}).map(([type, count]) => {
            const conf = TYPE_CONFIG[type] || TYPE_CONFIG.other;
            const total = stats?.total || 1;
            const pct = Math.round(((count as number) / total) * 100);
            return (
              <View key={type} style={s.typeRow}>
                <View style={[s.typeIcon, { backgroundColor: conf.color + '15' }]}>
                  <Ionicons name={conf.icon as any} size={14} color={conf.color} />
                </View>
                <Text style={s.typeLabel}>{lang === 'ar' ? conf.label_ar : conf.label_en}</Text>
                <View style={s.typeBarBg}>
                  <View style={[s.typeBarFill, { width: `${pct}%`, backgroundColor: conf.color }]} />
                </View>
                <Text style={[s.typeCount, { color: conf.color }]}>{count as number}</Text>
              </View>
            );
          })}
        </View>

        {/* Recent Critical */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Ionicons name="flash" size={16} color={RED} />
            <Text style={s.cardTitle}>{lang === 'ar' ? 'أعلى أولوية' : 'Highest Priority'}</Text>
          </View>
          {sortedRequests.slice(0, 3).map(req => {
            const typeConf = TYPE_CONFIG[req.type] || TYPE_CONFIG.other;
            const priority = calculatePriority(req);
            return (
              <TouchableOpacity key={req.id} style={s.criticalRow} onPress={() => openDetail(req)}>
                <View style={[s.priorityBadge, { backgroundColor: priority > 120 ? RED : priority > 80 ? ORANGE : BLUE }]}>
                  <Text style={s.priorityText}>{priority}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.criticalType}>{lang === 'ar' ? typeConf.label_ar : typeConf.label_en}</Text>
                  <Text style={s.criticalUser}>{req.user_name || '---'} · {formatTime(req.created_at)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#94a3b8" />
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB: Requests Management
  // ═══════════════════════════════════════════════════════════════════════════
  function renderRequests() {
    return (
      <View style={{ flex: 1 }}>
        {/* Filter */}
        <View style={s.filterRow}>
          {([
            { key: 'all', label_ar: 'الكل', label_en: 'All', count: requests.length },
            { key: 'pending', label_ar: 'بانتظار', label_en: 'Pending', count: pendingCount },
            { key: 'active', label_ar: 'نشط', label_en: 'Active', count: activeCount },
            { key: 'resolved', label_ar: 'مكتمل', label_en: 'Done', count: stats?.resolved ?? 0 },
          ] as const).map(f => (
            <TouchableOpacity
              key={f.key}
              style={[s.filterBtn, filter === f.key && s.filterBtnActive]}
              onPress={() => setFilter(f.key)}
            >
              <Text style={[s.filterBtnText, filter === f.key && s.filterBtnTextActive]}>
                {lang === 'ar' ? f.label_ar : f.label_en} ({f.count})
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <FlatList
          data={sortedRequests}
          keyExtractor={item => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Ionicons name="checkmark-done-circle-outline" size={56} color="#cbd5e1" />
              <Text style={s.emptyText}>{lang === 'ar' ? 'لا توجد طلبات' : 'No requests'}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const typeConf = TYPE_CONFIG[item.type] || TYPE_CONFIG.other;
            const statusConf = STATUS_CONFIG[item.status] || STATUS_CONFIG.pending;
            const priority = calculatePriority(item);
            return (
              <TouchableOpacity style={[s.requestCard, priority > 120 && { borderLeftWidth: 4, borderLeftColor: RED }]} onPress={() => openDetail(item)} activeOpacity={0.8}>
                <View style={s.requestHeader}>
                  <View style={[s.requestTypeIcon, { backgroundColor: typeConf.color + '15' }]}>
                    <Ionicons name={typeConf.icon as any} size={20} color={typeConf.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.requestType}>{lang === 'ar' ? typeConf.label_ar : typeConf.label_en}</Text>
                    <Text style={s.requestUser}>{item.user_name || '---'} · {item.user_phone || '---'}</Text>
                  </View>
                  <View style={[s.statusBadge, { backgroundColor: statusConf.bg }]}>
                    <Ionicons name={statusConf.icon as any} size={11} color={statusConf.color} />
                    <Text style={[s.statusText, { color: statusConf.color }]}>
                      {lang === 'ar' ? statusConf.label_ar : statusConf.label_en}
                    </Text>
                  </View>
                </View>
                {item.description && <Text style={s.requestDesc} numberOfLines={1}>{item.description}</Text>}
                <View style={s.requestFooter}>
                  <View style={s.requestTime}>
                    <Ionicons name="time-outline" size={12} color="#94a3b8" />
                    <Text style={s.requestTimeText}>{formatTimeFull(item.created_at)}</Text>
                  </View>
                  {item.floor != null && (
                    <View style={s.requestLoc}>
                      <Ionicons name="layers-outline" size={12} color="#94a3b8" />
                      <Text style={s.requestLocText}>{lang === 'ar' ? `الدور ${item.floor}` : `Floor ${item.floor}`}</Text>
                    </View>
                  )}
                  <View style={[s.prioritySmall, { backgroundColor: priority > 120 ? '#fef2f2' : priority > 80 ? '#fff7ed' : '#f0fdf4' }]}>
                    <Text style={[s.prioritySmallText, { color: priority > 120 ? RED : priority > 80 ? ORANGE : GREEN }]}>P{priority}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB: Pilgrim Tracking
  // ═══════════════════════════════════════════════════════════════════════════
  function renderTracking() {
    const FLOOR_NAMES: Record<number, { ar: string; en: string }> = {
      '-1': { ar: 'البدروم', en: 'Basement' },
      '0': { ar: 'الأرضي', en: 'Ground' },
      '1': { ar: 'الأول', en: '1st Floor' },
      '2': { ar: 'الثاني', en: '2nd Floor' },
      '3': { ar: 'السطح', en: 'Rooftop' },
    };

    return (
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
      >
        {/* Summary */}
        <View style={s.trackingHeader}>
          <View style={s.trackingStatCard}>
            <Ionicons name="people" size={22} color={GREEN} />
            <Text style={s.trackingStatNum}>{pilgrims.length}</Text>
            <Text style={s.trackingStatLabel}>{lang === 'ar' ? 'حاج متصل' : 'Connected'}</Text>
          </View>
          <View style={s.trackingStatCard}>
            <Ionicons name="layers" size={22} color={BLUE} />
            <Text style={s.trackingStatNum}>{floorGroups.length}</Text>
            <Text style={s.trackingStatLabel}>{lang === 'ar' ? 'طوابق نشطة' : 'Active Floors'}</Text>
          </View>
          <View style={s.trackingStatCard}>
            <Ionicons name="pulse" size={22} color={ORANGE} />
            <Text style={s.trackingStatNum}>{pilgrims.filter(p => p.last_seen && (Date.now() - new Date(p.last_seen).getTime()) < 300000).length}</Text>
            <Text style={s.trackingStatLabel}>{lang === 'ar' ? 'آخر 5 دقائق' : 'Last 5min'}</Text>
          </View>
        </View>

        {/* Floor Breakdown */}
        {floorGroups.map(([floor, members]) => {
          const floorInfo = FLOOR_NAMES[Number(floor)] || { ar: `الدور ${floor}`, en: `Floor ${floor}` };
          return (
            <View key={floor} style={s.floorSection}>
              <View style={s.floorHeader}>
                <View style={s.floorBadge}>
                  <Ionicons name="layers" size={14} color="#fff" />
                  <Text style={s.floorBadgeText}>{lang === 'ar' ? floorInfo.ar : floorInfo.en}</Text>
                </View>
                <Text style={s.floorCount}>{members.length} {lang === 'ar' ? 'حاج' : 'pilgrims'}</Text>
              </View>
              {members.slice(0, 5).map((p, i) => (
                <View key={p.user_id || i} style={s.pilgrimRow}>
                  <View style={[s.pilgrimAvatar, { backgroundColor: p.gender === 'female' ? '#fce7f3' : '#eff6ff' }]}>
                    <Ionicons name={p.gender === 'female' ? 'woman' : 'man'} size={16} color={p.gender === 'female' ? '#DB2777' : BLUE} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.pilgrimName}>{p.name || (lang === 'ar' ? 'حاج' : 'Pilgrim')}</Text>
                    <Text style={s.pilgrimMeta}>
                      {p.user_type === 'hajj' ? (lang === 'ar' ? 'حاج' : 'Hajj') : p.user_type === 'umrah' ? (lang === 'ar' ? 'معتمر' : 'Umrah') : (lang === 'ar' ? 'زائر' : 'Visitor')}
                      {p.last_seen ? ` · ${formatTime(p.last_seen)}` : ''}
                    </Text>
                  </View>
                  {p.lat && (
                    <View style={s.coordBadge}>
                      <Ionicons name="navigate" size={10} color={GREEN} />
                      <Text style={s.coordText}>{p.lat.toFixed(4)}</Text>
                    </View>
                  )}
                </View>
              ))}
              {members.length > 5 && (
                <Text style={s.moreText}>+{members.length - 5} {lang === 'ar' ? 'آخرين' : 'more'}</Text>
              )}
            </View>
          );
        })}

        {pilgrims.length === 0 && (
          <View style={s.emptyBox}>
            <Ionicons name="location-outline" size={56} color="#cbd5e1" />
            <Text style={s.emptyText}>{lang === 'ar' ? 'لا يوجد حجاج متصلين حالياً' : 'No connected pilgrims'}</Text>
          </View>
        )}
      </ScrollView>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB: Analytics
  // ═══════════════════════════════════════════════════════════════════════════
  function renderAnalytics() {
    const typeData = Object.entries(stats?.by_type ?? {}).sort(([, a], [, b]) => (b as number) - (a as number));
    const statusData = Object.entries(stats?.by_status ?? {});

    return (
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BLUE} />}
      >
        {/* Performance Metrics */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Ionicons name="analytics" size={16} color={DARK} />
            <Text style={s.cardTitle}>{lang === 'ar' ? 'مؤشرات الأداء' : 'Performance KPIs'}</Text>
          </View>
          <View style={s.kpiGrid}>
            <View style={s.kpiItem}>
              <Text style={[s.kpiNum, { color: BLUE }]}>{stats?.avg_response_min ?? 0}</Text>
              <Text style={s.kpiUnit}>{lang === 'ar' ? 'دقيقة' : 'min'}</Text>
              <Text style={s.kpiLabel}>{lang === 'ar' ? 'متوسط الاستجابة' : 'Avg Response'}</Text>
            </View>
            <View style={s.kpiItem}>
              <Text style={[s.kpiNum, { color: GREEN }]}>{stats?.resolved ?? 0}</Text>
              <Text style={s.kpiUnit}>{lang === 'ar' ? 'طلب' : 'cases'}</Text>
              <Text style={s.kpiLabel}>{lang === 'ar' ? 'تم حلها' : 'Resolved'}</Text>
            </View>
            <View style={s.kpiItem}>
              <Text style={[s.kpiNum, { color: RED }]}>{stats?.false_alarm ?? 0}</Text>
              <Text style={s.kpiUnit}>{lang === 'ar' ? 'بلاغ' : 'cases'}</Text>
              <Text style={s.kpiLabel}>{lang === 'ar' ? 'بلاغات كاذبة' : 'False Alarms'}</Text>
            </View>
            <View style={s.kpiItem}>
              <Text style={[s.kpiNum, { color: PURPLE }]}>{stats?.total ?? 0}</Text>
              <Text style={s.kpiUnit}>{lang === 'ar' ? 'طلب' : 'total'}</Text>
              <Text style={s.kpiLabel}>{lang === 'ar' ? 'إجمالي الطلبات' : 'Total Requests'}</Text>
            </View>
          </View>
        </View>

        {/* Type Distribution */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Ionicons name="bar-chart" size={16} color={DARK} />
            <Text style={s.cardTitle}>{lang === 'ar' ? 'توزيع حسب النوع' : 'Type Distribution'}</Text>
          </View>
          {typeData.map(([type, count]) => {
            const conf = TYPE_CONFIG[type] || TYPE_CONFIG.other;
            const pct = Math.round(((count as number) / Math.max(stats?.total ?? 1, 1)) * 100);
            return (
              <View key={type} style={s.analyticsRow}>
                <View style={[s.analyticsIcon, { backgroundColor: conf.color + '15' }]}>
                  <Ionicons name={conf.icon as any} size={16} color={conf.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={s.analyticsLabelRow}>
                    <Text style={s.analyticsLabel}>{lang === 'ar' ? conf.label_ar : conf.label_en}</Text>
                    <Text style={s.analyticsPct}>{pct}%</Text>
                  </View>
                  <View style={s.analyticsBarBg}>
                    <View style={[s.analyticsBarFill, { width: `${pct}%`, backgroundColor: conf.color }]} />
                  </View>
                </View>
                <Text style={[s.analyticsCount, { color: conf.color }]}>{count as number}</Text>
              </View>
            );
          })}
        </View>

        {/* Status Distribution */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Ionicons name="stats-chart" size={16} color={DARK} />
            <Text style={s.cardTitle}>{lang === 'ar' ? 'توزيع حسب الحالة' : 'Status Distribution'}</Text>
          </View>
          {statusData.map(([status, count]) => {
            const conf = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
            return (
              <View key={status} style={s.statusRow}>
                <View style={[s.statusDot, { backgroundColor: conf.color }]} />
                <Text style={s.statusLabel}>{lang === 'ar' ? conf.label_ar : conf.label_en}</Text>
                <Text style={[s.statusCount, { color: conf.color }]}>{count as number}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    );
  }

  // ─── Logout ───
  function handleLogout() {
    Alert.alert(
      lang === 'ar' ? 'تسجيل خروج' : 'Logout',
      lang === 'ar' ? 'هل تريد تسجيل الخروج؟' : 'Are you sure you want to logout?',
      [
        { text: lang === 'ar' ? 'إلغاء' : 'Cancel', style: 'cancel' },
        { text: lang === 'ar' ? 'خروج' : 'Logout', style: 'destructive', onPress: async () => {
          await clearTokens();
          DeviceEventEmitter.emit('logout');
        }},
      ],
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MAIN RENDER
  // ═══════════════════════════════════════════════════════════════════════════
  const staffName = staffInfo?.staff?.full_name || staffInfo?.name || (lang === 'ar' ? 'موظف' : 'Staff');
  const staffDept = staffInfo?.staff?.department || '';
  const staffRegion = staffInfo?.staff?.region || '';

  return (
    <SafeAreaView style={s.root}>
      {/* Header */}
      <LinearGradient colors={[DARK, '#1e293b']} style={s.header}>
        <View style={s.headerLeft}>
          <View style={s.staffAvatarSmall}>
            <Ionicons name="shield-checkmark" size={18} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.headerTitle} numberOfLines={1}>{staffName}</Text>
            <Text style={s.headerSub} numberOfLines={1}>
              {staffRegion || (lang === 'ar' ? 'مركز عمليات الطوارئ' : 'Emergency Operations')}
            </Text>
          </View>
        </View>
        <View style={s.headerRight}>
          {pendingCount > 0 && (
            <Animated.View style={[s.alertBadge, { transform: [{ scale: pulseAnim }] }]}>
              <Text style={s.alertBadgeText}>{pendingCount}</Text>
            </Animated.View>
          )}
          <TouchableOpacity onPress={() => setShowProfile(true)} style={s.profileBtn}>
            <Ionicons name="person-circle-outline" size={24} color="rgba(255,255,255,0.8)" />
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* Tab Bar */}
      <View style={s.tabBar}>
        {([
          { key: 'dashboard', icon: 'grid', label_ar: 'لوحة التحكم', label_en: 'Dashboard' },
          { key: 'requests', icon: 'list', label_ar: 'الطلبات', label_en: 'Requests' },
          { key: 'tracking', icon: 'locate', label_ar: 'التتبع', label_en: 'Tracking' },
          { key: 'analytics', icon: 'analytics', label_ar: 'التحليلات', label_en: 'Analytics' },
        ] as const).map(tab => (
          <TouchableOpacity
            key={tab.key}
            style={[s.tabItem, activeTab === tab.key && s.tabItemActive]}
            onPress={() => setActiveTab(tab.key)}
          >
            <Ionicons name={tab.icon as any} size={18} color={activeTab === tab.key ? RED : '#94a3b8'} />
            <Text style={[s.tabLabel, activeTab === tab.key && s.tabLabelActive]}>
              {lang === 'ar' ? tab.label_ar : tab.label_en}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Tab Content */}
      {activeTab === 'dashboard' && renderDashboard()}
      {activeTab === 'requests' && renderRequests()}
      {activeTab === 'tracking' && renderTracking()}
      {activeTab === 'analytics' && renderAnalytics()}

      {/* ─── Detail Modal ─── */}
      <Modal visible={showDetail} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modal}>
            <ScrollView showsVerticalScrollIndicator={false}>
            {selectedRequest && (() => {
              const typeConf = TYPE_CONFIG[selectedRequest.type] || TYPE_CONFIG.other;
              const statusConf = STATUS_CONFIG[selectedRequest.status] || STATUS_CONFIG.pending;
              const priority = calculatePriority(selectedRequest);
              return (
                <>
                  <View style={s.modalHandle} />
                  <View style={s.modalHeader}>
                    <View style={[s.modalTypeIcon, { backgroundColor: typeConf.color + '15' }]}>
                      <Ionicons name={typeConf.icon as any} size={28} color={typeConf.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.modalTitle}>
                        {lang === 'ar' ? typeConf.label_ar : typeConf.label_en}
                      </Text>
                      <Text style={s.modalId}>#{selectedRequest.id.slice(0, 8)}</Text>
                    </View>
                    <View style={[s.priorityBadge, { backgroundColor: priority > 120 ? RED : priority > 80 ? ORANGE : GREEN }]}>
                      <Text style={s.priorityText}>P{priority}</Text>
                    </View>
                  </View>

                  {/* Info Grid */}
                  <View style={s.infoGrid}>
                    <View style={s.infoItem}>
                      <Ionicons name="person-outline" size={14} color="#64748b" />
                      <Text style={s.infoLabel}>{lang === 'ar' ? 'الاسم' : 'Name'}</Text>
                      <Text style={s.infoValue}>{selectedRequest.user_name || '---'}</Text>
                    </View>
                    <View style={s.infoItem}>
                      <Ionicons name="call-outline" size={14} color="#64748b" />
                      <Text style={s.infoLabel}>{lang === 'ar' ? 'الهاتف' : 'Phone'}</Text>
                      <Text style={s.infoValue}>{selectedRequest.user_phone || '---'}</Text>
                    </View>
                    <View style={s.infoItem}>
                      <Ionicons name="time-outline" size={14} color="#64748b" />
                      <Text style={s.infoLabel}>{lang === 'ar' ? 'الوقت' : 'Time'}</Text>
                      <Text style={s.infoValue}>{formatTimeFull(selectedRequest.created_at)}</Text>
                    </View>
                    <View style={s.infoItem}>
                      <Ionicons name="layers-outline" size={14} color="#64748b" />
                      <Text style={s.infoLabel}>{lang === 'ar' ? 'الدور' : 'Floor'}</Text>
                      <Text style={s.infoValue}>{selectedRequest.floor ?? 0}</Text>
                    </View>
                  </View>

                  {selectedRequest.lat && (
                    <View style={s.coordsBox}>
                      <Ionicons name="navigate" size={14} color={BLUE} />
                      <Text style={s.coordsText}>{selectedRequest.lat.toFixed(5)}, {selectedRequest.lng?.toFixed(5)}</Text>
                    </View>
                  )}

                  {selectedRequest.description && (
                    <View style={s.descBox}>
                      <Text style={s.descLabel}>{lang === 'ar' ? 'الوصف' : 'Description'}</Text>
                      <Text style={s.descText}>{selectedRequest.description}</Text>
                    </View>
                  )}

                  {/* Current Status */}
                  <View style={[s.currentStatus, { backgroundColor: statusConf.bg }]}>
                    <Ionicons name={statusConf.icon as any} size={16} color={statusConf.color} />
                    <Text style={[s.currentStatusText, { color: statusConf.color }]}>
                      {lang === 'ar' ? statusConf.label_ar : statusConf.label_en}
                    </Text>
                  </View>

                  {/* Response Notes */}
                  <TextInput
                    style={s.notesInput}
                    placeholder={lang === 'ar' ? 'ملاحظات الاستجابة...' : 'Response notes...'}
                    value={responseNotes}
                    onChangeText={setResponseNotes}
                    multiline
                    textAlign={lang === 'ar' ? 'right' : 'left'}
                  />

                  {/* Workflow Actions */}
                  {selectedRequest.status === 'pending' && (
                    <View style={s.actionRow}>
                      <TouchableOpacity style={[s.actionBtn, { backgroundColor: BLUE }]} onPress={() => updateStatus(selectedRequest.id, 'in_progress')} disabled={updating}>
                        {updating ? <ActivityIndicator color="#fff" size="small" /> : (<><Ionicons name="play" size={16} color="#fff" /><Text style={s.actionBtnText}>{lang === 'ar' ? 'بدء المعالجة' : 'Start'}</Text></>)}
                      </TouchableOpacity>
                      <TouchableOpacity style={[s.actionBtn, { backgroundColor: ORANGE }]} onPress={() => updateStatus(selectedRequest.id, 'dispatched')} disabled={updating}>
                        <Ionicons name="navigate" size={16} color="#fff" /><Text style={s.actionBtnText}>{lang === 'ar' ? 'إرسال فريق' : 'Dispatch'}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[s.actionBtn, { backgroundColor: '#6B7280' }]} onPress={() => updateStatus(selectedRequest.id, 'false_alarm')} disabled={updating}>
                        <Ionicons name="close" size={16} color="#fff" /><Text style={s.actionBtnText}>{lang === 'ar' ? 'كاذب' : 'False'}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {['in_progress', 'dispatched', 'assigned'].includes(selectedRequest.status) && (
                    <View style={s.actionRow}>
                      <TouchableOpacity style={[s.actionBtn, { backgroundColor: PURPLE }]} onPress={() => updateStatus(selectedRequest.id, 'en_route')} disabled={updating}>
                        <Ionicons name="car" size={16} color="#fff" /><Text style={s.actionBtnText}>{lang === 'ar' ? 'في الطريق' : 'En Route'}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[s.actionBtn, { backgroundColor: GREEN }]} onPress={() => updateStatus(selectedRequest.id, 'resolved')} disabled={updating}>
                        {updating ? <ActivityIndicator color="#fff" size="small" /> : (<><Ionicons name="checkmark-circle" size={16} color="#fff" /><Text style={s.actionBtnText}>{lang === 'ar' ? 'تم الحل' : 'Resolved'}</Text></>)}
                      </TouchableOpacity>
                    </View>
                  )}
                  {['en_route', 'on_scene'].includes(selectedRequest.status) && (
                    <View style={s.actionRow}>
                      <TouchableOpacity style={[s.actionBtn, { backgroundColor: GREEN, flex: 1 }]} onPress={() => updateStatus(selectedRequest.id, 'resolved')} disabled={updating}>
                        {updating ? <ActivityIndicator color="#fff" size="small" /> : (<><Ionicons name="checkmark-circle" size={16} color="#fff" /><Text style={s.actionBtnText}>{lang === 'ar' ? 'تم الحل' : 'Resolved'}</Text></>)}
                      </TouchableOpacity>
                    </View>
                  )}

                  <TouchableOpacity onPress={() => setShowDetail(false)} style={s.closeBtn}>
                    <Text style={s.closeBtnText}>{lang === 'ar' ? 'إغلاق' : 'Close'}</Text>
                  </TouchableOpacity>
                </>
              );
            })()}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ─── Profile / Logout Modal ─── */}
      <Modal visible={showProfile} transparent animationType="fade">
        <TouchableOpacity style={s.profileOverlay} activeOpacity={1} onPress={() => setShowProfile(false)}>
          <View style={s.profileModal}>
            <View style={s.profileHeader}>
              <View style={s.profileAvatar}>
                <Ionicons name="shield-checkmark" size={32} color="#fff" />
              </View>
              <Text style={s.profileName}>{staffName}</Text>
              <Text style={s.profileDept}>{staffDept} · {staffInfo?.staff?.badge_number || ''}</Text>
              {staffRegion ? <Text style={s.profileRegion}>{staffRegion}</Text> : null}
            </View>

            <View style={s.profileInfoRow}>
              <View style={s.profileInfoItem}>
                <Ionicons name="call-outline" size={16} color={BLUE} />
                <Text style={s.profileInfoText}>{staffInfo?.phone || '---'}</Text>
              </View>
              <View style={s.profileInfoItem}>
                <Ionicons name="ribbon-outline" size={16} color={PURPLE} />
                <Text style={s.profileInfoText}>{staffInfo?.staff?.rank || '---'}</Text>
              </View>
            </View>

            <TouchableOpacity style={s.logoutBtn} onPress={() => { setShowProfile(false); handleLogout(); }}>
              <Ionicons name="log-out-outline" size={18} color="#fff" />
              <Text style={s.logoutBtnText}>{lang === 'ar' ? 'تسجيل خروج' : 'Logout'}</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setShowProfile(false)} style={s.closeBtn}>
              <Text style={s.closeBtnText}>{lang === 'ar' ? 'إغلاق' : 'Close'}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════════════════════════
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f1f5f9' },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  staffAvatarSmall: { width: 36, height: 36, borderRadius: 18, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 14, fontWeight: '700', color: '#fff' },
  headerSub: { fontSize: 10, color: 'rgba(255,255,255,0.5)', marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  alertBadge: { width: 26, height: 26, borderRadius: 13, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  alertBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  profileBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },

  tabBar: { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9', paddingHorizontal: 8 },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 10, gap: 3 },
  tabItemActive: { borderBottomWidth: 2, borderBottomColor: RED },
  tabLabel: { fontSize: 10, fontWeight: '600', color: '#94a3b8' },
  tabLabelActive: { color: RED },

  // Dashboard
  urgentBanner: { marginBottom: 12 },
  urgentBannerInner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16 },
  urgentTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
  urgentSub: { color: 'rgba(255,255,255,0.7)', fontSize: 11 },

  metricsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  metricCard: { flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 12, alignItems: 'center', gap: 4, borderTopWidth: 3, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },
  metricNum: { fontSize: 20, fontWeight: '800', color: DARK },
  metricLabel: { fontSize: 9, color: '#64748b', fontWeight: '600' },

  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: DARK },

  todayRow: { flexDirection: 'row', gap: 12 },
  todayItem: { flex: 1, backgroundColor: '#f8fafc', borderRadius: 12, padding: 14, alignItems: 'center' },
  todayNum: { fontSize: 24, fontWeight: '800', color: DARK },
  todayLabel: { fontSize: 10, color: '#64748b', marginTop: 2, fontWeight: '600' },

  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  typeIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  typeLabel: { fontSize: 12, color: '#334155', fontWeight: '500', width: 60 },
  typeBarBg: { flex: 1, height: 6, backgroundColor: '#f1f5f9', borderRadius: 3, overflow: 'hidden' },
  typeBarFill: { height: '100%', borderRadius: 3 },
  typeCount: { fontSize: 12, fontWeight: '700', width: 24, textAlign: 'right' },

  criticalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  criticalType: { fontSize: 13, fontWeight: '600', color: '#1e293b' },
  criticalUser: { fontSize: 11, color: '#94a3b8' },
  priorityBadge: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  priorityText: { color: '#fff', fontSize: 10, fontWeight: '800' },

  // Requests
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, gap: 6 },
  filterBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0' },
  filterBtnActive: { backgroundColor: DARK, borderColor: DARK },
  filterBtnText: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  filterBtnTextActive: { color: '#fff' },

  emptyBox: { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyText: { fontSize: 14, color: '#94a3b8' },

  requestCard: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 10, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 1 },
  requestHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  requestTypeIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  requestType: { fontSize: 13, fontWeight: '700', color: '#1e293b' },
  requestUser: { fontSize: 11, color: '#64748b', marginTop: 1 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 9, fontWeight: '700' },
  requestDesc: { fontSize: 12, color: '#475569', marginTop: 8, lineHeight: 18 },
  requestFooter: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#f8fafc' },
  requestTime: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  requestTimeText: { fontSize: 10, color: '#94a3b8' },
  requestLoc: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  requestLocText: { fontSize: 10, color: '#94a3b8' },
  prioritySmall: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginLeft: 'auto' },
  prioritySmallText: { fontSize: 9, fontWeight: '800' },

  // Tracking
  trackingHeader: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  trackingStatCard: { flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 14, alignItems: 'center', gap: 4, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },
  trackingStatNum: { fontSize: 20, fontWeight: '800', color: DARK },
  trackingStatLabel: { fontSize: 9, color: '#64748b', fontWeight: '600' },
  floorSection: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 10 },
  floorHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  floorBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: DARK, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  floorBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  floorCount: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  pilgrimRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  pilgrimAvatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  pilgrimName: { fontSize: 12, fontWeight: '600', color: '#1e293b' },
  pilgrimMeta: { fontSize: 10, color: '#94a3b8' },
  coordBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#f0fdf4', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
  coordText: { fontSize: 9, color: GREEN, fontWeight: '600' },
  moreText: { textAlign: 'center', color: '#94a3b8', fontSize: 11, marginTop: 6 },

  // Analytics
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiItem: { width: '47%', backgroundColor: '#f8fafc', borderRadius: 12, padding: 14, alignItems: 'center' },
  kpiNum: { fontSize: 28, fontWeight: '800' },
  kpiUnit: { fontSize: 10, color: '#94a3b8', marginTop: -2 },
  kpiLabel: { fontSize: 10, color: '#64748b', fontWeight: '600', marginTop: 4 },
  analyticsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  analyticsIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  analyticsLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  analyticsLabel: { fontSize: 12, color: '#334155', fontWeight: '500' },
  analyticsPct: { fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  analyticsBarBg: { height: 6, backgroundColor: '#f1f5f9', borderRadius: 3, overflow: 'hidden' },
  analyticsBarFill: { height: '100%', borderRadius: 3 },
  analyticsCount: { fontSize: 13, fontWeight: '700', width: 28, textAlign: 'right' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusLabel: { flex: 1, fontSize: 13, color: '#334155' },
  statusCount: { fontSize: 14, fontWeight: '700' },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: '#00000060', justifyContent: 'flex-end' },
  modal: { backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, maxHeight: '88%' },
  modalHandle: { width: 40, height: 4, backgroundColor: '#e2e8f0', borderRadius: 2, alignSelf: 'center', marginBottom: 14 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  modalTypeIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#1e293b' },
  modalId: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  infoItem: { width: '47%', backgroundColor: '#f8fafc', borderRadius: 10, padding: 10, gap: 3 },
  infoLabel: { fontSize: 10, color: '#94a3b8', fontWeight: '500' },
  infoValue: { fontSize: 12, color: '#1e293b', fontWeight: '600' },
  coordsBox: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#eff6ff', borderRadius: 8, padding: 10, marginBottom: 10 },
  coordsText: { fontSize: 12, color: BLUE, fontWeight: '600' },
  descBox: { backgroundColor: '#f8fafc', borderRadius: 10, padding: 12, marginBottom: 10 },
  descLabel: { fontSize: 10, color: '#94a3b8', fontWeight: '500', marginBottom: 3 },
  descText: { fontSize: 13, color: '#334155', lineHeight: 20 },
  currentStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, marginBottom: 10 },
  currentStatusText: { fontSize: 13, fontWeight: '700' },
  notesInput: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, padding: 12, fontSize: 13, minHeight: 60, marginBottom: 10, backgroundColor: '#f8fafc' },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 12, borderRadius: 12 },
  actionBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  closeBtn: { alignItems: 'center', paddingVertical: 8 },
  closeBtnText: { color: '#94a3b8', fontSize: 13, fontWeight: '500' },

  // Profile Modal
  profileOverlay: { flex: 1, backgroundColor: '#00000060', justifyContent: 'center', alignItems: 'center', padding: 30 },
  profileModal: { backgroundColor: '#fff', borderRadius: 24, padding: 24, width: '100%', maxWidth: 340 },
  profileHeader: { alignItems: 'center', marginBottom: 16 },
  profileAvatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: RED, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  profileName: { fontSize: 18, fontWeight: '700', color: DARK, textAlign: 'center' },
  profileDept: { fontSize: 12, color: '#64748b', marginTop: 4, textAlign: 'center' },
  profileRegion: { fontSize: 11, color: '#94a3b8', marginTop: 2, textAlign: 'center' },
  profileInfoRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  profileInfoItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#f8fafc', borderRadius: 10, padding: 10 },
  profileInfoText: { fontSize: 12, color: '#334155', fontWeight: '500' },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: RED, borderRadius: 12, paddingVertical: 13, marginBottom: 8 },
  logoutBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
