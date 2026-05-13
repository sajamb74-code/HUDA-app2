/**
 * Group Tracking Screen
 * ======================
 * شاشة تتبع أعضاء المجموعة والتواصل معهم
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
  Share,
  RefreshControl,
  Animated,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { WebView } from 'react-native-webview';

// Services
import * as groupService from '../services/groupTracking';
import { getLastPosition } from '../services/locationTracking';
import * as haptic from '../services/haptic';

// Use GroupMember from service
type Member = groupService.GroupMember;
type MemberStatus = Member['status'];

export default function GroupScreen() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'ar';
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();

  // State
  const [group, setGroup] = useState<groupService.Group | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [showChat, setShowChat] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const [newMessage, setNewMessage] = useState('');

  // Animations
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;

  // Initialize
  useEffect(() => {
    loadGroup();

    // Subscribe to member updates
    const unsubscribeMembers = groupService.onMembersUpdate((members) => {
      setGroup((prev) => (prev ? { ...prev, members } : null));
    });

    return () => {
      unsubscribeMembers();
    };
  }, []);

  // Load group data
  const loadGroup = async () => {
    const currentGroup = groupService.getCurrentGroup();
    if (currentGroup) {
      setGroup(currentGroup);
    }
  };

  // Create group
  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      Alert.alert(t('errors.required'));
      return;
    }

    setIsLoading(true);
    const newGroup = await groupService.createGroup(groupName);
    setIsLoading(false);

    if (newGroup) {
      setGroup(newGroup);
      setShowCreateModal(false);
      haptic.success();

      // Share group code
      Alert.alert(
        t('group.groupCode'),
        `${t('group.groupCode')}: ${newGroup.code}`,
        [
          { text: t('profile.cancel'), style: 'cancel' },
          {
            text: t('group.copyCode'),
            onPress: () => {
              Share.share({ message: newGroup.code });
            },
          },
        ]
      );
    } else {
      Alert.alert(t('errors.unknown'));
    }
  };

  // Join group
  const handleJoinGroup = async () => {
    if (!joinCode.trim()) {
      Alert.alert(t('errors.required'));
      return;
    }

    setIsLoading(true);
    const joinedGroup = await groupService.joinGroup(joinCode.toUpperCase());
    setIsLoading(false);

    if (joinedGroup) {
      setGroup(joinedGroup);
      setShowJoinModal(false);
      haptic.success();
    } else {
      Alert.alert(t('errors.unknown'));
    }
  };

  // Leave group
  const handleLeaveGroup = () => {
    Alert.alert(
      t('group.leaveGroup'),
      '',
      [
        { text: t('profile.cancel'), style: 'cancel' },
        {
          text: t('profile.save'),
          onPress: async () => {
            const success = await groupService.leaveGroup();
            if (success) {
              setGroup(null);
              haptic.mediumImpact();
            }
          },
        },
      ]
    );
  };

  // Send emergency alert
  const handleEmergencyAlert = async () => {
    Alert.alert(
      t('group.emergencyAlert'),
      t('group.emergencySent'),
      [
        { text: t('profile.cancel'), style: 'cancel' },
        {
          text: t('profile.save'),
          onPress: async () => {
            await groupService.sendEmergencyAlert();
            haptic.error();
          },
        },
      ]
    );
  };

  // View member on map
  const viewMemberOnMap = (member: Member) => {
    if (member.location) {
      // Navigate with params
      navigation.navigate('Navigation' as never);
    }
  };

  // Share location
  const shareMyLocation = async () => {
    const success = await groupService.shareMyLocation();
    if (success) {
      haptic.success();
    }
  };

  // Set meeting point
  const setMeetingPoint = () => {
    const myLocation = getLastPosition();
    if (!myLocation) {
      Alert.alert(t('errors.locationDenied'));
      return;
    }

    Alert.alert(
      t('group.setMeetingPoint'),
      '',
      [
        { text: t('profile.cancel'), style: 'cancel' },
        {
          text: t('profile.save'),
          onPress: async () => {
            await groupService.setMeetingPoint(
              myLocation.coords.latitude,
              myLocation.coords.longitude,
              t('group.meetingPoint')
            );
            haptic.success();
          },
        },
      ]
    );
  };

  // Send message
  const sendMessage = async () => {
    if (!newMessage.trim()) return;

    await groupService.sendMessage(newMessage);
    setMessages((prev) => [...prev, newMessage]);
    setNewMessage('');
    haptic.lightImpact();
  };

  // Refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadGroup();
    setRefreshing(false);
  }, []);

  // Get status color
  const getStatusColor = (status: MemberStatus) => {
    switch (status) {
      case 'arrived':
        return '#4CAF50';
      case 'in-transit':
        return '#FF9800';
      case 'waiting':
      default:
        return '#9E9E9E';
    }
  };

  // Get status text
  const getStatusText = (status: MemberStatus) => {
    switch (status) {
      case 'arrived':
        return t('group.arrived');
      case 'in-transit':
        return t('group.tracking');
      case 'waiting':
      default:
        return t('group.waitingFor');
    }
  };

  // No group view
  if (!group) {
    return (
      <View style={[s.container, { paddingTop: insets.top }]}>
        <View style={s.header}>
          <Text style={s.title}>{t('group.title')}</Text>
        </View>

        <View style={s.noGroupContainer}>
          <MaterialCommunityIcons
            name="account-group"
            size={80}
            color="#ccc"
          />
          <Text style={s.noGroupText}>{t('group.title')}</Text>
          <Text style={s.noGroupSubtext}>
            {isRTL
              ? 'أنشئ مجموعة أو انضم لمجموعة للبقاء على اتصال مع عائلتك وأصدقائك'
              : 'Create or join a group to stay connected with family and friends'}
          </Text>

          <TouchableOpacity
            style={s.primaryButton}
            onPress={() => setShowCreateModal(true)}
          >
            <Ionicons name="add-circle" size={24} color="#fff" />
            <Text style={s.buttonText}>{t('group.createGroup')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.secondaryButton}
            onPress={() => setShowJoinModal(true)}
          >
            <Ionicons name="log-in" size={24} color="#1B5E3B" />
            <Text style={s.secondaryButtonText}>{t('group.joinGroup')}</Text>
          </TouchableOpacity>
        </View>

        {/* Create Group Modal */}
        {showCreateModal && (
          <View style={s.modalOverlay}>
            <View style={s.modal}>
              <Text style={s.modalTitle}>{t('group.createGroup')}</Text>
              <TextInput
                style={s.input}
                placeholder={t('profile.name')}
                value={groupName}
                onChangeText={setGroupName}
                autoFocus
              />
              <View style={s.modalButtons}>
                <TouchableOpacity
                  style={s.modalCancelBtn}
                  onPress={() => setShowCreateModal(false)}
                >
                  <Text style={s.modalCancelText}>{t('profile.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.modalCreateBtn}
                  onPress={handleCreateGroup}
                  disabled={isLoading}
                >
                  <Text style={s.modalCreateText}>
                    {isLoading ? '...' : t('group.createGroup')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Join Group Modal */}
        {showJoinModal && (
          <View style={s.modalOverlay}>
            <View style={s.modal}>
              <Text style={s.modalTitle}>{t('group.joinGroup')}</Text>
              <TextInput
                style={s.input}
                placeholder={t('group.groupCode')}
                value={joinCode}
                onChangeText={setJoinCode}
                autoCapitalize="characters"
                maxLength={6}
                autoFocus
              />
              <View style={s.modalButtons}>
                <TouchableOpacity
                  style={s.modalCancelBtn}
                  onPress={() => setShowJoinModal(false)}
                >
                  <Text style={s.modalCancelText}>{t('profile.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.modalCreateBtn}
                  onPress={handleJoinGroup}
                  disabled={isLoading}
                >
                  <Text style={s.modalCreateText}>
                    {isLoading ? '...' : t('group.joinGroup')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </View>
    );
  }

  // Group view
  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={28} color="#1B5E3B" />
        </TouchableOpacity>

        <View style={s.headerCenter}>
          <Text style={s.title}>{group.name}</Text>
          <TouchableOpacity
            style={s.codeBadge}
            onPress={() => Share.share({ message: group.code })}
          >
            <Text style={s.codeText}>{group.code}</Text>
            <Ionicons name="copy" size={14} color="#fff" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity onPress={handleLeaveGroup}>
          <Ionicons name="exit-outline" size={24} color="#FF5722" />
        </TouchableOpacity>
      </View>

      {/* Action Buttons */}
      <View style={s.actionBar}>
        <TouchableOpacity style={s.actionBtn} onPress={shareMyLocation}>
          <Ionicons name="location" size={20} color="#1B5E3B" />
          <Text style={s.actionBtnText}>{t('group.shareLocation')}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={s.actionBtn} onPress={setMeetingPoint}>
          <Ionicons name="flag" size={20} color="#1B5E3B" />
          <Text style={s.actionBtnText}>{t('group.setMeetingPoint')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.actionBtn, s.emergencyBtn]}
          onPress={handleEmergencyAlert}
        >
          <Ionicons name="warning" size={20} color="#fff" />
          <Text style={[s.actionBtnText, s.emergencyText]}>
            {t('group.emergencyAlert')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Map Preview */}
      {group.meetingPoint && (
        <View style={s.mapPreview}>
          <WebView
            style={s.miniMap}
            source={{
              html: `
                <html>
                  <body style="margin:0">
                    <div id="map" style="width:100%;height:100%;"></div>
                    <script>
                      // Simplified map showing meeting point
                      document.body.innerHTML = '<div style="display:flex;justify-content:center;align-items:center;height:100%;background:#1B5E3B;"><span style="color:white;">📍 ${group.meetingPoint.name}</span></div>';
                    </script>
                  </body>
                </html>
              `,
            }}
          />
          <View style={s.mapOverlay}>
            <Text style={s.mapTitle}>{t('group.meetingPoint')}</Text>
            <Text style={s.mapCoords}>
              {group.meetingPoint.name}
            </Text>
          </View>
        </View>
      )}

      {/* Members List */}
      <ScrollView
        style={s.membersList}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text style={s.sectionTitle}>
          {t('group.members')} ({group.members.length})
        </Text>

        {group.members.map((member) => (
          <TouchableOpacity
            key={member.id}
            style={s.memberCard}
            onPress={() => setSelectedMember(member)}
          >
            <View style={s.memberAvatar}>
              <Text style={s.avatarText}>
                {member.name.charAt(0).toUpperCase()}
              </Text>
              <View
                style={[
                  s.onlineIndicator,
                  { backgroundColor: member.isOnline ? '#4CAF50' : '#9E9E9E' },
                ]}
              />
            </View>

            <View style={s.memberInfo}>
              <Text style={s.memberName}>{member.name}</Text>
              <View style={s.statusRow}>
                <View
                  style={[
                    s.statusDot,
                    { backgroundColor: getStatusColor(member.status) },
                  ]}
                />
                <Text style={s.statusText}>
                  {getStatusText(member.status)}
                </Text>
                {(member as any).distance && (
                  <Text style={s.distanceText}> · {(member as any).distance}m</Text>
                )}
              </View>
            </View>

            <View style={s.memberActions}>
              {member.location && (
                <TouchableOpacity
                  style={s.smallBtn}
                  onPress={() => viewMemberOnMap(member)}
                >
                  <Ionicons name="map" size={18} color="#1B5E3B" />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={s.smallBtn}
                onPress={() => setShowChat(true)}
              >
                <Ionicons name="chatbubble" size={18} color="#1B5E3B" />
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Chat Modal */}
      {showChat && (
        <View style={s.chatOverlay}>
          <View style={s.chatContainer}>
            <View style={s.chatHeader}>
              <Text style={s.chatTitle}>{t('group.groupChat')}</Text>
              <TouchableOpacity onPress={() => setShowChat(false)}>
                <Ionicons name="close" size={24} color="#1B5E3B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={s.chatMessages}>
              {messages.length === 0 && (
                <Text style={s.emptyChat}>{t('group.typeMessage')}</Text>
              )}
              {messages.map((msg, index) => (
                <View key={index} style={s.messageBubble}>
                  <Text style={s.messageText}>{msg}</Text>
                </View>
              ))}
            </ScrollView>

            <View style={s.chatInput}>
              <TextInput
                style={s.chatTextInput}
                placeholder={t('group.typeMessage')}
                value={newMessage}
                onChangeText={setNewMessage}
                multiline
              />
              <TouchableOpacity style={s.sendBtn} onPress={sendMessage}>
                <Ionicons name="send" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

// Styles
const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  headerCenter: {
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1B5E3B',
  },
  codeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1B5E3B',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    marginTop: 4,
  },
  codeText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1,
  },
  noGroupContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  noGroupText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 16,
  },
  noGroupSubtext: {
    fontSize: 14,
    color: '#888',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 32,
    lineHeight: 20,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1B5E3B',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
    marginBottom: 12,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#1B5E3B',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
  },
  secondaryButtonText: {
    color: '#1B5E3B',
    fontSize: 16,
    fontWeight: '600',
  },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modal: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1B5E3B',
    marginBottom: 16,
    textAlign: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
  },
  modalCancelText: {
    color: '#666',
    fontWeight: '600',
  },
  modalCreateBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#1B5E3B',
    alignItems: 'center',
  },
  modalCreateText: {
    color: '#fff',
    fontWeight: '600',
  },
  actionBar: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#f0fdf4',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  actionBtnText: {
    fontSize: 12,
    color: '#1B5E3B',
    fontWeight: '500',
  },
  emergencyBtn: {
    backgroundColor: '#FF5722',
    marginLeft: 'auto',
  },
  emergencyText: {
    color: '#fff',
  },
  mapPreview: {
    height: 120,
    margin: 12,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#1B5E3B',
  },
  miniMap: {
    ...StyleSheet.absoluteFillObject,
  },
  mapOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  mapTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1B5E3B',
  },
  mapCoords: {
    fontSize: 10,
    color: '#666',
  },
  membersList: {
    flex: 1,
    padding: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginBottom: 12,
    marginLeft: 4,
  },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  memberAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1B5E3B',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  avatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  onlineIndicator: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#fff',
  },
  memberInfo: {
    flex: 1,
    marginLeft: 12,
  },
  memberName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    color: '#666',
  },
  distanceText: {
    fontSize: 12,
    color: '#1B5E3B',
    fontWeight: '500',
  },
  memberActions: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chatOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  chatContainer: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '70%',
  },
  chatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  chatTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1B5E3B',
  },
  chatMessages: {
    padding: 16,
    maxHeight: 300,
  },
  emptyChat: {
    textAlign: 'center',
    color: '#999',
    marginTop: 20,
  },
  messageBubble: {
    backgroundColor: '#1B5E3B',
    padding: 12,
    borderRadius: 16,
    borderBottomRightRadius: 4,
    marginBottom: 8,
    alignSelf: 'flex-end',
    maxWidth: '80%',
  },
  messageText: {
    color: '#fff',
    fontSize: 14,
  },
  chatInput: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    gap: 8,
  },
  chatTextInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    maxHeight: 80,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1B5E3B',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
