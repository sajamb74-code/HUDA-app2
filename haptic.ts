/**
 * Groups Screen - Professional Group Management with Location Sharing
 * ============================================================================
 * Features:
 * - Create/Join/Leave groups with unique codes
 * - Member details with location (visible to creator)
 * - Haptic alerts to all members
 * - Location sharing permissions
 * - Real-time location updates (lat, lng, floor)
 */
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet,
  ActivityIndicator, TextInput, Modal, Alert, Clipboard,
  Switch, FlatList, Animated, Dimensions, RefreshControl,
  KeyboardAvoidingView, Platform, Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAccessToken } from '../services/api';
import * as haptic from '../services/haptic';
import { updateMockPosition } from '../services/locationTracking';

const GREEN = '#1B5E3B';
const LIGHT = '#f0fdf4';
const ORANGE = '#FF6B00';
const RED = '#ef4444';
const API   = process.env.EXPO_PUBLIC_API_URL;
const { width: SCREEN_W } = Dimensions.get('window');

// Types
interface Member {
  id: string;
  name: string;
  phone?: string;
  avatar?: string;
  role: 'owner' | 'admin' | 'member';
  lat?: number;
  lng?: number;
  floor?: number;
  lastUpdated?: string;
  locationShared?: boolean;
  shareLocationWith?: string[]; // Member IDs this user shares location with
}

interface Group {
  id: string;
  name: string;
  code: string;
  createdBy: string;
  memberCount: number;
}

interface AlertMessage {
  id: string;
  from: string;
  fromName: string;
  type: 'haptic' | 'message';
  message?: string;
  timestamp: string;
}

