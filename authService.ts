/**
 * AR Navigation Screen - واجهة واقع معزز احترافية
 * ================================================
 * - Tilt-compensated heading (Accelerometer + Magnetometer) — يعمل بأي زاوية ميل
 * - خطوات ملاحة من Backend مع تقدم تلقائي
 * - اتجاهات ديناميكية: لو انعطفت يساراً يتعرف ويحدّث للأمام فوراً
 * - خدمات سريعة، صوت، هابتيك، جويستيك
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Alert,
  ScrollView,
  Modal,
  Easing,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Magnetometer, Accelerometer } from 'expo-sensors';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as voiceGuidance from '../services/voiceGuidance';
import * as haptic from '../services/haptic';
import { updateMockPosition } from '../services/locationTracking';
import { getAccessToken } from '../services/api';

const MOCK_POS = { lat: 21.4225, lng: 39.8262 };

// ── Geo Helpers ──────────────────────────────────────────────────────────────
function calcBearing(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function calcDist(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000, toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Tilt-compensated heading using Accelerometer + Magnetometer.
 * Works whether the phone is upright (portrait), tilted, or flat.
 */
function computeTiltHeading(
  ax: number, ay: number, az: number,
  mx: number, my: number, mz: number,
): number | null {
  const normA = Math.sqrt(ax * ax + ay * ay + az * az);
  if (normA < 0.1) return null;
  const gx = ax / normA, gy = ay / normA, gz = az / normA;

  // East = gravity x magnetic
  let ex = gy * mz - gz * my;
  let ey = gz * mx - gx * mz;
  let ez = gx * my - gy * mx;
  const normE = Math.sqrt(ex * ex + ey * ey + ez * ez);
  if (normE < 0.01) return null;
  ex /= normE; ey /= normE; ez /= normE;

  // North = East x gravity
  const nx = ey * gz - ez * gy;
  const ny = ez * gx - ex * gz;
  const nz = ex * gy - ey * gx;

  // tiltH ~ 0 when flat, ~ 1 when upright
  const tiltH = Math.sqrt(gx * gx + gy * gy);

  let heading: number;
  if (tiltH > 0.25) {
    // Phone tilted/upright: camera direction (-Z axis)
    heading = Math.atan2(-ez, -nz) * (180 / Math.PI);
  } else {
    // Phone nearly flat: top of phone (Y axis)
    heading = Math.atan2(ey, ny) * (180 / Math.PI);
  }
  return ((heading + 360) % 360);
}

function getDirectionInfo(angle: number, lang: string) {
  const a = ((angle % 360) + 360) % 360;
  const ar = lang === 'ar';
  if (a < 20 || a >= 340)  return { key: 'forward',     label: ar ? '\u0633\u0650\u0631 \u0644\u0644\u0623\u0645\u0627\u0645'    : 'Go Straight',   icon: 'arrow-up' as const,            color: '#22c55e' };
  if (a < 55)              return { key: 'slightRight',  label: ar ? '\u064a\u0645\u064a\u0646 \u0642\u0644\u064a\u0644\u0627\u064b'   : 'Slight Right',  icon: 'arrow-forward' as const,       color: '#84cc16' };
  if (a < 110)             return { key: 'right',        label: ar ? '\u0627\u062a\u062c\u0647 \u064a\u0645\u064a\u0646\u0627\u064b'   : 'Turn Right',    icon: 'arrow-forward' as const,       color: '#f59e0b' };
  if (a < 160)             return { key: 'sharpRight',   label: ar ? '\u064a\u0645\u064a\u0646 \u062d\u0627\u062f'      : 'Sharp Right',   icon: 'return-down-forward' as const, color: '#f97316' };
  if (a < 200)             return { key: 'uTurn',        label: ar ? '\u0627\u0633\u062a\u062f\u0650\u0631 \u0644\u0644\u062e\u0644\u0641'  : 'U-Turn',        icon: 'refresh' as const,             color: '#ef4444' };
  if (a < 250)             return { key: 'sharpLeft',    label: ar ? '\u064a\u0633\u0627\u0631 \u062d\u0627\u062f'      : 'Sharp Left',    icon: 'return-down-back' as const,    color: '#f97316' };
  if (a < 305)             return { key: 'left',         label: ar ? '\u0627\u062a\u062c\u0647 \u064a\u0633\u0627\u0631\u0627\u064b'   : 'Turn Left',     icon: 'arrow-back' as const,          color: '#f59e0b' };
  return                          { key: 'slightLeft',   label: ar ? '\u064a\u0633\u0627\u0631 \u0642\u0644\u064a\u0644\u0627\u064b'   : 'Slight Left',   icon: 'arrow-back' as const,          color: '#84cc16' };
}

function getHeadingName(h: number, ar: boolean) {
  const dirs = ar
    ? ['\u0634\u0645\u0627\u0644','\u0634\u0645\u0627\u0644 \u0634\u0631\u0642','\u0634\u0631\u0642','\u062c\u0646\u0648\u0628 \u0634\u0631\u0642','\u062c\u0646\u0648\u0628','\u062c\u0646\u0648\u0628 \u063a\u0631\u0628','\u063a\u0631\u0628','\u0634\u0645\u0627\u0644 \u063a\u0631\u0628']
    : ['N','NE','E','SE','S','SW','W','NW'];
  return dirs[Math.round(h / 45) % 8];
}

// ── Types ────────────────────────────────────────────────────────────────────
interface RouteStep {
  instruction: string;
  distance_m: number;
  lat: number;
  lng: number;
  floor: number;
  floor_change: number;
  step_type: string;
  icon: string;
}
interface Dest { id: string; name: string; lat: number; lng: number; icon: string; color: string; type?: string; }

