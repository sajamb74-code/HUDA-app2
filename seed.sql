import './global.css';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View, ActivityIndicator, DeviceEventEmitter } from 'react-native';
import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { initI18n } from './src/i18n/i18n';
import { useTranslation } from 'react-i18next';
import { getAccessToken } from './src/services/api';

import AuthNavigator    from './src/screens/auth/AuthNavigator';
import HomeScreen       from './src/screens/HomeScreen';
import NavigationScreen from './src/screens/NavigationScreen';
import GroupsScreen     from './src/screens/GroupsScreen';
import GroupScreen      from './src/screens/GroupScreen';
import ProfileScreen    from './src/screens/ProfileScreen';
import ARScreen         from './src/screens/ARScreen';
import EmergencyScreen  from './src/screens/EmergencyScreen';
import StaffDashboardScreen from './src/screens/StaffDashboardScreen';
import MapScreen        from './src/screens/MapScreen';
import TranslationScreen from './src/screens/TranslationScreen';

export type RootStackParamList = {
  Main: undefined;
  AR: undefined;
  Emergency: undefined;
  StaffDashboard: undefined;
  Group: undefined;
  Map: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab   = createBottomTabNavigator();

function MainTabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: { backgroundColor: '#fff', borderTopColor: '#f1f5f9', height: 62, paddingBottom: 8, paddingTop: 6 },
        tabBarActiveTintColor: '#1B5E3B',
        tabBarInactiveTintColor: '#94a3b8',
        tabBarIcon: ({ focused, color, size }) => {
          const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
            Home:        focused ? 'home'     : 'home-outline',
            Navigation:  focused ? 'map'      : 'map-outline',
            Translation: focused ? 'language'  : 'language',
            Groups:      focused ? 'people'   : 'people-outline',
            Profile:     focused ? 'person'   : 'person-outline',
          };
          return <Ionicons name={icons[route.name] ?? 'ellipse'} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Home"       component={HomeScreen}       options={{ title: t('tabs.home') }} />
      <Tab.Screen name="Navigation"  component={NavigationScreen}  options={{ title: t('tabs.navigation') }} />
      <Tab.Screen name="Translation" component={TranslationScreen} options={{ title: t('tabs.translation') }} />
      <Tab.Screen name="Groups"      component={GroupsScreen}      options={{ title: t('tabs.groups') }} />
      <Tab.Screen name="Profile"    component={ProfileScreen}    options={{ title: t('tabs.profile') }} />
    </Tab.Navigator>
  );
}

const API = process.env.EXPO_PUBLIC_API_URL;

export default function App() {
  const [i18nReady, setI18nReady] = useState(false);
  const [authed, setAuthed]       = useState(false);
  const [isStaff, setIsStaff]     = useState(false);
  const [checking, setChecking]   = useState(false);

  useEffect(() => {
    initI18n().then(() => setI18nReady(true));
    const sub = DeviceEventEmitter.addListener('logout', () => {
      setAuthed(false);
      setIsStaff(false);
    });
    return () => sub.remove();
  }, []);

  async function checkStaffRole() {
    setChecking(true);
    try {
      const token = await getAccessToken();
      if (!token) { setChecking(false); return; }
      const res = await fetch(`${API}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        const data = json.data;
        if (data?.is_staff && data?.staff?.permissions) {
          const perms: string[] = data.staff.permissions;
          if (perms.includes('handle_emergency') || perms.includes('full_control')) {
            setIsStaff(true);
          }
        }
      }
    } catch (e) {
      console.log('[App] staff check error:', e);
    }
    setChecking(false);
  }

  function handleAuthenticated() {
    setAuthed(true);
    checkStaffRole();
  }

  if (!i18nReady) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' }}>
        <ActivityIndicator size="large" color="#1B5E3B" />
      </View>
    );
  }

  if (!authed) {
    return (
      <SafeAreaProvider>
        <AuthNavigator onAuthenticated={handleAuthenticated} />
      </SafeAreaProvider>
    );
  }

  if (checking) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0f172a' }}>
        <ActivityIndicator size="large" color="#DC2626" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {isStaff ? (
            <>
              <Stack.Screen name="StaffDashboard" component={StaffDashboardScreen} />
              <Stack.Screen name="Main"         component={MainTabs} />
            </>
          ) : (
            <>
              <Stack.Screen name="Main"         component={MainTabs} />
              <Stack.Screen name="StaffDashboard" component={StaffDashboardScreen} />
            </>
          )}
          <Stack.Screen name="AR"           component={ARScreen} />
          <Stack.Screen name="Emergency"    component={EmergencyScreen} />
          <Stack.Screen name="Group"        component={GroupScreen} />
          <Stack.Screen name="Map"          component={MapScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