async function authFetch(path: string, opts: RequestInit = {}) {
  const token = await getAccessToken();
  return fetch(`${API}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(opts.headers ?? {}) },
  });
}

export default function GroupsScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'ar' ? 'ar' : 'en';
  const insets = useSafeAreaInsets();
  const navigation = useNavigation(); // <--- Added navigation reference
  const slideAnim = useRef(new Animated.Value(SCREEN_W)).current;

  // State
  const [groups, setGroups] = useState<Group[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [activeGroup, setActiveGroup] = useState<Group | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [showMemberDetail, setShowMemberDetail] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [showShareSettings, setShowShareSettings] = useState(false);

  // Form
  const [groupName, setGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');

  // Selected
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [alerts, setAlerts] = useState<AlertMessage[]>([]);

  // Location sharing
  const [shareWithAll, setShareWithAll] = useState(false);
  const [selectedShareMembers, setSelectedShareMembers] = useState<string[]>([]);

  // Real-time location
  const locationInterval = useRef<any>(null);

  // Fetch current user
  useEffect(() => {
    (async () => {
      try {
        const res = await authFetch('/users/me');
        const json = await res.json();
        setCurrentUserId(json.data?.id || '');
      } catch {}
    })();
  }, []);

  // Fetch groups
  const fetchGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/groups');
      const json = await res.json();
      const list: Group[] = (json.data ?? []).map((g: any) => ({
        id: g.id,
        name: g.name,
        code: g.code,
        createdBy: g.created_by || g.createdBy || g.owner_id,
        memberCount: g.member_count || g.memberCount || 0,
      }));
      setGroups(list);
      if (list.length > 0 && !activeGroup) setActiveGroup(list[0]);
    } catch {}
    setLoading(false);
  }, []);

  // Fetch members with details
  const fetchMembers = useCallback(async (groupId: string) => {
    try {
      const res = await authFetch(`/groups/${groupId}/members`);
      const json = await res.json();
      const list: Member[] = (json.data ?? []).map((m: any) => ({
        id: m.user_id || m.id,
        name: m.name,
        phone: m.phone,
        role: m.role || 'member',
        lat: m.lat,
        lng: m.lng,
        floor: m.floor,
        lastUpdated: m.last_updated,
        locationShared: m.location_shared ?? false,
        shareLocationWith: m.share_location_with ?? [],
      }));
      setMembers(list);
    } catch (e) {
      console.log('fetchMembers error:', e);
    }
  }, [activeGroup?.createdBy]);

  // Fetch alerts & show in-app notification for new ones
  const lastAlertId = useRef<string | null>(null);
  const fetchAlerts = useCallback(async () => {
    if (!activeGroup) return;
    try {
      const res = await authFetch(`/groups/${activeGroup.id}/alerts`);
      const json = await res.json();
      console.log('[Alerts] fetched:', json.data?.length || 0, 'lastId:', lastAlertId.current);
      const newAlerts: AlertMessage[] = (json.data ?? []).map((a: any) => ({
        id: a.id,
        from: a.sender_id || a.from,
        fromName: a.sender_name || a.fromName || '',
        type: a.type,
        message: a.message,
        timestamp: a.created_at || a.timestamp,
      }));
      
      // Detect new alert by comparing latest ID
      if (newAlerts.length > 0) {
        const latest = newAlerts[0];
        if (lastAlertId.current !== null && latest.id !== lastAlertId.current) {
          // New alert detected - notify all members
          haptic.heavyImpact();
          const senderLabel = latest.from === currentUserId
            ? (lang === 'ar' ? 'أنت' : 'You')
            : (latest.fromName || (lang === 'ar' ? 'عضو' : 'Member'));
          Alert.alert(
            lang === 'ar' ? '🚨 تنبيه مجموعة' : '🚨 Group Alert',
            latest.message || (lang === 'ar' ? `تنبيه من ${senderLabel}` : `Alert from ${senderLabel}`),
          );
        }
        lastAlertId.current = latest.id;
      }
      setAlerts(newAlerts);
    } catch (e) {
      console.log('fetchAlerts error:', e);
    }
  }, [activeGroup, currentUserId, lang]);

  // Initial load
  useEffect(() => { fetchGroups(); }, [fetchGroups]);
  useEffect(() => { if (activeGroup) { fetchMembers(activeGroup.id); fetchAlerts(); } }, [activeGroup, fetchMembers, fetchAlerts]);

  // Auto-refresh member locations + alerts every 5 seconds
  useEffect(() => {
    if (!activeGroup) return;

    const interval = setInterval(() => {
      fetchMembers(activeGroup.id);
      fetchAlerts();
    }, 5000);

    return () => clearInterval(interval);
  }, [activeGroup, fetchMembers, fetchAlerts]);

  // Note: Push notifications not available in Expo Go SDK 53+
  // Alerts are handled via polling (every 10s) + in-app Alert dialog above

  // Real-time location updates (every 10 seconds)
  useEffect(() => {
    if (!activeGroup) return;

    const updateLocation = async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted') return;

        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        await authFetch(`/groups/${activeGroup.id}/location`, {
          method: 'POST',
          body: JSON.stringify({
            lat: loc.coords.latitude,
            lng: loc.coords.longitude,
            floor: 0, // Default floor - can be enhanced
          }),
        });
        updateMockPosition(loc.coords.latitude, loc.coords.longitude);
      } catch {}
    };

    locationInterval.current = setInterval(updateLocation, 10000);
    updateLocation(); // Initial update

    return () => {
      if (locationInterval.current) clearInterval(locationInterval.current);
    };
  }, [activeGroup]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchGroups();
    if (activeGroup) await fetchMembers(activeGroup.id);
    setRefreshing(false);
  }, [fetchGroups, activeGroup, fetchMembers]);

  // Create group
  async function createGroup() {
    if (!groupName.trim()) return;
    try {
      const res = await authFetch('/groups', {
        method: 'POST',
        body: JSON.stringify({ name: groupName }),
      });
      const json = await res.json();
      setShowCreate(false);
      setGroupName('');
      await fetchGroups();
      setActiveGroup(json.data);
      haptic.success();
    } catch {
      Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'تعذر إنشاء المجموعة' : 'Failed to create group');
    }
  }

  // Join group
  async function joinGroup() {
    if (!joinCode.trim()) return;
    try {
      const res = await authFetch('/groups/join', {
        method: 'POST',
        body: JSON.stringify({ code: joinCode.toUpperCase() }),
      });
      if (!res.ok) {
        Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'الرمز غير صحيح' : 'Invalid code');
        return;
      }
      setShowJoin(false);
      setJoinCode('');
      await fetchGroups();
      haptic.success();
    } catch {
      Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'تعذر الانضمام' : 'Failed to join');
    }
  }

  // Leave group
  async function leaveGroup(groupId: string) {
    Alert.alert(
      lang === 'ar' ? 'مغادرة المجموعة' : 'Leave Group',
      lang === 'ar' ? 'هل أنت متأكد؟' : 'Are you sure?',
      [
        { text: lang === 'ar' ? 'إلغاء' : 'Cancel', style: 'cancel' },
        {
          text: lang === 'ar' ? 'مغادرة' : 'Leave',
          style: 'destructive',
          onPress: async () => {
            await authFetch(`/groups/${groupId}/leave`, { method: 'DELETE' });
            setActiveGroup(null);
            setMembers([]);
            fetchGroups();
            haptic.mediumImpact();
          },
        },
      ]
    );
  }

  // Send haptic alert to all members
  async function sendHapticAlert() {
    if (!activeGroup) return;
    try {
      haptic.heavyImpact(); // Local feedback
      await authFetch(`/groups/${activeGroup.id}/alerts`, {
        method: 'POST',
        body: JSON.stringify({ type: 'haptic', message: lang === 'ar' ? 'تنبيه من منشئ المجموعة' : 'Alert from group creator' }),
      });
      Alert.alert(lang === 'ar' ? 'تم' : 'Sent', lang === 'ar' ? 'تم إرسال التنبيه لجميع الأعضاء' : 'Alert sent to all members');
    } catch {
      Alert.alert(lang === 'ar' ? 'خطأ' : 'Error', lang === 'ar' ? 'تعذر إرسال التنبيه' : 'Failed to send alert');
    }
  }

  // Send custom message alert
  async function sendMessageAlert(message: string) {
    if (!activeGroup || !message.trim()) return;
    try {
      haptic.mediumImpact();
      await authFetch(`/groups/${activeGroup.id}/alerts`, {
        method: 'POST',
        body: JSON.stringify({ type: 'message', message: message.trim() }),
      });
    } catch {}
  }

  // Update location sharing settings
  async function updateLocationSharing() {
    if (!activeGroup) return;
    try {
      await authFetch(`/groups/${activeGroup.id}/location-sharing`, {
        method: 'POST',
        body: JSON.stringify({
          share_with_all: shareWithAll,
          share_with: selectedShareMembers,
        }),
      });
      Alert.alert(
        lang === 'ar' ? 'تم الحفظ' : 'Saved',
        lang === 'ar' ? 'تم حفظ إعدادات مشاركة الموقع' : 'Location sharing settings saved'
      );
      setShowShareSettings(false);
    } catch (e) {
      console.log('updateLocationSharing error:', e);
      Alert.alert(
        lang === 'ar' ? 'خطأ' : 'Error',
        lang === 'ar' ? 'فشل حفظ الإعدادات' : 'Failed to save settings'
      );
    }
  }

  // Open member detail
  function openMemberDetail(member: Member) {
    setSelectedMember(member);
    setShowMemberDetail(true);
    Animated.spring(slideAnim, {
      toValue: 0,
      useNativeDriver: true,
      friction: 8,
    }).start();
  }

  // Close member detail
  function closeMemberDetail() {
    Animated.timing(slideAnim, {
      toValue: SCREEN_W,
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      setShowMemberDetail(false);
      setSelectedMember(null);
    });
  }

  // Check if current user is creator (owner)
  const isCreator = activeGroup?.createdBy === currentUserId;

  // Check if can view member location
  const canViewLocation = (member: Member) => {
    if (isCreator) return true; // Creator sees all
    if (member.id === currentUserId) return true; // Self
    return member.locationShared && (shareWithAll || member.shareLocationWith?.includes(currentUserId));
  };

  // Format distance (if we had current user location)
  const formatCoords = (lat?: number, lng?: number) => {
    if (!lat || !lng) return lang === 'ar' ? 'غير متوفر' : 'Not available';
    return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  };

  return (
    <SafeAreaView style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.title}>{t('tabs.groups')}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {activeGroup && (
            <>
              <TouchableOpacity style={s.iconBtn} onPress={() => setShowAlerts(true)}>
                <View style={s.alertBadge}>
                  <Text style={s.alertBadgeText}>{alerts.length > 9 ? '9+' : alerts.length}</Text>
                </View>
                <Ionicons name="notifications-outline" size={20} color={GREEN} />
              </TouchableOpacity>
              <TouchableOpacity style={s.iconBtn} onPress={() => setShowShareSettings(true)}>
                <Ionicons name="location-outline" size={20} color={GREEN} />
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity style={s.iconBtn} onPress={() => setShowJoin(true)}>
            <Ionicons name="enter-outline" size={20} color={GREEN} />
          </TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={() => setShowCreate(true)}>
            <Ionicons name="add" size={22} color={GREEN} />
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={GREEN} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[GREEN]} />}
        >
          {groups.length === 0 ? (
            <View style={s.emptyBox}>
              <Ionicons name="people-outline" size={48} color="#cbd5e1" />
              <Text style={s.emptyTitle}>{lang === 'ar' ? 'لا توجد مجموعات' : 'No groups'}</Text>
              <Text style={s.emptyText}>{lang === 'ar' ? 'أنشئ مجموعة أو انضم بـ رمز' : 'Create a group or join with code'}</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <TouchableOpacity style={s.emptyBtn} onPress={() => setShowCreate(true)}>
                  <Text style={s.emptyBtnText}>{lang === 'ar' ? 'إنشاء' : 'Create'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.emptyBtn, { backgroundColor: '#f1f5f9' }]} onPress={() => setShowJoin(true)}>
                  <Text style={[s.emptyBtnText, { color: '#475569' }]}>{lang === 'ar' ? 'انضمام' : 'Join'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              {/* Group Selector */}
              {groups.length > 1 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                  {groups.map((g, idx) => (
                    <TouchableOpacity
                      key={g.id || `group-${idx}`}
                      style={[s.groupTab, activeGroup?.id === g.id && s.groupTabActive]}
                      onPress={() => setActiveGroup(g)}
                    >
                      <Text style={[s.groupTabText, activeGroup?.id === g.id && { color: '#fff' }]}>{g.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {/* Group Info Card */}
              {activeGroup && (
                <View style={s.groupCard}>
                  <View style={s.groupHeader}>
                    <View>
                      <Text style={s.groupName}>{activeGroup.name}</Text>
                      <Text style={s.groupMeta}>{members.length} {lang === 'ar' ? 'عضو' : 'members'}</Text>
                    </View>
                    {isCreator && (
                      <TouchableOpacity style={s.hapticBtn} onPress={sendHapticAlert}>
                        <Ionicons name="hand-left" size={18} color="#fff" />
                        <Text style={s.hapticBtnText}>{lang === 'ar' ? 'تنبيه' : 'Alert'}</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <View style={s.codeSection}>
                    <Text style={s.codeLabel}>{lang === 'ar' ? 'رمز المجموعة' : 'Group Code'}</Text>
                    <View style={s.codeRow}>
                      <Text style={s.codeValue}>{activeGroup.code}</Text>
                      <TouchableOpacity
                        style={s.copyBtn}
                        onPress={() => {
                          Clipboard.setString(activeGroup.code);
                          haptic.lightImpact();
                          Alert.alert('', lang === 'ar' ? 'تم النسخ' : 'Copied');
                        }}
                      >
                        <Ionicons name="copy-outline" size={15} color={GREEN} />
                        <Text style={s.copyText}>{lang === 'ar' ? 'نسخ' : 'Copy'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              )}

              {/* Members Section */}
              <View style={s.sectionHeader}>
                <Text style={s.sectionTitle}>{t('group.members')} ({members.length})</Text>
                {isCreator && (
                  <Text style={s.creatorBadge}>{lang === 'ar' ? 'منشئ' : 'Creator'}</Text>
                )}
              </View>

              {members.map((member, index) => (
                <TouchableOpacity
                  key={member.id || `member-${index}`}
                  style={s.memberCard}
                  onPress={() => openMemberDetail(member)}
                  activeOpacity={0.7}
                >
                  <View style={s.avatar}>
                    <Text style={s.avatarText}>{(member.name || '?')[0].toUpperCase()}</Text>
                    {member.lat && (
                      <View style={[s.dot, { backgroundColor: '#22c55e' }]} />
                    )}
                  </View>

                  <View style={s.memberInfo}>
                    <View style={s.memberRow}>
                      <Text style={s.memberName}>{member.name || (lang === 'ar' ? 'مستخدم' : 'User')}</Text>
                      {member.role === 'owner' && (
                        <View style={s.roleBadge}>
                          <Text style={s.roleText}>{lang === 'ar' ? 'منشئ' : 'Creator'}</Text>
                        </View>
                      )}
                    </View>

                    <Text style={s.memberSub}>
                      {canViewLocation(member) && member.lat
                        ? `${lang === 'ar' ? 'الطابق' : 'Floor'}: ${member.floor ?? 0} • ${lang === 'ar' ? 'تم التحديث' : 'Updated'} ${member.lastUpdated ? new Date(member.lastUpdated).toLocaleTimeString() : '—'}`
                        : (lang === 'ar' ? 'الموقع غير متاح' : 'Location not shared')
                      }
                    </Text>
                  </View>

                  <Ionicons name="chevron-back" size={20} color="#cbd5e1" />
                </TouchableOpacity>
              ))}

              {/* Leave Group */}
              {activeGroup && (
                <TouchableOpacity style={s.leaveBtn} onPress={() => leaveGroup(activeGroup.id)}>
                  <Ionicons name="exit-outline" size={18} color={RED} />
                  <Text style={s.leaveText}>{lang === 'ar' ? 'مغادرة المجموعة' : 'Leave Group'}</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* Member Detail Modal */}
      {showMemberDetail && selectedMember && (
        <Modal visible={showMemberDetail} transparent animationType="none" onRequestClose={closeMemberDetail}>
          <View style={s.detailOverlay}>
            <TouchableOpacity style={s.detailBackdrop} onPress={closeMemberDetail} />
            <Animated.View style={[s.detailSheet, { transform: [{ translateX: slideAnim }] }]}>
              <View style={s.detailHandle} />

              <View style={s.detailHeader}>
                <View style={[s.detailAvatar, { backgroundColor: selectedMember.role === 'owner' ? ORANGE : GREEN }]}>
                  <Text style={s.detailAvatarText}>{(selectedMember.name || '?')[0].toUpperCase()}</Text>
                </View>
                <Text style={s.detailName}>{selectedMember.name}</Text>
                <Text style={s.detailRole}>
                  {selectedMember.role === 'owner'
                    ? (lang === 'ar' ? 'منشئ المجموعة' : 'Group Creator')
                    : (lang === 'ar' ? 'عضو' : 'Member')
                  }
                </Text>
              </View>

              {/* Phone Number */}
              <View style={s.detailSection}>
                <Text style={s.detailLabel}>{lang === 'ar' ? 'رقم الهاتف' : 'Phone Number'}</Text>
                <View style={s.detailRow}>
                  <Ionicons name="call-outline" size={18} color={GREEN} />
                  <Text style={s.detailValue}>{selectedMember.phone || (lang === 'ar' ? 'غير متوفر' : 'Not available')}</Text>
                  {selectedMember.phone && (
                    <TouchableOpacity onPress={() => { Clipboard.setString(selectedMember.phone!); haptic.lightImpact(); }}>
                      <Ionicons name="copy-outline" size={18} color="#94a3b8" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Location Info - Visible to Creator or if Shared */}
              {(isCreator || canViewLocation(selectedMember)) && selectedMember.lat ? (
                <View style={s.detailSection}>
                  <Text style={s.detailLabel}>{lang === 'ar' ? 'الموقع الحالي' : 'Current Location'}</Text>

                  <View style={s.locationCard}>
                    <View style={s.locationRow}>
                      <MaterialIcons name="location-on" size={20} color={ORANGE} />
                      <Text style={s.locationCoords}>{formatCoords(selectedMember.lat, selectedMember.lng)}</Text>
                    </View>

                    <View style={s.locationMeta}>
                      <View style={s.locationItem}>
                        <Text style={s.locationLabel}>{lang === 'ar' ? 'الطابق' : 'Floor'}</Text>
                        <Text style={s.locationValue}>{selectedMember.floor ?? 0}</Text>
                      </View>
                      <View style={s.locationDivider} />
                      <View style={s.locationItem}>
                        <Text style={s.locationLabel}>{lang === 'ar' ? 'آخر تحديث' : 'Last Update'}</Text>
                        <Text style={s.locationValue}>
                          {selectedMember.lastUpdated
                            ? new Date(selectedMember.lastUpdated).toLocaleTimeString()
                            : '—'
                          }
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Navigate to Member Button */}
                  <TouchableOpacity
                    style={s.navigateBtn}
                    onPress={() => {
                      if (selectedMember?.lat && selectedMember?.lng) {
                        closeMemberDetail();
                        // @ts-ignore - navigation type
                        navigation.navigate('Navigation', {
                          destination: {
                            lat: selectedMember.lat,
                            lng: selectedMember.lng,
                            floor: selectedMember.floor || 0,
                            name: selectedMember.name,
                          }
                        });
                      }
                    }}
                  >
                    <Ionicons name="navigate" size={18} color="#fff" />
                    <Text style={s.navigateBtnText}>{lang === 'ar' ? 'الانتقال إلى موقعه' : 'Navigate to Location'}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={s.detailSection}>
                  <View style={s.noLocationBox}>
                    <MaterialIcons name="location-off" size={32} color="#cbd5e1" />
                    <Text style={s.noLocationText}>
                      {lang === 'ar'
                        ? 'الموقع غير متاح أو لم يتم مشاركته'
                        : 'Location not available or not shared'
                      }
                    </Text>
                  </View>
                </View>
              )}

              {/* Location Sharing Settings - For Self */}
              {selectedMember.id === currentUserId && (
                <View style={s.detailSection}>
                  <Text style={s.detailLabel}>{lang === 'ar' ? 'إعدادات مشاركة الموقع' : 'Location Sharing Settings'}</Text>
                  <TouchableOpacity
                    style={s.shareSettingsBtn}
                    onPress={() => { closeMemberDetail(); setTimeout(() => setShowShareSettings(true), 350); }}
                  >
                    <Ionicons name="settings-outline" size={18} color={GREEN} />
                    <Text style={s.shareSettingsText}>{lang === 'ar' ? 'تعديل الصلاحيات' : 'Edit Permissions'}</Text>
                    <Ionicons name="chevron-forward" size={18} color="#94a3b8" />
                  </TouchableOpacity>
                </View>
              )}

              <TouchableOpacity style={s.closeBtn} onPress={closeMemberDetail}>
                <Text style={s.closeBtnText}>{lang === 'ar' ? 'إغلاق' : 'Close'}</Text>
              </TouchableOpacity>
            </Animated.View>
          </View>
        </Modal>
      )}

      {/* Location Sharing Settings Modal */}
      <Modal visible={showShareSettings} transparent animationType="slide" onRequestClose={() => setShowShareSettings(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>{lang === 'ar' ? 'مشاركة الموقع' : 'Share Location'}</Text>
              <TouchableOpacity onPress={() => setShowShareSettings(false)}>
                <Ionicons name="close" size={24} color="#64748b" />
              </TouchableOpacity>
            </View>

            <View style={s.shareOption}>
              <View style={s.shareOptionText}>
                <Text style={s.shareOptionTitle}>{lang === 'ar' ? 'مشاركة مع الجميع' : 'Share with Everyone'}</Text>
                <Text style={s.shareOptionDesc}>{lang === 'ar' ? 'جميع أعضاء المجموعة يمكنهم رؤية موقعك' : 'All group members can see your location'}</Text>
              </View>
              <Switch
                value={shareWithAll}
                onValueChange={(v) => { setShareWithAll(v); if (v) setSelectedShareMembers([]); }}
                trackColor={{ false: '#cbd5e1', true: GREEN }}
                thumbColor="#fff"
              />
            </View>

            {!shareWithAll && (
              <>
                <Text style={s.selectTitle}>{lang === 'ar' ? 'أو اختر أعضاء محددين' : 'Or select specific members'}</Text>
                {members.filter(m => m.id !== currentUserId).map((member, idx) => (
                  <TouchableOpacity
                    key={member.id || `share-member-${idx}`}
                    style={s.selectItem}
                    onPress={() => {
                      if (selectedShareMembers.includes(member.id)) {
                        setSelectedShareMembers(prev => prev.filter(id => id !== member.id));
                      } else {
                        setSelectedShareMembers(prev => [...prev, member.id]);
                      }
                      haptic.lightImpact();
                    }}
                  >
                    <View style={s.selectAvatar}>
                      <Text style={s.selectAvatarText}>{(member.name || '?')[0].toUpperCase()}</Text>
                    </View>
                    <Text style={s.selectName}>{member.name}</Text>
                    <View style={[s.checkbox, selectedShareMembers.includes(member.id) && s.checkboxChecked]}>
                      {selectedShareMembers.includes(member.id) && <Ionicons name="checkmark" size={14} color="#fff" />}
                    </View>
                  </TouchableOpacity>
                ))}
              </>
            )}

            <TouchableOpacity style={s.saveBtn} onPress={updateLocationSharing}>
              <Text style={s.saveBtnText}>{lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Alerts Modal */}
      <Modal visible={showAlerts} transparent animationType="slide" onRequestClose={() => setShowAlerts(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>{lang === 'ar' ? 'التنبيهات' : 'Alerts'}</Text>
              <TouchableOpacity onPress={() => setShowAlerts(false)}>
                <Ionicons name="close" size={24} color="#64748b" />
              </TouchableOpacity>
            </View>

            {alerts.length === 0 ? (
              <View style={s.emptyAlerts}>
                <Ionicons name="notifications-off-outline" size={48} color="#cbd5e1" />
                <Text style={s.emptyAlertsText}>{lang === 'ar' ? 'لا توجد تنبيهات' : 'No alerts'}</Text>
              </View>
            ) : (
              <FlatList
                data={alerts}
                keyExtractor={(item, index) => item.id || `alert-${index}`}
                renderItem={({ item }) => (
                  <View style={s.alertItem}>
                    <View style={[s.alertIcon, { backgroundColor: item.type === 'haptic' ? '#fef3c7' : '#f0fdf4' }]}>
                      <Ionicons name={item.type === 'haptic' ? 'hand-left' : 'chatbubble'} size={20} color={item.type === 'haptic' ? ORANGE : GREEN} />
                    </View>
                    <View style={s.alertContent}>
                      <Text style={s.alertFrom}>{item.fromName}</Text>
                      <Text style={s.alertMessage}>{item.message || (lang === 'ar' ? 'تنبيه اهتزاز' : 'Haptic Alert')}</Text>
                      <Text style={s.alertTime}>{new Date(item.timestamp).toLocaleString()}</Text>
                    </View>
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* Create Modal */}
      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={s.keyboardAvoidingContainer}
        >
          <View style={s.modalOverlay}>
            <TouchableOpacity style={s.modalBackdrop} onPress={() => { Keyboard.dismiss(); setShowCreate(false); }} />
            <View style={s.modal}>
              <Text style={s.modalTitle}>{lang === 'ar' ? 'إنشاء مجموعة' : 'Create Group'}</Text>
            <TextInput
              style={s.input}
              placeholder={lang === 'ar' ? 'اسم المجموعة' : 'Group name'}
              value={groupName}
              onChangeText={setGroupName}
            />
            <TouchableOpacity style={s.modalBtn} onPress={createGroup}>
              <Text style={s.modalBtnText}>{lang === 'ar' ? 'إنشاء' : 'Create'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowCreate(false)}>
              <Text style={s.cancelText}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</Text>
            </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Join Modal */}
      <Modal visible={showJoin} transparent animationType="slide" onRequestClose={() => setShowJoin(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={s.keyboardAvoidingContainer}
        >
          <View style={s.modalOverlay}>
            <TouchableOpacity style={s.modalBackdrop} onPress={() => { Keyboard.dismiss(); setShowJoin(false); }} />
            <View style={s.modal}>
              <Text style={s.modalTitle}>{lang === 'ar' ? 'الانضمام لمجموعة' : 'Join Group'}</Text>
            <TextInput
              style={s.input}
              placeholder={lang === 'ar' ? 'أدخل رمز المجموعة' : 'Enter group code'}
              value={joinCode}
              onChangeText={setJoinCode}
              autoCapitalize="characters"
            />
            <TouchableOpacity style={s.modalBtn} onPress={joinGroup}>
              <Text style={s.modalBtnText}>{lang === 'ar' ? 'انضمام' : 'Join'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowJoin(false)}>
              <Text style={s.cancelText}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</Text>
            </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  // Root & Header
  root: { flex: 1, backgroundColor: '#f8fafc' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  title: { fontSize: 20, fontWeight: '800', color: '#1e293b' },
  iconBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center' },
  alertBadge: { position: 'absolute', top: -2, right: -2, backgroundColor: RED, borderRadius: 10, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  alertBadgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },

  // Empty State
  emptyBox: { alignItems: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#1e293b', marginTop: 14 },
  emptyText: { fontSize: 13, color: '#94a3b8', marginTop: 6 },
  emptyBtn: { backgroundColor: GREEN, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12 },
  emptyBtnText: { color: '#fff', fontWeight: '700' },

  // Group Selector
  groupTab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f1f5f9', marginRight: 8 },
  groupTabActive: { backgroundColor: GREEN },
  groupTabText: { fontSize: 13, fontWeight: '600', color: '#475569' },

  // Group Card
  groupCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 16, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  groupName: { fontSize: 18, fontWeight: '700', color: '#1e293b' },
  groupMeta: { fontSize: 13, color: '#64748b', marginTop: 2 },
  hapticBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: ORANGE, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  hapticBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  codeSection: { backgroundColor: LIGHT, borderRadius: 12, padding: 12 },
  codeLabel: { fontSize: 11, color: '#64748b', marginBottom: 6 },
  codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  codeValue: { fontSize: 28, fontWeight: '800', color: GREEN, letterSpacing: 4 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  copyText: { color: GREEN, fontWeight: '600', fontSize: 12 },

  // Section Header
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: '#94a3b8' },
  creatorBadge: { fontSize: 11, fontWeight: '600', color: GREEN, backgroundColor: LIGHT, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },

  // Member Card
  memberCard: { backgroundColor: '#fff', borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 1 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  avatarText: { color: GREEN, fontWeight: '700', fontSize: 20 },
  dot: { position: 'absolute', bottom: 2, right: 2, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
  memberInfo: { flex: 1 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberName: { fontSize: 15, fontWeight: '600', color: '#1e293b' },
  roleBadge: { backgroundColor: '#fef3c7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  roleText: { fontSize: 10, fontWeight: '700', color: ORANGE },
  memberSub: { fontSize: 12, color: '#64748b', marginTop: 2 },

  // Leave Button
  leaveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#fff1f2', borderRadius: 14, padding: 16, marginTop: 8 },
  leaveText: { color: RED, fontWeight: '700' },

  // Detail Modal
  detailOverlay: { flex: 1, flexDirection: 'row' },
  detailBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  detailSheet: { width: '80%', maxWidth: 360, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, elevation: 10 },
  detailHandle: { width: 40, height: 4, backgroundColor: '#e2e8f0', borderRadius: 2, alignSelf: 'center', marginVertical: 12 },
  detailHeader: { alignItems: 'center', paddingVertical: 20, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  detailAvatar: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  detailAvatarText: { color: '#fff', fontWeight: '800', fontSize: 32 },
  detailName: { fontSize: 20, fontWeight: '700', color: '#1e293b' },
  detailRole: { fontSize: 13, color: '#64748b', marginTop: 4 },
  detailSection: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  detailLabel: { fontSize: 12, fontWeight: '600', color: '#94a3b8', marginBottom: 8, textTransform: 'uppercase' },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: LIGHT, padding: 12, borderRadius: 10 },
  detailValue: { flex: 1, fontSize: 15, fontWeight: '600', color: '#1e293b' },

  // Location Card
  locationCard: { backgroundColor: LIGHT, borderRadius: 12, padding: 16 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  locationCoords: { flex: 1, fontSize: 14, fontWeight: '600', color: '#1e293b', fontFamily: 'monospace' },
  locationMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  locationItem: { alignItems: 'center' },
  locationLabel: { fontSize: 11, color: '#64748b', marginBottom: 2 },
  locationValue: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  locationDivider: { width: 1, height: 24, backgroundColor: '#e2e8f0' },
  noLocationBox: { alignItems: 'center', paddingVertical: 24 },
  noLocationText: { fontSize: 13, color: '#94a3b8', marginTop: 8 },

  // Buttons
  navigateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: GREEN, padding: 14, borderRadius: 12, marginTop: 12 },
  navigateBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  shareSettingsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: LIGHT, padding: 14, borderRadius: 12 },
  shareSettingsText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#1e293b', marginLeft: 12 },
  closeBtn: { backgroundColor: '#f1f5f9', padding: 14, borderRadius: 12, margin: 16, alignItems: 'center' },
  closeBtnText: { color: '#64748b', fontWeight: '700' },

  // Modals
  keyboardAvoidingContainer: { flex: 1 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  modalContent: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '80%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modal: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#1e293b', textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 14, fontSize: 15, textAlign: 'right' },
  modalBtn: { backgroundColor: GREEN, borderRadius: 12, padding: 14, alignItems: 'center' },
  modalBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  cancelText: { textAlign: 'center', color: '#94a3b8', paddingVertical: 8 },

  // Sharing Settings
  shareOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  shareOptionText: { flex: 1 },
  shareOptionTitle: { fontSize: 15, fontWeight: '600', color: '#1e293b' },
  shareOptionDesc: { fontSize: 12, color: '#64748b', marginTop: 2 },
  selectTitle: { fontSize: 13, fontWeight: '700', color: '#94a3b8', marginTop: 16, marginBottom: 12 },
  selectItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  selectAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center' },
  selectAvatarText: { color: GREEN, fontWeight: '700' },
  selectName: { flex: 1, fontSize: 15, fontWeight: '500', color: '#1e293b' },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#cbd5e1', alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: GREEN, borderColor: GREEN },
  saveBtn: { backgroundColor: GREEN, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 20 },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  // Alerts
  emptyAlerts: { alignItems: 'center', paddingVertical: 40 },
  emptyAlertsText: { fontSize: 14, color: '#94a3b8', marginTop: 8 },
  alertItem: { flexDirection: 'row', gap: 12, padding: 12, backgroundColor: '#f8fafc', borderRadius: 12, marginBottom: 8 },
  alertIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  alertContent: { flex: 1 },
  alertFrom: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  alertMessage: { fontSize: 13, color: '#64748b', marginTop: 2 },
  alertTime: { fontSize: 11, color: '#94a3b8', marginTop: 4 },
});