// ── Fetch POIs ───────────────────────────────────────────────────────────────
async function fetchAllPOIs(): Promise<Dest[]> {
  try {
    const token = await getAccessToken();
    const API_URL = process.env.EXPO_PUBLIC_API_URL;
    const res = await fetch(`${API_URL}/pois`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (res.ok) {
      const json = await res.json();
      const items = (json.data ?? json.pois ?? []).map((p: any) => ({
        id: p.id,
        name: p.name_ar || p.name_en || p.name,
        lat: p.latitude ?? p.lat,
        lng: p.longitude ?? p.lng,
        icon: p.icon || '\u{1F4CD}',
        color: p.color || '#1B5E3B',
      }));
      return items;
    }
  } catch (e) { console.warn('fetchAllPOIs error:', e); }
  return [];
}

// ── Fetch route steps from backend ───────────────────────────────────────────
async function fetchRouteSteps(from: {lat:number,lng:number}, to: {lat:number,lng:number}, name: string): Promise<RouteStep[]> {
  try {
    const apiBase = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
    const url = apiBase.endsWith('/api/v1') ? `${apiBase}/routing/route` : `${apiBase}/api/v1/routing/route`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from_lat: from.lat, from_lng: from.lng,
        target_lat: to.lat, target_lng: to.lng,
        target_name: name, target_level: '0', user_level: '0',
      }),
    });
    if (res.ok) {
      const d = await res.json();
      if (d.found && d.steps?.length) {
        return d.steps.map((s: any) => ({
          instruction: s.instruction, distance_m: Math.round(s.distance_m),
          lat: s.lat ?? to.lat, lng: s.lng ?? to.lng,
          floor: s.floor ?? 0, floor_change: s.floor_change ?? 0,
          step_type: s.step_type ?? 'walk', icon: s.icon ?? 'navigate',
        }));
      }
    }
  } catch (e) { console.warn('fetchRouteSteps error:', e); }
  return [];
}

// ══════════════════════════════════════════════════════════════════════════════
export default function ARScreen() {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'ar' ? 'ar' : 'en';
  const ar = lang === 'ar';
  const navigation = useNavigation();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  // ── State ──
  const [heading, setHeading] = useState(0);
  const prevHeading = useRef(0);
  const compassAnim = useRef(new Animated.Value(0)).current;
  const arrowScale = useRef(new Animated.Value(1)).current;

  const [userPos, setUserPos] = useState(MOCK_POS);
  const [distance, setDistance] = useState<number | null>(null);

  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [isHapticEnabled, setIsHapticEnabled] = useState(true);
  const [isGPSMode, setIsGPSMode] = useState(false); // false = Simulation (default), true = GPS
  const [gpsPermissionGranted, setGpsPermissionGranted] = useState<boolean | null>(null);
  const lastSpokenDir = useRef('');
  const lastSpokenAt = useRef(0);
  const locationSubscription = useRef<any>(null);

  const [destinations, setDestinations] = useState<Dest[]>([]);
  const [selectedDest, setSelectedDest] = useState<Dest | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [loadingDests, setLoadingDests] = useState(true);
  const [showQuickServices, setShowQuickServices] = useState(false);
  const [serviceLoading, setServiceLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Route steps from backend
  const [routeSteps, setRouteSteps] = useState<RouteStep[]>([]);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [routeLoaded, setRouteLoaded] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [gpsLocation, setGpsLocation] = useState<{lat: number, lng: number} | null>(null);

  // Refs to avoid circular dependencies in callbacks
  const arrivedRef = useRef(arrived);
  const currentStepIdxRef = useRef(currentStepIdx);
  const routeStepsRef = useRef(routeSteps);

  useEffect(() => { arrivedRef.current = arrived; }, [arrived]);
  useEffect(() => { currentStepIdxRef.current = currentStepIdx; }, [currentStepIdx]);
  useEffect(() => { routeStepsRef.current = routeSteps; }, [routeSteps]);

  // Accelerometer for tilt compensation
  const accelRef = useRef({ x: 0, y: -1, z: 0 });

  const targetLocation = route.params?.targetLocation;
  const targetName = route.params?.targetName;

  // ── Pulse animation ──
  useEffect(() => {
    const pulse = () => {
      Animated.sequence([
        Animated.timing(arrowScale, { toValue: 1.12, duration: 700, useNativeDriver: true }),
        Animated.timing(arrowScale, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]).start(() => pulse());
    };
    pulse();
  }, []);

  // ── Accelerometer: track device tilt ──
  useEffect(() => {
    Accelerometer.setUpdateInterval(100);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      accelRef.current = { x, y, z };
    });
    return () => sub.remove();
  }, []);

  // ── Check GPS permission on mount ───────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      setGpsPermissionGranted(status === 'granted');
    })();
  }, []);

  // ── GPS Location Tracking ──
  useEffect(() => {
    if (!isGPSMode) {
      // Simulation mode - use mock position
      setUserPos(MOCK_POS);
      return;
    }

    // GPS mode - only start if permission is granted
    if (gpsPermissionGranted !== true) return;

    (async () => {
      try {
        const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        const newPos = { lat: location.coords.latitude, lng: location.coords.longitude };
        setGpsLocation(newPos);
        setUserPos(newPos);

        // Watch for position updates
        locationSubscription.current = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 2000 },
          (location) => {
            const newPos = { lat: location.coords.latitude, lng: location.coords.longitude };
            setGpsLocation(newPos);
            setUserPos(newPos);
          }
        );
      } catch (e) {
        console.log('AR: Error getting GPS location:', e);
      }
    })();

    return () => {
      if (locationSubscription.current) {
        locationSubscription.current.remove();
        locationSubscription.current = null;
      }
    };
  }, [isGPSMode, gpsPermissionGranted]);

  // ── Toggle GPS Mode ──────────────────────────────────────────────────────
  const toggleGPSMode = useCallback(async () => {
    if (isGPSMode) {
      setIsGPSMode(false);
      return;
    }

    const { status } = await Location.requestForegroundPermissionsAsync();
    setGpsPermissionGranted(status === 'granted');

    if (status === 'granted') {
      setIsGPSMode(true);
    } else {
      Alert.alert(
        lang === 'ar' ? 'إذن الموقع مطلوب' : 'Location Permission Required',
        lang === 'ar'
          ? 'يرجى السماح بالوصول إلى موقعك GPS في إعدادات التطبيق'
          : 'Please allow location access in app settings to use GPS mode',
        [{ text: 'OK' }]
      );
    }
  }, [isGPSMode, lang]);

  // ── Recalculate route when GPS mode enabled and location obtained ───
  useEffect(() => {
    if (!isGPSMode || !gpsPermissionGranted || !selectedDest) return;

    // Refetch route from new GPS position
    (async () => {
      console.log('AR: Recalculating route from GPS position to', selectedDest.name);
      setRouteLoaded(false);
      setArrived(false);
      setCurrentStepIdx(0);

      const steps = await fetchRouteSteps(userPos, selectedDest, selectedDest.name);
      setRouteSteps(steps);
      setRouteLoaded(true);

      // Voice announcement
      if (isVoiceEnabled && steps.length > 0) {
        voiceGuidance.speak(lang === 'ar' ? 'تم تحديث المسار من موقعك الحالي' : 'Route updated from your current location', 'normal');
        voiceGuidance.speak(steps[0].instruction, 'normal');
      }
    })();
  }, [isGPSMode, gpsPermissionGranted, userPos?.lat, userPos?.lng, selectedDest?.id]);

  // ── Magnetometer + Accelerometer = tilt-compensated heading ──
  useEffect(() => {
    Magnetometer.setUpdateInterval(80);
    const sub = Magnetometer.addListener(({ x: mx, y: my, z: mz }) => {
      const { x: ax, y: ay, z: az } = accelRef.current;
      const computed = computeTiltHeading(ax, ay, az, mx, my, mz);
      if (computed === null) return;

      let diff = computed - prevHeading.current;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      const smooth = prevHeading.current + diff * 0.15;
      prevHeading.current = smooth;
      const h = ((smooth % 360) + 360) % 360;
      setHeading(h);
      Animated.timing(compassAnim, {
        toValue: -h,
        duration: 80,
        useNativeDriver: true,
        easing: Easing.out(Easing.quad),
      }).start();
    });
    return () => sub.remove();
  }, []);

  // ── Init voice + mock location ──
  useEffect(() => {
    voiceGuidance.initVoiceGuidance(lang);
    updateMockPosition(MOCK_POS.lat, MOCK_POS.lng);
    return () => { voiceGuidance.stopSpeaking(); };
  }, []);

  // ── Fetch destinations ──
  useEffect(() => {
    (async () => {
      try {
        const data = await fetchAllPOIs();
        setDestinations(data);
        if (targetLocation && targetName) {
          setSelectedDest({ id: 'target', name: targetName, lat: targetLocation.lat, lng: targetLocation.lng, icon: '\u{1F4CD}', color: '#D4AF37' });
        } else if (data.length > 0) {
          setSelectedDest(data[0]);
        }
      } catch (e) { console.error('AR: Failed to fetch POIs:', e); }
      finally { setLoadingDests(false); }
    })();
  }, [targetLocation, targetName]);

  // ── Fetch route steps when destination changes ──
  useEffect(() => {
    if (!selectedDest) return;
    setRouteLoaded(false);
    setArrived(false);
    setCurrentStepIdx(0);
    (async () => {
      const steps = await fetchRouteSteps(userPos, selectedDest, selectedDest.name);
      setRouteSteps(steps);
      setRouteLoaded(true);
      if (steps.length > 0 && isVoiceEnabled) {
        voiceGuidance.speak(steps[0].instruction, 'normal');
        lastSpokenDir.current = steps[0].instruction;
        lastSpokenAt.current = Date.now();
      }
    })();
  }, [selectedDest]);

  // ── Current step ──
  const currentStep = routeSteps[currentStepIdx] ?? null;

  // ── Auto-advance steps (uses refs to avoid dependency loops) ──
  const autoAdvanceStep = useCallback(() => {
    const steps = routeStepsRef.current;
    const idx = currentStepIdxRef.current;
    const step = steps[idx];
    if (!step || !userPos || arrivedRef.current) return;

    const distToStep = calcDist(userPos.lat, userPos.lng, step.lat, step.lng);

    if (distToStep < 8 && idx < steps.length - 1) {
      const newIdx = idx + 1;
      setCurrentStepIdx(newIdx);
      const newStep = steps[newIdx];
      if (isVoiceEnabled && newStep) {
        voiceGuidance.speak(newStep.instruction, newStep.step_type === 'arrive' ? 'urgent' : 'normal');
        lastSpokenDir.current = newStep.instruction;
        lastSpokenAt.current = Date.now();
      }
      if (isHapticEnabled) {
        if (newStep?.floor_change !== 0) haptic.heavyImpact();
        else haptic.mediumImpact();
      }
      return;
    }

    if (distToStep < 5 && idx === steps.length - 1) {
      setArrived(true);
      if (isVoiceEnabled) {
        voiceGuidance.speak(ar ? '\u0644\u0642\u062f \u0648\u0635\u0644\u062a \u0625\u0644\u0649 \u0648\u062c\u0647\u062a\u0643' : 'You arrived!', 'urgent');
      }
      if (isHapticEnabled) {
        haptic.destinationReached();
      }
    }
  }, [userPos, isVoiceEnabled, isHapticEnabled, ar]);

  // ── Dynamic direction (recalculates as phone rotates) ──
  const targetPoint = currentStep ?? selectedDest;
  const bearingToTarget = userPos && targetPoint ? calcBearing(userPos.lat, userPos.lng, targetPoint.lat, targetPoint.lng) : 0;
  const relativeAngle = ((bearingToTarget - heading) + 360) % 360;
  const dirInfo = getDirectionInfo(relativeAngle, lang);

  // ── Direct destination arrival check (uses refs to avoid loops) ──
  const checkDirectArrival = useCallback(() => {
    if (!selectedDest || !userPos || arrivedRef.current) return;
    const distToDest = calcDist(userPos.lat, userPos.lng, selectedDest.lat, selectedDest.lng);
    if (distToDest < 10) {
      setArrived(true);
      if (isVoiceEnabled) {
        voiceGuidance.speak(ar ? '\u0644\u0642\u062f \u0648\u0635\u0644\u062a \u0625\u0644\u0649 \u0648\u062c\u0647\u062a\u0643' : 'You have reached your destination', 'urgent');
      }
      if (isHapticEnabled) {
        haptic.destinationReached();
      }
    }
  }, [selectedDest, userPos, isVoiceEnabled, isHapticEnabled, ar]);

  // ── Update distance only ──
  useEffect(() => {
    if (!userPos || !selectedDest) return;
    setDistance(calcDist(userPos.lat, userPos.lng, selectedDest.lat, selectedDest.lng));
  }, [userPos, selectedDest]);

  // ── Check arrival (runs when position changes) ──
  useEffect(() => {
    if (!userPos || !selectedDest || arrivedRef.current) return;
    checkDirectArrival();
  }, [userPos, selectedDest]);

  // ── Auto-advance steps (only when position changes) ──
  useEffect(() => {
    if (!userPos || arrivedRef.current || routeStepsRef.current.length === 0) return;
    autoAdvanceStep();
  }, [userPos]);

  // ── Voice guidance on direction change (only when heading changes) ──
  useEffect(() => {
    if (!targetPoint || !userPos || arrivedRef.current) return;

    if (isVoiceEnabled) {
      const now = Date.now();
      if (lastSpokenDir.current !== dirInfo.label && now - lastSpokenAt.current > 3000) {
        voiceGuidance.speak(dirInfo.label, 'normal');
        lastSpokenDir.current = dirInfo.label;
        lastSpokenAt.current = now;
        if (isHapticEnabled) {
          if (dirInfo.key === 'uTurn' || dirInfo.key.includes('sharp')) haptic.heavyImpact();
          else haptic.mediumImpact();
        }
      }
    }
  }, [heading, dirInfo.label, isVoiceEnabled, isHapticEnabled, targetPoint, userPos]);

  // ── Mock movement (joystick) ──
  const mockMove = useCallback((bearOffset: number) => {
    if (!selectedDest || isGPSMode) return; // Only work in simulation mode
    const step = 0.00003;
    setUserPos(prev => {
      const bear = calcBearing(prev.lat, prev.lng, selectedDest.lat, selectedDest.lng) + bearOffset;
      const rad = (bear * Math.PI) / 180;
      const np = { lat: prev.lat + step * Math.cos(rad), lng: prev.lng + step * Math.sin(rad) };
      updateMockPosition(np.lat, np.lng);
      if (isHapticEnabled) haptic.lightImpact();
      return np;
    });
  }, [selectedDest, isHapticEnabled, isGPSMode]);

  // ── Find nearest POI from local list (fallback when API fails) ──
  const findNearestFromList = useCallback((type: string): Dest | null => {
    const categoryMap: Record<string, string[]> = {
      toilet: ['toilet', 'wc', 'bathroom', 'restroom', '\u062d\u0645\u0627\u0645', '\u062f\u0648\u0631\u0629 \u0645\u064a\u0627\u0647'],
      elevator: ['elevator', 'lift', '\u0645\u0635\u0639\u062f', '\u0627\u0633\u0643\u0627\u0646\u0633\u0631'],
      emergency: ['emergency', 'medical', 'firstaid', 'hospital', '\u0637\u0648\u0627\u0631\u0626', '\u0627\u0633\u0639\u0627\u0641'],
      security: ['security', 'police', 'guard', '\u0623\u0645\u0646', '\u062d\u0631\u0633'],
    };
    const keywords = categoryMap[type] || [type];

    // Find POIs matching the category keywords
    const matches = destinations.filter(d =>
      keywords.some(k => d.name.toLowerCase().includes(k.toLowerCase()) || d.type?.toLowerCase().includes(k.toLowerCase()))
    );

    if (matches.length === 0) return null;

    // Find nearest one
    let nearest = matches[0];
    let minDist = calcDist(userPos.lat, userPos.lng, nearest.lat, nearest.lng);
    for (const poi of matches) {
      const dist = calcDist(userPos.lat, userPos.lng, poi.lat, poi.lng);
      if (dist < minDist) {
        minDist = dist;
        nearest = poi;
      }
    }
    return nearest;
  }, [destinations, userPos]);

  // ── Quick services (nearest POI) ──
  const findService = useCallback(async (type: string) => {
    setServiceLoading(true);
    setShowQuickServices(false);
    let dest: Dest | null = null;

    // Try API first
    try {
      const token = await getAccessToken();
      const API_URL = process.env.EXPO_PUBLIC_API_URL;
      console.log('AR: Searching for service via API:', type);
      const res = await fetch(`${API_URL}/pois/nearest?lat=${userPos.lat}&lng=${userPos.lng}&type=${type}&max_distance_m=1000`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        if (data.found && data.poi) {
          dest = {
            id: data.poi.id || `${type}_${Date.now()}`,
            name: data.poi.name_ar || data.poi.name_en || data.poi.name || type,
            lat: data.poi.lat ?? data.poi.latitude ?? userPos.lat,
            lng: data.poi.lng ?? data.poi.longitude ?? userPos.lng,
            icon: data.poi.icon || '\u{1F4CD}',
            color: data.poi.color || '#1B5E3B'
          };
        }
      }
    } catch (e) {
      console.log('AR: API search failed, using fallback');
    }

    // Fallback: search from local POI list
    if (!dest) {
      console.log('AR: Searching for service in local list:', type);
      dest = findNearestFromList(type);
    }

    // Set destination if found
    if (dest) {
      console.log('AR: Setting destination:', dest);
      setSelectedDest(dest);
      setRouteSteps([]);
      setCurrentStepIdx(0);
      setArrived(false);
      if (isVoiceEnabled) voiceGuidance.speak(ar ? `\u0627\u0644\u0648\u062c\u0647\u0629: ${dest.name}` : `Destination: ${dest.name}`, 'urgent');
    } else {
      console.log('AR: No service found');
      Alert.alert(ar ? '\u063a\u064a\u0631 \u0645\u062a\u0648\u0641\u0631' : 'Not found', ar ? '\u0644\u0645 \u064a\u062a\u0645 \u0627\u0644\u0639\u062b\u0648\u0631 \u0639\u0644\u0649 \u062e\u062f\u0645\u0629 \u0642\u0631\u064a\u0628\u0629' : 'No nearby service found');
    }

    setServiceLoading(false);
  }, [userPos, isVoiceEnabled, ar, destinations, findNearestFromList]);

  // ── Search ──
  const filteredDests = searchQuery.length > 1
    ? destinations.filter(d => d.name.includes(searchQuery))
    : destinations;

  // ── Ground path arrows ──
  const renderPathArrows = () => {
    return [0, 1, 2, 3, 4].map(i => {
      let curveX = 0;
      if (dirInfo.key.toLowerCase().includes('right')) curveX = Math.pow(i, 1.5) * 12;
      else if (dirInfo.key.toLowerCase().includes('left')) curveX = -Math.pow(i, 1.5) * 12;
      const scale = 0.55 + i * 0.11;
      const opacity = 0.3 + i * 0.14;
      return (
        <View key={i} style={[st.groundArrow, { bottom: 40 + i * 40, left: '50%', marginLeft: -25, transform: [{ translateX: curveX }, { scale }], opacity, zIndex: 10 - i }]}>
          <View style={[st.arrowHead, { borderBottomColor: dirInfo.color }]} />
          <View style={[st.arrowBody, { backgroundColor: dirInfo.color }]} />
        </View>
      );
    });
  };

  // ── Permission screens ──
  if (!permission) return <View style={st.center}><Text style={st.centerTxt}>{ar ? '\u062c\u0627\u0631\u064a \u0627\u0644\u062a\u062d\u0645\u064a\u0644...' : 'Loading...'}</Text></View>;
  if (!permission.granted) return (
    <View style={st.center}>
      <View style={st.permIcon}><Ionicons name="camera" size={40} color="#C9A227" /></View>
      <Text style={st.permTitle}>{ar ? '\u0625\u0630\u0646 \u0627\u0644\u0643\u0627\u0645\u064a\u0631\u0627 \u0645\u0637\u0644\u0648\u0628' : 'Camera Permission Required'}</Text>
      <Text style={st.permSub}>{ar ? '\u0646\u062d\u062a\u0627\u062c \u0627\u0644\u0643\u0627\u0645\u064a\u0631\u0627 \u0644\u062a\u062c\u0631\u0628\u0629 \u0627\u0644\u0648\u0627\u0642\u0639 \u0627\u0644\u0645\u0639\u0632\u0632' : 'Camera needed for AR'}</Text>
      <TouchableOpacity style={st.permBtn} onPress={requestPermission}><Text style={st.permBtnTxt}>{ar ? '\u0645\u0646\u062d \u0627\u0644\u0625\u0630\u0646' : 'Grant'}</Text></TouchableOpacity>
      <TouchableOpacity style={[st.permBtn, { backgroundColor: '#ffffff15', marginTop: 8 }]} onPress={() => navigation.goBack()}>
        <Text style={[st.permBtnTxt, { color: '#aaa' }]}>{ar ? '\u0631\u062c\u0648\u0639' : 'Back'}</Text>
      </TouchableOpacity>
    </View>
  );

  // ══════════════════════════════════════════════════════════════════════════
  return (
    <View style={{ flex: 1 }}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" />

      {/* TOP BAR */}
      <View style={[st.topBar, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={st.glassBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="close" size={22} color="white" />
        </TouchableOpacity>
        <View style={st.compassWrap}>
          <Animated.View style={{ transform: [{ rotate: compassAnim.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) }] }}>
            <Ionicons name="compass" size={18} color="#C9A227" />
          </Animated.View>
          <Text style={st.compassTxt}>{getHeadingName(heading, ar)} {Math.round(heading)}{'\u00B0'}</Text>
        </View>
        <TouchableOpacity style={st.glassBtn} onPress={() => setShowPicker(true)}>
          <Ionicons name="list" size={22} color="white" />
        </TouchableOpacity>
        <TouchableOpacity
          style={[st.glassBtn, st.gpsBtn, isGPSMode ? st.gpsActive : st.simActive]}
          onPress={toggleGPSMode}
        >
          <Ionicons name={isGPSMode ? 'navigate' : 'game-controller'} size={20} color={isGPSMode ? '#22c55e' : '#f59e0b'} />
          <Text style={[st.gpsBtnTxt, { color: isGPSMode ? '#22c55e' : '#f59e0b' }]}>
            {isGPSMode ? (ar ? 'GPS' : 'GPS') : (ar ? '\u0645\u062d\u0627\u0643\u0627\u0629' : 'SIM')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* STEP BANNER */}
      {currentStep && !arrived && (
        <View style={[st.stepBanner, { top: insets.top + 70 }]}>
          <View style={[st.stepIconBg, { backgroundColor: dirInfo.color }]}>
            <Ionicons name={dirInfo.icon as any} size={24} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.stepInstr} numberOfLines={2}>{currentStep.instruction}</Text>
            {currentStep.distance_m > 0 && (
              <Text style={st.stepDist}>{currentStep.distance_m > 1000 ? `${(currentStep.distance_m / 1000).toFixed(1)} \u0643\u0645` : `${currentStep.distance_m} \u0645`}</Text>
            )}
          </View>
          <View style={st.stepCounterBadge}>
            <Text style={st.stepCounterTxt}>{currentStepIdx + 1}/{routeSteps.length}</Text>
          </View>
        </View>
      )}

      {/* ARRIVAL CELEBRATION OVERLAY */}
      {arrived && (
        <View style={st.arrivalOverlay}>
          <View style={st.arrivalGlow} />
          <Animated.View style={[st.arrivalCircle, { transform: [{ scale: arrowScale }] }]}>
            <Ionicons name="checkmark" size={80} color="#22c55e" />
          </Animated.View>
          <Text style={st.arrivalTitle}>{ar ? '\u0645\u0628\u0631\u0648\u0643!' : 'Congratulations!'}</Text>
          <Text style={st.arrivalSub}>{ar ? '\u0644\u0642\u062f \u0648\u0635\u0644\u062a \u0625\u0644\u0649 \u0648\u062c\u0647\u062a\u0643 \u0628\u0646\u062c\u0627\u062d' : 'You have reached your destination'}</Text>
          <View style={st.arrivalDestBox}>
            <Text style={{ fontSize: 32 }}>{selectedDest?.icon}</Text>
            <Text style={st.arrivalDestName}>{selectedDest?.name}</Text>
          </View>
          <TouchableOpacity style={st.arrivalBtn} onPress={() => { setArrived(false); setSelectedDest(null); }}>
            <Text style={st.arrivalBtnTxt}>{ar ? '\u0627\u0644\u0628\u062d\u062b \u0639\u0646 \u0645\u0648\u0642\u0639 \u0622\u062e\u0631' : 'Find Another Place'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* DISTANCE BADGE */}
      {distance !== null && (
        <View style={[st.distBadge, { top: insets.top + (currentStep && !arrived ? 140 : 80) }]}>
          <Text style={st.distNum}>{distance > 1000 ? `${(distance / 1000).toFixed(1)}` : `${distance}`}</Text>
          <Text style={st.distUnit}>{distance > 1000 ? (ar ? '\u0643\u0645' : 'km') : (ar ? '\u0645' : 'm')}</Text>
        </View>
      )}

      {/* VOICE / HAPTIC TOGGLES */}
      <View style={[st.togglesWrap, { top: insets.top + (currentStep && !arrived ? 140 : 80), left: 16 }]}>
        <TouchableOpacity style={[st.toggleBtn, isVoiceEnabled && st.toggleActive]} onPress={() => { setIsVoiceEnabled(v => { voiceGuidance.setMuted(v); return !v; }); }}>
          <Ionicons name={isVoiceEnabled ? 'volume-high' : 'volume-mute'} size={20} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={[st.toggleBtn, isHapticEnabled && st.toggleActive]} onPress={() => setIsHapticEnabled(v => !v)}>
          <Ionicons name={isHapticEnabled ? 'phone-portrait' : 'phone-portrait-outline'} size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* MAIN DIRECTION ARROW */}
      <View style={st.arrowWrap} pointerEvents="none">
        <Animated.View style={[st.outerRing, { transform: [{ scale: arrowScale }], borderColor: dirInfo.color }]} />
        <Animated.View style={[st.arrowCircle, { backgroundColor: dirInfo.color, transform: [{ scale: arrowScale }] }]}>
          <View style={{ transform: [{ rotate: `${relativeAngle}deg` }] }}>
            <Ionicons name="arrow-up" size={52} color="white" />
          </View>
        </Animated.View>
        <View style={[st.dirLabel, { backgroundColor: dirInfo.color + 'dd' }]}>
          <Text style={st.dirLabelTxt}>{dirInfo.label}</Text>
        </View>
      </View>

      {/* GROUND PATH ARROWS */}
      {selectedDest && (
        <View style={st.groundPath} pointerEvents="none">
          {renderPathArrows()}
        </View>
      )}

      {/* DESTINATION TAG */}
      {selectedDest && (
        <View style={st.destTag}>
          <Text style={{ fontSize: 20 }}>{selectedDest.icon}</Text>
          <Text style={st.destName}>{selectedDest.name}</Text>
        </View>
      )}

      {/* QUICK SERVICES FAB */}
      <View style={[st.fabWrap, { bottom: insets.bottom + 240, left: 16 }]}>
        {showQuickServices && (
          <View style={st.fabPopup}>
            {[
              { type: 'toilet', icon: 'water', label: ar ? '\u062f\u0648\u0631\u0629 \u0645\u064a\u0627\u0647' : 'Toilet', bg: '#06B6D4' },
              { type: 'elevator', icon: 'arrow-up', label: ar ? '\u0645\u0635\u0639\u062f' : 'Elevator', bg: '#10B981' },
              { type: 'emergency', icon: 'medkit', label: ar ? '\u0637\u0648\u0627\u0631\u0626' : 'Emergency', bg: '#EF4444' },
              { type: 'security', icon: 'shield-checkmark', label: ar ? '\u0623\u0645\u0646' : 'Security', bg: '#F59E0B' },
            ].map(svc => (
              <TouchableOpacity key={svc.type} style={[st.fabItem, { backgroundColor: svc.bg }]} onPress={() => findService(svc.type)} disabled={serviceLoading}>
                <Ionicons name={svc.icon as any} size={16} color="#fff" />
                <Text style={st.fabItemTxt}>{svc.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <TouchableOpacity style={st.fabBtn} onPress={() => setShowQuickServices(v => !v)}>
          <Ionicons name={showQuickServices ? 'close' : 'flash'} size={20} color="white" />
        </TouchableOpacity>
      </View>

      {/* JOYSTICK - Only show in Simulation mode */}
      {!isGPSMode && (
        <View style={[st.jWrap, { bottom: insets.bottom + 100, right: 16 }]}>
          <View style={st.jRow}><TouchableOpacity style={[st.jBtn, st.jMain]} onPress={() => mockMove(0)}><Ionicons name="chevron-up" size={20} color="#fff" /></TouchableOpacity></View>
          <View style={st.jRow}>
            <TouchableOpacity style={st.jBtn} onPress={() => mockMove(-90)}><Ionicons name="chevron-back" size={18} color="#fff" /></TouchableOpacity>
            <View style={[st.jBtn, st.jCenter]}><View style={st.jDot} /></View>
            <TouchableOpacity style={st.jBtn} onPress={() => mockMove(90)}><Ionicons name="chevron-forward" size={18} color="#fff" /></TouchableOpacity>
          </View>
          <View style={st.jRow}><TouchableOpacity style={st.jBtn} onPress={() => mockMove(180)}><Ionicons name="chevron-down" size={20} color="#fff" /></TouchableOpacity></View>
        </View>
      )}

      {/* BOTTOM PANEL */}
      <View style={[st.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <View style={st.progressBg}>
          <View style={[st.progressFill, {
            width: `${routeSteps.length > 0 ? Math.min(100, ((currentStepIdx + 1) / routeSteps.length) * 100) : Math.max(0, Math.min(100, 100 - (distance ?? 0) / 20))}%`,
            backgroundColor: dirInfo.color,
          }]} />
        </View>
        <View style={st.bottomRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.bottomDest}>{selectedDest?.name || '...'}</Text>
            <Text style={st.bottomSub}>
              {distance !== null ? (distance > 1000 ? `${(distance / 1000).toFixed(1)} ${ar ? '\u0643\u0645' : 'km'}` : `${distance} ${ar ? '\u0645\u062a\u0631' : 'm'}`) : (ar ? '\u062c\u0627\u0631\u064a...' : 'Locating...')}
              {' \u00B7 ~'}{Math.ceil((distance ?? 100) / 80)} {ar ? '\u062f\u0642\u064a\u0642\u0629' : 'min'}
              {routeSteps.length > 0 && ` \u00B7 ${routeSteps.length} ${ar ? '\u062e\u0637\u0648\u0627\u062a' : 'steps'}`}
            </Text>
          </View>
          <View style={[st.dirBadge, { backgroundColor: dirInfo.color }]}>
            <Ionicons name={dirInfo.icon as any} size={22} color="white" />
          </View>
          <TouchableOpacity style={[st.changeBtn, { backgroundColor: dirInfo.color }]} onPress={() => setShowPicker(true)}>
            <Ionicons name="swap-vertical" size={18} color="white" />
            <Text style={st.changeBtnTxt}>{ar ? '\u062a\u063a\u064a\u064a\u0631' : 'Change'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* DESTINATION PICKER */}
      <Modal visible={showPicker} transparent animationType="slide" onRequestClose={() => setShowPicker(false)}>
        <TouchableOpacity style={st.modalOverlay} activeOpacity={1} onPress={() => setShowPicker(false)} />
        <View style={st.modalSheet}>
          <View style={st.modalHandle} />
          <Text style={st.modalTitle}>{ar ? '\u0627\u062e\u062a\u0631 \u0648\u062c\u0647\u062a\u0643' : 'Choose Destination'}</Text>
          <View style={st.searchBox}>
            <Ionicons name="search" size={18} color="#888" />
            <TextInput
              style={st.searchInput}
              placeholder={ar ? '\u0627\u0628\u062d\u062b \u0639\u0646 \u0645\u0648\u0642\u0639...' : 'Search...'}
              placeholderTextColor="#666"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color="#666" />
              </TouchableOpacity>
            )}
          </View>
          <ScrollView>
            {loadingDests ? (
              <View style={{ padding: 40, alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#C9A227" />
              </View>
            ) : filteredDests.map(d => (
              <TouchableOpacity key={d.id} style={[st.destItem, selectedDest?.id === d.id && { backgroundColor: d.color + '22' }]}
                onPress={() => { setSelectedDest(d); setShowPicker(false); setSearchQuery(''); if (isVoiceEnabled) voiceGuidance.speak(ar ? `\u0627\u0644\u0648\u062c\u0647\u0629: ${d.name}` : `Destination: ${d.name}`, 'urgent'); }}>
                <View style={[st.destItemIcon, { backgroundColor: d.color + '33' }]}><Text style={{ fontSize: 22 }}>{d.icon}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={st.destItemName}>{d.name}</Text>
                  <Text style={st.destItemDist}>{calcDist(userPos.lat, userPos.lng, d.lat, d.lng)}{'\u0645'}</Text>
                </View>
                {selectedDest?.id === d.id && <Ionicons name="checkmark-circle" size={22} color={d.color} />}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
const st = StyleSheet.create({
  center: { flex: 1, backgroundColor: '#060611', alignItems: 'center', justifyContent: 'center', padding: 32 },
  centerTxt: { color: '#aaa', fontSize: 16 },
  permIcon: { width: 90, height: 90, borderRadius: 28, backgroundColor: '#C9A22720', alignItems: 'center', justifyContent: 'center', marginBottom: 20, borderWidth: 1, borderColor: '#C9A22740' },
  permTitle: { color: 'white', fontSize: 22, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' },
  permSub: { color: '#888', fontSize: 14, textAlign: 'center', lineHeight: 22, marginBottom: 28 },
  permBtn: { backgroundColor: '#C9A227', paddingHorizontal: 40, paddingVertical: 14, borderRadius: 18, width: '80%', alignItems: 'center' },
  permBtnTxt: { color: '#060611', fontWeight: 'bold', fontSize: 16 },

  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, zIndex: 60 },
  glassBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#00000055', borderWidth: 1, borderColor: '#ffffff20', alignItems: 'center', justifyContent: 'center' },
  compassWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#00000070', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#C9A22740' },
  compassTxt: { color: '#C9A227', fontSize: 13, fontWeight: 'bold' },

  stepBanner: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#000000cc', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#ffffff15', zIndex: 10 },
  stepIconBg: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepInstr: { color: '#fff', fontSize: 15, fontWeight: 'bold', textAlign: 'right' },
  stepDist: { color: '#aaa', fontSize: 12, marginTop: 3, textAlign: 'right' },
  stepCounterBadge: { backgroundColor: '#ffffff20', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  stepCounterTxt: { color: '#ccc', fontSize: 11, fontWeight: '600' },

  // Arrival Celebration Styles
  arrivalOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000000ee', zIndex: 100, alignItems: 'center', justifyContent: 'center', padding: 24 },
  arrivalGlow: { position: 'absolute', width: 300, height: 300, borderRadius: 150, backgroundColor: '#22c55e20', opacity: 0.5 },
  arrivalCircle: { width: 140, height: 140, borderRadius: 70, backgroundColor: '#22c55e', alignItems: 'center', justifyContent: 'center', marginBottom: 24, shadowColor: '#22c55e', shadowOpacity: 0.8, shadowRadius: 40, elevation: 20 },
  arrivalTitle: { color: '#22c55e', fontSize: 32, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' },
  arrivalSub: { color: '#aaa', fontSize: 16, marginBottom: 24, textAlign: 'center' },
  arrivalDestBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#ffffff10', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 20, marginBottom: 32, borderWidth: 1, borderColor: '#ffffff20' },
  arrivalDestName: { color: 'white', fontSize: 20, fontWeight: 'bold' },
  arrivalBtn: { backgroundColor: '#22c55e', paddingHorizontal: 32, paddingVertical: 16, borderRadius: 16 },
  arrivalBtnTxt: { color: 'white', fontSize: 16, fontWeight: 'bold' },

  distBadge: { position: 'absolute', right: 16, backgroundColor: '#00000080', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#ffffff15', zIndex: 50, flexDirection: 'row', gap: 4 },
  distNum: { color: 'white', fontSize: 22, fontWeight: 'bold' },
  distUnit: { color: '#aaa', fontSize: 13, marginTop: 2 },

  togglesWrap: { position: 'absolute', gap: 10, zIndex: 50 },
  toggleBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#00000055', borderWidth: 1, borderColor: '#ffffff20', alignItems: 'center', justifyContent: 'center' },
  toggleActive: { backgroundColor: '#22c55e55', borderColor: '#22c55e' },

  arrowWrap: { position: 'absolute', top: '30%', alignSelf: 'center', alignItems: 'center', zIndex: 40 },
  outerRing: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 2, opacity: 0.4 },
  arrowCircle: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.6, shadowRadius: 24, elevation: 16, shadowColor: '#000' },
  dirLabel: { marginTop: 18, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 20 },
  dirLabelTxt: { color: 'white', fontSize: 17, fontWeight: 'bold' },

  groundPath: { position: 'absolute', top: '45%', left: 0, right: 0, height: 250, alignItems: 'center', justifyContent: 'flex-end', zIndex: 35 },
  groundArrow: { position: 'absolute', alignItems: 'center' },
  arrowHead: { width: 0, height: 0, borderLeftWidth: 30, borderRightWidth: 30, borderBottomWidth: 38, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#22c55e' },
  arrowBody: { width: 34, height: 22, marginTop: -6, borderRadius: 3 },

  destTag: { position: 'absolute', top: '57%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#00000070', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: '#ffffff15', zIndex: 40 },
  destName: { color: 'white', fontSize: 15, fontWeight: '600' },

  fabWrap: { position: 'absolute', zIndex: 60 },
  fabBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FF6B00', alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#FF6B00', shadowOpacity: 0.5, shadowRadius: 10, borderWidth: 2, borderColor: '#fff' },
  gpsBtn: { flexDirection: 'row', gap: 4, paddingHorizontal: 10, width: 'auto' },
  gpsBtnTxt: { fontSize: 11, fontWeight: 'bold' },
  gpsActive: { backgroundColor: '#22c55e20', borderColor: '#22c55e' },
  simActive: { backgroundColor: '#f59e0b20', borderColor: '#f59e0b' },
  fabPopup: { gap: 6, marginBottom: 10, alignItems: 'flex-start' },
  fabItem: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, elevation: 5, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4 },
  fabItemTxt: { color: '#fff', fontWeight: 'bold', fontSize: 13 },

  jWrap: { position: 'absolute', backgroundColor: '#00000060', borderRadius: 16, padding: 8, borderWidth: 1, borderColor: '#ffffff20', gap: 6, zIndex: 50 },
  jRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  jBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#00000070', borderWidth: 1, borderColor: '#ffffff30', alignItems: 'center', justifyContent: 'center' },
  jMain: { backgroundColor: '#22c55e50', borderColor: '#22c55e' },
  jCenter: { backgroundColor: '#ffffff15', borderColor: '#ffffff30' },
  jDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#888' },

  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#0a0a0fee', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#ffffff10', zIndex: 55 },
  progressBg: { height: 4, backgroundColor: '#ffffff15', borderRadius: 2, marginBottom: 14, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 2 },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bottomDest: { color: 'white', fontSize: 16, fontWeight: 'bold' },
  bottomSub: { color: '#888', fontSize: 13, marginTop: 3 },
  dirBadge: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  changeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14 },
  changeBtnTxt: { color: 'white', fontWeight: '600', fontSize: 14 },

  modalOverlay: { flex: 1, backgroundColor: '#00000080' },
  modalSheet: { backgroundColor: '#12121a', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: 40, maxHeight: '70%', borderTopWidth: 1, borderTopColor: '#ffffff15' },
  modalHandle: { width: 40, height: 4, backgroundColor: '#ffffff30', borderRadius: 2, alignSelf: 'center', marginTop: 12, marginBottom: 8 },
  modalTitle: { color: 'white', fontSize: 18, fontWeight: 'bold', textAlign: 'center', marginBottom: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 12, backgroundColor: '#ffffff10', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#ffffff15' },
  searchInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 0 },
  destItem: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#ffffff08' },
  destItemIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  destItemName: { color: 'white', fontSize: 16, fontWeight: '600' },
  destItemDist: { color: '#888', fontSize: 12, marginTop: 2 },
});
