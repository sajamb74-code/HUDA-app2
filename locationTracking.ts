import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Alert,
  TextInput, ScrollView, Dimensions, Animated, PanResponder, DeviceEventEmitter,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { getAllPOIs, getNearestPOI } from '../services/colabRouting';
import { startNavigationActivity, updateNavigationActivity, endNavigationActivity } from '../services/liveActivity';
import * as voiceGuidance from '../services/voiceGuidance';
import * as haptic from '../services/haptic';
import { updateMockPosition, calculateBearing } from '../services/locationTracking';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const { height: SCREEN_H } = Dimensions.get('window');
const HARAM        = { lat: 21.42251,  lng: 39.82616  }; // الكعبة المشرفة
const CLOCK_PLAZA  = { lat: 21.41985,  lng: 39.82270  }; // الساحة أمام برج الساعة (أبراج البيت)

// موقع وهمي قرب بوابة الملك فهد للتجربة
const MOCK_USER_POS = { lat: 21.4225, lng: 39.8262 };
const USE_MOCK_LOCATION = true; // ← غيّر إلى false للموقع الحقيقي

const SHEET_COLLAPSED = 230;
const SHEET_EXPANDED  = SCREEN_H * 0.58;

// POIs تُحمل الآن من API فقط - لا يوجد hardcoded data
const CATS = ['الكل', 'عبادة', 'بوابات', 'خدمات', 'طوارئ'];

type Coord = { lng: number; lat: number };
type Step  = {
  instruction:  string;
  instruction_en?: string;
  distance:     number;
  icon:         string;
  floor?:       number;
  floor_change?: number;
  step_type?:   string;
  duration_s?:  number;
};

function calcDist(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000, r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

const FLOOR_NAME: Record<number,string> = { [-1]:'السفلي', 0:'الأرضي', 1:'الأول', 2:'الثاني', 3:'السطح' };

// تصحيح أسماء الأيقونات لتكون متوافقة مع Ionicons
function fixIconName(icon: string): string {
  const iconMap: Record<string, string> = {
    'turn-left': 'arrow-back',
    'turn-right': 'arrow-forward',
    'place': 'location',
    'navigation': 'navigate',
    'flag': 'flag',
    'stairs': 'trail-sign',
    'elevator': 'chevron-up',
  };
  return iconMap[icon] || icon || 'navigate';
}

function buildWalkPath(from: Coord, to: Coord): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([from.lng + (to.lng - from.lng) * t, from.lat + (to.lat - from.lat) * t]);
  }
  return pts;
}

async function fetchRoute(
  from: Coord,
  to: Coord,
  fromFloor: number,
  poiName: string,
  nodeId?: string,
  accessible = false,
) {
  function fetchWithTimeout(url: string, opts: RequestInit, ms: number) {
    const ctrl = new AbortController();
    const tid  = setTimeout(() => ctrl.abort(), ms);
    return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(tid));
  }

  // تحويل modifier الإنجليزي لتعليمة عربية واضحة
  function osrmInstruction(type: string, modifier: string, name: string, dist: number): string {
    const distTxt = dist > 0 ? ` ${dist} متراً` : '';
    if (type === 'arrive') return `وصلت إلى ${poiName}`;
    if (type === 'depart') return `ابدأ المشي${distTxt}`;
    if (type === 'turn') {
      if (modifier?.includes('right'))      return `انعطف يميناً${distTxt}`;
      if (modifier?.includes('left'))       return `انعطف يساراً${distTxt}`;
      if (modifier?.includes('slight right'))return `انحرف يميناً قليلاً${distTxt}`;
      if (modifier?.includes('slight left')) return `انحرف يساراً قليلاً${distTxt}`;
      if (modifier?.includes('straight'))    return `استمر مستقيماً${distTxt}`;
      if (modifier?.includes('uturn'))       return `استدر 180°${distTxt}`;
    }
    if (type === 'continue') return `استمر${name ? ' في ' + name : ''}${distTxt}`;
    if (type === 'roundabout') return `ادخل الدوار${distTxt}`;
    if (type === 'exit roundabout') return `اخرج من الدوار${distTxt}`;
    return `سِر${distTxt}`;
  }

  let backendData: any = null;

  // ── الخطوة الأولى: Backend — يُعيد waypoints + steps ──────────────
  try {
    // دائماً استخدم الإحداثيات مباشرة - يعمل لكل الوجهات
    const body: any = {
      from_lat: from.lat,
      from_lng: from.lng,
      target_lat: to.lat,
      target_lng: to.lng,
      target_name: poiName,
      target_level: '0',
      user_level: String(fromFloor),
      avoid_stairs: accessible,
    };

    // Build API URL (handle both base URLs with and without /api/v1)
    const apiBase = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
    const routeUrl = apiBase.endsWith('/api/v1') 
      ? `${apiBase}/routing/route` 
      : `${apiBase}/api/v1/routing/route`;
    
    console.log('[fetchRoute] Request (using coordinates):', routeUrl, body);
    
    const res = await fetchWithTimeout(
      routeUrl,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      6000,
    );
    if (res.ok) {
      const d = await res.json();
      if (d.found) {
        backendData = d;
        console.log('[route] backend OK, waypoints:', d.waypoints?.length, 'steps:', d.steps?.length);
        // متعدد طوابق: استخدم backend مباشرة
        if (d.floor_changes > 0) {
          const rawCoords = d.coords || [];
          const geoCoords: [number, number][] = rawCoords.map((c: any) =>
            Array.isArray(c) ? [c[0], c[1]] : [c.lng, c.lat]
          );
          return {
            coords: geoCoords,
            steps: d.steps.map((s: any) => ({
              instruction: s.instruction, instruction_en: s.instruction_en,
              distance: Math.round(s.distance_m), icon: fixIconName(s.icon) ?? 'navigate-outline',
              floor: s.floor, floor_change: s.floor_change, step_type: s.step_type,
            })),
            totalDist: Math.round(d.total_dist_m ?? d.distance_m),
            totalTime: Math.round(d.total_time_min),
            floorChanges: d.floor_changes,
          };
        }
      }
    }
  } catch (e1) {
    console.warn('[route] backend failed:', e1);
  }

  // ── الخطوة الثانية: Backend geometry مباشرة (via points على ممرات المشاة) ──
  if (backendData) {
    const steps: Step[] = backendData.steps.map((s: any) => ({
      instruction:    s.instruction,
      instruction_en: s.instruction_en,
      distance:       Math.round(s.distance_m),
      icon:           fixIconName(s.icon) ?? 'navigate-outline',
      floor:          s.floor,
      floor_change:   s.floor_change,
      step_type:      s.step_type,
    }));
    // تحويل إحداثيات Backend من {lat, lng, level} إلى [lng, lat] للـ WebView
    const rawCoords = backendData.coords || [];
    const geoCoords: [number, number][] = rawCoords.map((c: any) => {
      if (Array.isArray(c)) {
        return [c[0], c[1]]; // Already [lng, lat]
      }
      return [c.lng, c.lat]; // Convert {lat, lng, level} to [lng, lat]
    });
    console.log('[route] backend geometry, coords:', geoCoords.length, 'steps:', steps.length, 'sample:', geoCoords[0]);
    return {
      coords:      geoCoords,
      steps,
      totalDist:   Math.round(backendData.total_dist_m ?? backendData.distance_m),
      totalTime:   Math.round(backendData.total_time_min),
      floorChanges: backendData.floor_changes ?? 0,
    };
  }

  // ── آخر حل: خط مستقيم ────────────────────────────────────────
  const dist = calcDist(from.lat, from.lng, to.lat, to.lng);
  const distTxt = `${dist} متراً`;
  return {
    coords: buildWalkPath(from, to),
    steps: [
      { instruction: `سِر ${distTxt} باتجاه ${poiName}`, distance: dist, icon: 'walk-outline', floor: fromFloor, floor_change: 0, step_type: 'walk' },
      { instruction: `وصلت إلى ${poiName}`, distance: 0, icon: 'flag', floor: fromFloor, floor_change: 0, step_type: 'arrive' },
    ],
    totalDist: dist,
    totalTime: Math.ceil(dist / 80),
    floorChanges: 0,
  };
}

// ── MapLibre GL JS HTML ──────────────────────────────────────────────────────
function buildMapHTML(userLng: number, userLat: number, poisJson: string) {
  return `<!DOCTYPE html>
<html lang="ar">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet"/>
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body,html,#map { width:100%; height:100%; }
</style>
</head>
<body>
<div id="map"></div>
<script>
// ── RTL text plugin (مطلوب للعربية على iOS WebKit) ──────────────────────────
maplibregl.setRTLTextPlugin(
  'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.min.js',
  null,
  true
);

const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: [${userLng}, ${userLat}],
  zoom: 18,
  pitch: 60,
  bearing: 0,
  antialias: true,
});

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-left');

// User location marker
const userEl = document.createElement('div');
userEl.style.cssText = 'width:20px;height:20px;background:#1B5E3B;border:3px solid white;border-radius:50%;box-shadow:0 0 0 6px rgba(27,94,59,0.25)';
const userMarker = new maplibregl.Marker({ element: userEl, anchor: 'center' })
  .setLngLat([${userLng}, ${userLat}])
  .addTo(map);

// POIs
const pois = ${poisJson};
pois.forEach(poi => {
  const el = document.createElement('div');
  el.style.cssText = \`width:38px;height:38px;background:\${poi.color};border:2px solid white;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:18px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.3);direction:ltr\`;
  el.innerText = poi.icon;
  el.onclick = () => window.ReactNativeWebView?.postMessage(JSON.stringify({ type:'poiClick', id: poi.id }));
  new maplibregl.Marker({ element: el, anchor: 'center' })
    .setLngLat([poi.lng, poi.lat])
    .addTo(map);
});

map.on('load', () => {
  const layers = map.getStyle().layers;

  // عربي صح: name:ar أولوية + RTL plugin
  for (const l of layers) {
    if (l.type === 'symbol' && l.layout && l.layout['text-field']) {
      try {
        map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:ar'], ['get', 'name']]);
      } catch(e) {}
    }
  }

  // مباني 3D
  let labelLayer;
  for (const l of layers) {
    if (l.type === 'symbol' && l.layout && l.layout['text-field']) { labelLayer = l.id; break; }
  }
  const srcs = ['openmaptiles', 'maptiler_planet', 'v3', 'planet'];
  let src = null;
  for (const c of srcs) { if (map.getSource(c)) { src = c; break; } }
  if (src && !map.getLayer('3d-buildings')) {
    map.addLayer({
      id: '3d-buildings',
      source: src,
      'source-layer': 'building',
      type: 'fill-extrusion',
      minzoom: 14,
      paint: {
        'fill-extrusion-color': '#d6cfc4',
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 8],
        'fill-extrusion-base':   ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
        'fill-extrusion-opacity': 0.9,
      },
    }, labelLayer);
  }
});

// Listen for commands from RN
window.addEventListener('message', e => {
  try {
    const msg = JSON.parse(e.data);
    if (msg.type === 'updateUser') {
      userMarker.setLngLat([msg.lng, msg.lat]);
      if (msg.follow) {
        const opts = {
          center: [msg.lng, msg.lat],
          duration: 600,
          pitch: msg.navigating ? 85 : 60,
          zoom:  msg.navigating ? 20 : 18,
        };
        if (msg.bearing != null) opts.bearing = msg.bearing;
        map.easeTo(opts);
      }
    }
    if (msg.type === 'drawRoute') {
      const geojson = { type:'Feature', geometry:{ type:'LineString', coordinates: msg.coords } };
      const routeColor = msg.color || '#1B5E3B';
      window.ReactNativeWebView?.postMessage(JSON.stringify({type:'log',msg:'drawRoute pts:'+(msg.coords&&msg.coords.length)+' first:'+JSON.stringify(msg.coords&&msg.coords[0])}));
      function applyRoute() {
        try {
          if (map.getSource('route')) {
            map.getSource('route').setData(geojson);
            if (map.getLayer('route-line')) map.setPaintProperty('route-line','line-color', routeColor);
          } else {
            map.addSource('route', { type:'geojson', data: geojson });
            map.addLayer({ id:'route-shadow', type:'line', source:'route', layout:{ 'line-join':'round','line-cap':'round' }, paint:{ 'line-color':'#00000040','line-width':10,'line-blur':3 } });
            map.addLayer({ id:'route-line',   type:'line', source:'route', layout:{ 'line-join':'round','line-cap':'round' }, paint:{ 'line-color': routeColor,'line-width':6,'line-opacity':1 } });
          }
        } catch(err) {
          window.ReactNativeWebView?.postMessage(JSON.stringify({type:'log',msg:'drawRoute ERR:'+err}));
        }
      }
      if (map.isStyleLoaded()) { applyRoute(); }
      else { map.once('load', applyRoute); }
    }
    if (msg.type === 'clearRoute') {
      if (map.getLayer('route-shadow')) map.removeLayer('route-shadow');
      if (map.getLayer('route-line'))   map.removeLayer('route-line');
      if (map.getSource('route'))       map.removeSource('route');
    }
    if (msg.type === 'addPois') {
      (msg.pois || []).forEach(function(p) {
        if (!p.lat || !p.lng) return;
        new maplibregl.Marker({ color: p.color || '#1B5E3B' })
          .setLngLat([p.lng, p.lat])
          .setPopup(new maplibregl.Popup().setText(p.name || ''))
          .addTo(map);
      });
    }
    if (msg.type === 'flyTo') {
      map.flyTo({
        center: [msg.lng, msg.lat],
        zoom: msg.zoom ?? 17,
        pitch: msg.pitch ?? 55,
        bearing: msg.bearing ?? map.getBearing(),
        duration: 1200,
        essential: true,
      });
    }
  } catch {}
});
</script>
</body>
</html>`;
}

export default function NavigationScreen() {
  const nav        = useNavigation<Nav>();
  const route      = useRoute<any>();
  const { t, i18n } = useTranslation();
  const insets     = useSafeAreaInsets();
  const webRef     = useRef<WebView>(null);

  const [pois,          setPois]          = useState<any[]>([]);
  const [userPos,       setUserPos]       = useState<Coord | null>(null);
  const [mapReady,      setMapReady]      = useState(false);
  const [search,        setSearch]        = useState('');
  const [cat,           setCat]           = useState('الكل');
  const [selected,      setSelected]      = useState<any | null>(null);
  const [following,     setFollowing]     = useState(true);
  const [isNavigating,  setIsNavigating]  = useState(false);
  const [navSteps,      setNavSteps]      = useState<Step[]>([]);
  const [currentStep,   setCurrentStep]   = useState(0);
  const [totalDist,     setTotalDist]     = useState(0);
  const [totalTime,     setTotalTime]     = useState(0);
  const [floorChanges,  setFloorChanges]  = useState(0);
  const [userFloor,     setUserFloor]     = useState(0);
  const [accessible,    setAccessible]    = useState(false);
  const [routeLoading,  setRouteLoading]  = useState(false);
  const [showQuickServices, setShowQuickServices] = useState(false);

  // ── Voice & Haptic & Mock Movement & GPS ─────────────────────────────────
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [isHapticEnabled, setIsHapticEnabled] = useState(true);
  const [isGPSMode, setIsGPSMode] = useState(false); // false = Simulation (default), true = GPS
  const [gpsPermissionGranted, setGpsPermissionGranted] = useState<boolean | null>(null);
  const [mockDistance, setMockDistance] = useState<number | null>(null);
  const lastSpokenDir = useRef<string>('');
  const lastSpokenAt = useRef<number>(0);
  const locationSubscription = useRef<any>(null);

  // Initialize voice
  useEffect(() => {
    voiceGuidance.initVoiceGuidance(i18n.language === 'ar' ? 'ar' : 'en');
    return () => { voiceGuidance.stopSpeaking(); };
  }, []);

  // ── Check GPS permission on mount ───────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      setGpsPermissionGranted(status === 'granted');
    })();
  }, []);

  // ── GPS / Simulation Mode - Location Tracking ────────────────────────────
  useEffect(() => {
    if (!isGPSMode) {
      // Simulation mode - use mock position
      setUserPos(MOCK_USER_POS);
      updateMockPosition(MOCK_USER_POS.lat, MOCK_USER_POS.lng);
      return;
    }

    // GPS mode - track real location (only start if permission is granted)
    if (gpsPermissionGranted !== true) return;

    (async () => {
      try {
        const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        const newPos = { lat: location.coords.latitude, lng: location.coords.longitude };
        setUserPos(newPos);
        updateMockPosition(newPos.lat, newPos.lng);

        // Watch for updates
        locationSubscription.current = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 5 },
          (location) => {
            const pos = { lat: location.coords.latitude, lng: location.coords.longitude };
            setUserPos(pos);
            updateMockPosition(pos.lat, pos.lng);
            if (isNavigating) {
              sendMap({ type: 'updateUser', ...pos, follow: true, navigating: true });
            }
          }
        );
      } catch (e) {
        console.log('Navigation: Error getting GPS location:', e);
      }
    })();

    return () => {
      if (locationSubscription.current) {
        locationSubscription.current.remove();
        locationSubscription.current = null;
      }
    };
  }, [isGPSMode, isNavigating, gpsPermissionGranted]);

  // ── Toggle GPS Mode with permission request ────────────────────────────
  const toggleGPSMode = useCallback(async () => {
    if (isGPSMode) {
      // Switching to simulation mode
      setIsGPSMode(false);
      return;
    }

    // Switching to GPS mode - request permission
    const { status } = await Location.requestForegroundPermissionsAsync();
    setGpsPermissionGranted(status === 'granted');

    if (status === 'granted') {
      setIsGPSMode(true);
    } else {
      // Permission denied - show alert and stay in simulation mode
      Alert.alert(
        i18n.language === 'ar' ? 'إذن الموقع مطلوب' : 'Location Permission Required',
        i18n.language === 'ar'
          ? 'يرجى السماح بالوصول إلى موقعك GPS في إعدادات التطبيق'
          : 'Please allow location access in app settings to use GPS mode',
        [{ text: 'OK' }]
      );
    }
  }, [isGPSMode, i18n.language]);

  // ── Handle destination from Groups screen (navigate to member) ───
  const destinationHandled = useRef(false);
  useEffect(() => {
    const dest = route.params?.destination;
    if (!dest || !mapReady || destinationHandled.current) return;
    destinationHandled.current = true;

    // Switch to GPS mode for real location tracking
    if (!isGPSMode && gpsPermissionGranted) {
      setIsGPSMode(true);
    }

    const memberPoi = {
      id: `member-${dest.name}`,
      name: dest.name || (i18n.language === 'ar' ? 'عضو المجموعة' : 'Group Member'),
      lat: dest.lat,
      lng: dest.lng,
      floor: dest.floor || 0,
      cat: 'أعضاء',
      color: '#FF6B00',
    };

    // Start navigation to member location
    setTimeout(() => startNavigation(memberPoi), 800);
  }, [route.params?.destination, mapReady]);

  // ── Recalculate route when GPS mode enabled and location obtained ───
  useEffect(() => {
    if (!isGPSMode || !gpsPermissionGranted || !selected || !isNavigating) return;

    // Recalculate route from new GPS position
    (async () => {
      console.log('Navigation: Recalculating route from GPS position to', selected.name);
      setRouteLoading(true);

      const result = await fetchRoute(
        userPos ?? HARAM,
        { lng: selected.lng, lat: selected.lat },
        userFloor,
        selected.name,
        (selected as any).node_id,
        accessible,
      );

      setRouteLoading(false);
      setNavSteps(result.steps);
      setTotalDist(result.totalDist);
      setTotalTime(result.totalTime);
      setFloorChanges(result.floorChanges ?? 0);
      setCurrentStep(0);

      // Update map with new route
      sendMap({
        type: 'drawRoute',
        coords: result.coords,
        color: selected.color ?? '#1B5E3B',
        viaPoints: result.viaPoints,
      });

      // Center map on GPS location
      if (userPos) {
        sendMap({ type: 'flyTo', lng: userPos.lng, lat: userPos.lat, zoom: 18, pitch: 60 });
        sendMap({ type: 'updateUser', ...userPos, follow: true, navigating: true });
      }

      // Update Live Activity
      const firstStep = result.steps[0];
      startNavigationActivity({
        destination: selected.name,
        distance: `${result.totalDist}م`,
        eta: `${Math.ceil(result.totalTime / 60)} دقيقة`,
        instruction: firstStep?.instruction ?? 'ابدأ الملاحة',
        icon: firstStep?.icon ?? '🚶',
      });

      // Voice announcement
      if (isVoiceEnabled) {
        voiceGuidance.speak(i18n.language === 'ar' ? 'تم تحديث المسار من موقعك الحالي' : 'Route updated from your current location', 'normal');
      }
    })();
  }, [isGPSMode, gpsPermissionGranted, userPos?.lat, userPos?.lng, selected?.id, isNavigating]);

  // Direction label for voice
  const getDirectionLabel = useCallback((angle: number) => {
    const a = ((angle % 360) + 360) % 360;
    const isAr = i18n.language === 'ar';
    if (a < 22.5 || a >= 337.5) return isAr ? 'سِر للأمام' : 'Go straight';
    if (a < 67.5)               return isAr ? 'يمين قليلاً' : 'Slight right';
    if (a < 112.5)              return isAr ? 'اتجه يميناً' : 'Turn right';
    if (a < 157.5)              return isAr ? 'يمين حاد' : 'Sharp right';
    if (a < 202.5)              return isAr ? 'استدِر للخلف' : 'U-turn';
    if (a < 247.5)              return isAr ? 'يسار حاد' : 'Sharp left';
    if (a < 292.5)              return isAr ? 'اتجه يساراً' : 'Turn left';
    return isAr ? 'يسار قليلاً' : 'Slight left';
  }, [i18n.language]);

  // After mock movement: update distance, voice, haptic
  const onMockMove = useCallback((newPos: Coord) => {
    if (!selected) return;
    const dist = calcDist(newPos.lat, newPos.lng, selected.lat, selected.lng);
    setMockDistance(dist);

    const bear = calculateBearing(newPos.lat, newPos.lng, selected.lat, selected.lng);
    const dirLabel = getDirectionLabel(bear);

    if (isVoiceEnabled) {
      const now = Date.now();
      if (lastSpokenDir.current !== dirLabel && now - lastSpokenAt.current > 4000) {
        voiceGuidance.speak(dirLabel, 'normal');
        lastSpokenDir.current = dirLabel;
        lastSpokenAt.current = now;
      }
    }
    if (isHapticEnabled) haptic.lightImpact();

    if (dist <= 5) {
      voiceGuidance.speak(i18n.language === 'ar' ? 'لقد وصلت إلى وجهتك' : 'You have reached your destination', 'urgent');
      haptic.destinationReached();
    }
  }, [selected, isVoiceEnabled, isHapticEnabled, i18n.language, getDirectionLabel]);

  // Bearing-aware movement functions (Simulation mode only)
  const mockMove = useCallback((bearingOffset: number) => {
    if (!selected || !userPos || isGPSMode) return; // Only in simulation mode
    const step = 0.00003; // ~3m
    const bear = calculateBearing(userPos.lat, userPos.lng, selected.lat, selected.lng) + bearingOffset;
    const rad = (bear * Math.PI) / 180;
    const newPos: Coord = {
      lat: userPos.lat + step * Math.cos(rad),
      lng: userPos.lng + step * Math.sin(rad),
    };
    setUserPos(newPos);
    updateMockPosition(newPos.lat, newPos.lng);
    sendMap({ type: 'updateUser', ...newPos, follow: true, navigating: isNavigating });
    onMockMove(newPos);
  }, [selected, userPos, isNavigating, onMockMove, isGPSMode]);

  const moveForward  = useCallback(() => mockMove(0), [mockMove]);
  const moveBackward = useCallback(() => mockMove(180), [mockMove]);
  const moveLeft     = useCallback(() => mockMove(-90), [mockMove]);
  const moveRight    = useCallback(() => mockMove(90), [mockMove]);

  // ── البحث عن أقرب خدمة (دورة مياه، مصعد، طوارئ، أمن) ────────────────────
  const findNearestService = useCallback(async (serviceType: string) => {
    const startPos = userPos ?? DEFAULT_POS;
    setRouteLoading(true);
    try {
      const result = await getNearestPOI({
        lat: startPos.lat,
        lng: startPos.lng,
        poi_type: serviceType,
        gender: serviceType === 'toilet' ? 'male' : undefined,
        max_distance_m: 1000,
      });
      if (result && result.found) {
        const poi = {
          id: result.poi.id,
          node_id: result.poi.node_id,
          name: result.poi.name || result.poi.name_ar || serviceType,
          icon: result.poi.icon || '📍',
          lat: result.poi.lat,
          lng: result.poi.lng,
          color: result.poi.color || '#1B5E3B',
          cat: 'خدمات',
        };
        selectPOI(poi);
        Alert.alert(
          poi.name,
          `${result.distance_m}م عنك`,
          [
            { text: 'إلغاء', style: 'cancel' },
            { text: 'ابدأ الملاحة', onPress: () => startNavigation(poi) },
          ]
        );
      } else {
        Alert.alert('غير متوفر', 'لم يتم العثور على خدمة قريبة من هذا النوع');
      }
    } catch (e) {
      console.error('findNearestService error:', e);
      Alert.alert('خطأ', 'حدث خطأ أثناء البحث');
    } finally {
      setRouteLoading(false);
    }
  }, [userPos]);

  // ── Fetch POIs from JSON file (03_clean_pois.json) ─────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const data = await getAllPOIs();
        const items = data.map((p: any, i: number) => ({
          id:      p.id ?? `${p.osm_type}_${p.osm_id}`,
          node_id: p.node_id ?? p.osm_id ?? '',
          name:    p.name_ar ?? p.name ?? '',
          icon:    p.icon   ?? '📍',
          lat:     p.lat,
          lng:     p.lng,
          color:   p.color  ?? '#1B5E3B',
          cat:     p.category ?? 'خدمات',
        }));
        if (items.length > 0) {
          setPois(items);
          const newPoisJson = JSON.stringify(items.map((p: any) => ({ id: p.id, name: p.name, icon: p.icon, lat: p.lat, lng: p.lng, color: p.color })));
          sendMap({ type: 'addPois', pois: JSON.parse(newPoisJson) });
        }
      } catch (e) {
        console.log('POIs fetch failed:', e);
      }
    })();
  }, []);

  // ── Draggable bottom sheet ──────────────────────────────────────────────────
  const sheetAnim = useRef(new Animated.Value(SHEET_COLLAPSED)).current;
  const sheetHRef = useRef(SHEET_COLLAPSED);

  const snapTo = (h: number) => {
    sheetHRef.current = h;
    Animated.spring(sheetAnim, { toValue: h, useNativeDriver: false, bounciness: 5 }).start();
  };

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
    onPanResponderGrant: () => sheetAnim.stopAnimation(v => { sheetHRef.current = v; }),
    onPanResponderMove: (_, g) => {
      const next = sheetHRef.current - g.dy;
      sheetAnim.setValue(Math.max(130, Math.min(SHEET_EXPANDED, next)));
    },
    onPanResponderRelease: (_, g) => {
      const cur = sheetHRef.current - g.dy;
      snapTo(cur > (SHEET_COLLAPSED + SHEET_EXPANDED) / 2 ? SHEET_EXPANDED : SHEET_COLLAPSED);
    },
  })).current;

  const mapH = sheetAnim.interpolate({
    inputRange: [130, SHEET_EXPANDED],
    outputRange: [SCREEN_H - 130 - insets.top, SCREEN_H - SHEET_EXPANDED - insets.top],
    extrapolate: 'clamp',
  });

  // ── Send message to WebView map ─────────────────────────────────────────────
  const sendMap = (msg: object) => {
    if (!webRef.current) return;
    webRef.current.injectJavaScript(`
      window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(JSON.stringify(msg))}}));
      true;
    `);
  };

  // ── موقع افتراضي ثابت: باب الملك عبدالعزيز — إحداثيات OSM الحقيقية ──────────
  const DEFAULT_POS: Coord = USE_MOCK_LOCATION ? MOCK_USER_POS : { lat: 21.420118, lng: 39.823973 };

  // ── GPS tracking ────────────────────────────────────────────────────────────
  useEffect(() => {
    // استخدم الموقع الافتراضي مباشرة (الخريطة ستطير إليه عند mapReady)
    setUserPos(DEFAULT_POS);
    
    if (USE_MOCK_LOCATION) {
      // للتجربة: استخدم موقع وهمي قرب بوابة الملك فهد
      console.log('Using mock location near King Fahd Gate:', DEFAULT_POS);
      sendMap({ type: 'updateUser', ...DEFAULT_POS, follow: following });
      return; // لا نطلب GPS حقيقي
    }
    
    // GPS حقيقي (للاستخدام الفعلي)
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 5 },
        l => {
          const p = { lng: l.coords.longitude, lat: l.coords.latitude };
          const heading = l.coords.heading ?? 0;
          setUserPos(p);
          sendMap({
            type: 'updateUser', ...p, follow: following,
            bearing: heading, navigating: isNavigating,
          });
          // تقدّم الخطوات تلقائياً
          setNavSteps(steps => {
            setCurrentStep(step => {
              if (steps.length === 0) return step;
              const next = steps[step];
              if (next && next.distance > 0) {
                const gone = calcDist(p.lat, p.lng,
                  selected?.lat ?? p.lat, selected?.lng ?? p.lng);
                if (step < steps.length - 1 && next.distance - gone < 10)
                  return step + 1;
              }
              return step;
            });
            return steps;
          });
          if (isNavigating && selected) {
            const d = calcDist(p.lat, p.lng, selected.lat, selected.lng);
            if (d < 15) stopNavigation();
          }
        },
      );
    })();
    return () => { sub?.remove(); };
  }, []);

  // عند تجهز الخريطة: اطر على موقع المستخدم أو مركز الحرم
  useEffect(() => {
    if (!mapReady) return;
    const target = userPos ?? HARAM;
    setTimeout(() => {
      sendMap({ type: 'flyTo', lng: target.lng, lat: target.lat, zoom: 17, pitch: 55, bearing: 0 });
      if (userPos) sendMap({ type: 'updateUser', ...userPos, follow: true });
    }, 600);
  }, [mapReady]);

  // عند وصول GPS لأول مرة: اطر على الموقع الحقيقي
  const gpsFirstRef = useRef(false);
  useEffect(() => {
    if (userPos && mapReady && !gpsFirstRef.current) {
      gpsFirstRef.current = true;
      sendMap({ type: 'flyTo', lng: userPos.lng, lat: userPos.lat, zoom: 17, pitch: 55, bearing: 0 });
      sendMap({ type: 'updateUser', ...userPos, follow: true });
    }
  }, [userPos, mapReady]);

  // ── WebView message handler (POI clicks from map) ───────────────────────────
  const onMapMessage = (e: any) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg.type === 'poiClick') {
        const poi = pois.find(p => p.id === msg.id);
        if (poi) selectPOI(poi);
      }
      if (msg.type === 'log') {
        console.log('[WebView]', msg.msg);
      }
    } catch {}
  };

  // ── Map HTML: يُبنى بدون POIs ثابتة — POIs تُضاف لاحقاً عبر addPois ─────────
  const mapHtml = useMemo(() => {
    return buildMapHTML(CLOCK_PLAZA.lng, CLOCK_PLAZA.lat, '[]');
  }, []);

  // ── Actions ─────────────────────────────────────────────────────────────────
  const selectPOI = (poi: typeof pois[0]) => {
    setSelected(poi);
    setFollowing(false);
    sendMap({ type: 'flyTo', lng: poi.lng, lat: poi.lat, zoom: 18, pitch: 60 });
  };

  const startNavigation = async (poi: typeof pois[0]) => {
    // إذا لم يتوفر GPS بعد، ابدأ من مركز الحرم كتقريب
    const startPos = userPos ?? HARAM;
    if (!userPos) setUserPos(HARAM);
    setRouteLoading(true);
    setSelected(poi);
    const result = await fetchRoute(
      startPos,
      { lng: poi.lng, lat: poi.lat },
      userFloor,
      poi.name,
      (poi as any).node_id,
      accessible,
    );
    setRouteLoading(false);

    setNavSteps(result.steps);
    setTotalDist(result.totalDist);
    setTotalTime(result.totalTime);
    setFloorChanges(result.floorChanges ?? 0);
    setCurrentStep(0);
    setIsNavigating(true);
    setFollowing(true);

    // Start Dynamic Island Live Activity
    const firstStep = result.steps[0];
    startNavigationActivity({
      destination: poi.name,
      distance: `${result.totalDist}م`,
      eta: `${Math.ceil(result.totalTime / 60)} دقيقة`,
      instruction: firstStep?.instruction ?? 'ابدأ الملاحة',
      icon: firstStep?.icon ?? '🚶',
    });

    const drawCoords = result.coords;
    const drawColor  = poi.color ?? '#1B5E3B';
    // إرسال drawRoute مباشرة + مرة ثانية بعد 600ms كضمان
    sendMap({ type: 'drawRoute', coords: drawCoords, color: drawColor });
    setTimeout(() => {
      sendMap({ type: 'drawRoute', coords: drawCoords, color: drawColor });
      sendMap({ type: 'flyTo', lng: startPos.lng, lat: startPos.lat, zoom: 20, pitch: 85, bearing: 0 });
    }, 600);
  };

  const stopNavigation = useCallback(() => {
    setIsNavigating(false);
    setNavSteps([]);
    setCurrentStep(0);
    setSelected(null);
    sendMap({ type: 'clearRoute' });
    snapTo(SHEET_COLLAPSED);
    // End Dynamic Island Live Activity
    endNavigationActivity();
  }, []);

  const filtered = pois.filter(p =>
    (cat === 'الكل' || p.cat === cat) &&
    (search === '' || p.name.includes(search))
  );

  const step       = navSteps[currentStep];
  const remainDist = userPos && selected
    ? calcDist(userPos.lat, userPos.lng, selected.lat, selected.lng)
    : totalDist;

  // Update Dynamic Island when step changes
  useEffect(() => {
    if (isNavigating && step && selected) {
      updateNavigationActivity({
        distance: `${remainDist}م`,
        eta: `${Math.ceil((remainDist / 80) * 60)} ثانية`,
        instruction: step.instruction,
        icon: step.icon,
      });
    }
  }, [currentStep, remainDist, isNavigating]);

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <View style={s.root}>

      {/* ══ MapLibre GL JS (3D WebView) ══ */}
      <Animated.View style={[s.mapWrap, { marginTop: insets.top, height: isNavigating ? SCREEN_H - insets.top : mapH }]}>
        <WebView
          ref={webRef}
          style={StyleSheet.absoluteFill}
          source={{ html: mapHtml }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          onMessage={onMapMessage}
          onLoad={() => setMapReady(true)}
          scrollEnabled={false}
          overScrollMode="never"
          bounces={false}
        />

        {/* Search bar */}
        {!isNavigating && (
          <View style={s.searchBar}>
            <Ionicons name="search" size={16} color="#888" style={{ marginLeft: 10 }} />
            <TextInput
              style={s.searchInput}
              placeholder="ابحث في الحرم..."
              placeholderTextColor="#999"
              value={search}
              onChangeText={setSearch}
              textAlign="right"
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')} style={{ padding: 8 }}>
                <Ionicons name="close-circle" size={16} color="#aaa" />
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        {/* Map action buttons */}
        <View style={s.mapBtns}>
          {/* زر الخدمات السريعة */}
          {!isNavigating && (
            <View>
              {showQuickServices && (
                <View style={s.fabPopup}>
                  <TouchableOpacity
                    style={[s.fabItem, { backgroundColor: '#06B6D4' }]}
                    onPress={() => { setShowQuickServices(false); findNearestService('toilet'); }}
                  >
                    <Ionicons name="water" size={16} color="#fff" />
                    <Text style={s.fabItemTxt}>دورة مياه</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.fabItem, { backgroundColor: '#10B981' }]}
                    onPress={() => { setShowQuickServices(false); findNearestService('elevator'); }}
                  >
                    <Ionicons name="arrow-up" size={16} color="#fff" />
                    <Text style={s.fabItemTxt}>مصعد</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.fabItem, { backgroundColor: '#EF4444' }]}
                    onPress={() => { setShowQuickServices(false); findNearestService('emergency'); }}
                  >
                    <Ionicons name="medkit" size={16} color="#fff" />
                    <Text style={s.fabItemTxt}>طوارئ</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.fabItem, { backgroundColor: '#F59E0B' }]}
                    onPress={() => { setShowQuickServices(false); findNearestService('security'); }}
                  >
                    <Ionicons name="shield-checkmark" size={16} color="#fff" />
                    <Text style={s.fabItemTxt}>أمن</Text>
                  </TouchableOpacity>
                </View>
              )}
              <TouchableOpacity
                style={s.fabBtn}
                onPress={() => setShowQuickServices(v => !v)}
              >
                <Ionicons name={showQuickServices ? 'close' : 'flash'} size={20} color="white" />
                <Text style={s.arBtnTxt}>خدمات</Text>
              </TouchableOpacity>
            </View>
          )}
          {!isNavigating && (
            <TouchableOpacity style={s.arBtn} onPress={() => nav.navigate('AR')}>
              <Ionicons name="compass" size={18} color="white" />
              <Text style={s.arBtnTxt}>AR</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[s.mapBtn, following && { backgroundColor: '#1B5E3B' }]}
            onPress={() => {
              setFollowing(true);
              if (userPos) sendMap({
                type: 'flyTo',
                lng: userPos.lng, lat: userPos.lat,
                zoom: isNavigating ? 20 : 17,
                pitch: isNavigating ? 85 : 55,
              });
            }}
          >
            <Ionicons name={following ? 'navigate' : 'navigate-outline'} size={20} color={following ? 'white' : '#334155'} />
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* ══ Navigation banner — absolute fوق الخريطة ══ */}
      {isNavigating && (
        <View style={[
          s.navBanner,
          { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100, paddingTop: insets.top + 6 },
        ]}>
          {/* شريط تقدم */}
          <View style={{ height: 4, backgroundColor: '#e2e8f0', width: '100%' }}>
            <View style={{
              height: 4, borderRadius: 2,
              width: `${Math.max(0, Math.min(100, (1 - remainDist / totalDist) * 100))}%`,
              backgroundColor: selected?.color ?? '#1B5E3B',
            }} />
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 }}>
            {/* أيقونة الاتجاه */}
            <View style={[s.stepIconWrap, { backgroundColor: selected?.color ?? '#1B5E3B' }]}>
              <Ionicons name={step?.icon as any ?? 'navigate'} size={26} color="white" />
            </View>

            {/* التعليمات */}
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                {step?.floor !== undefined && (
                  <View style={{ backgroundColor: '#e0f2fe', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
                    <Text style={{ fontSize: 10, color: '#0369a1', fontWeight: '700' }}>
                      {`${t('navigation.floor')} ${FLOOR_NAME[step.floor] ?? step.floor}`}
                    </Text>
                  </View>
                )}
                {(step?.floor_change ?? 0) !== 0 && (
                  <View style={{ backgroundColor: '#fef3c7', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                    <Ionicons name={(step?.floor_change ?? 0) > 0 ? 'trending-up' : 'trending-down'} size={10} color='#b45309' />
                    <Text style={{ fontSize: 10, color: '#b45309', fontWeight: '700' }}>
                      {(step?.floor_change ?? 0) > 0 ? t('navigation.up') : t('navigation.down')}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={s.stepInstruction} numberOfLines={2}>
                {step?.instruction ?? t('navigation.navigating')}
              </Text>
              {(step?.distance ?? 0) > 0 && (
                <Text style={{ color: '#666', fontSize: 12, marginTop: 2, textAlign: 'right' }}>
                  {t('navigation.after') + ' '}
                  <Text style={{ fontWeight: 'bold', color: selected?.color ?? '#1B5E3B' }}>
                    {step!.distance > 1000 ? `${(step!.distance/1000).toFixed(1)}كم` : `${step!.distance}م`}
                  </Text>
                </Text>
              )}
            </View>

            {/* المتبقي */}
            <View style={{ alignItems: 'center', backgroundColor: '#f0fdf4', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: '#bbf7d0' }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#1B5E3B' }}>
                {remainDist > 1000 ? `${(remainDist/1000).toFixed(1)}كم` : `${remainDist}م`}
              </Text>
              <Text style={{ fontSize: 10, color: '#888' }}>{totalTime} {t('navigation.minutes')}</Text>
            </View>

            {/* {t('navigation.stop')} */}
            <TouchableOpacity
              onPress={stopNavigation}
              style={{ backgroundColor: '#ef4444', borderRadius: 12, padding: 10 }}
            >
              <Ionicons name="close" size={20} color="white" />
            </TouchableOpacity>
          </View>

          {navSteps.length > 1 && (
            <View style={[s.stepCounter, { paddingHorizontal: 14, paddingBottom: 6 }]}>
              <TouchableOpacity onPress={() => setCurrentStep(v => Math.max(0, v - 1))} disabled={currentStep === 0}>
                <Ionicons name="chevron-back" size={20} color={currentStep === 0 ? '#ccc' : '#334155'} />
              </TouchableOpacity>
              <Text style={s.stepCounterTxt}>{currentStep + 1}/{navSteps.length}</Text>
              <TouchableOpacity onPress={() => setCurrentStep(v => Math.min(navSteps.length - 1, v + 1))} disabled={currentStep === navSteps.length - 1}>
                <Ionicons name="chevron-forward" size={20} color={currentStep === navSteps.length - 1 ? '#ccc' : '#334155'} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {/* ══ Mock Distance Badge ══ */}
      {isNavigating && mockDistance !== null && (
        <View style={[s.mockDistBadge, { top: insets.top + 160, left: 14 }]}>
          <Text style={s.mockDistText}>{mockDistance}م</Text>
          <Text style={s.mockDistLabel}>{i18n.language === 'ar' ? 'المسافة' : 'Distance'}</Text>
        </View>
      )}

      {/* ══ Voice / Haptic / GPS Toggles ══ */}
      {isNavigating && (
        <View style={[s.togglesWrap, { top: insets.top + 160, right: 14 }]}>
          <TouchableOpacity
            style={[s.toggleBtn, isVoiceEnabled && s.toggleBtnActive]}
            onPress={() => { setIsVoiceEnabled(v => { voiceGuidance.setMuted(v); return !v; }); }}
          >
            <Ionicons name={isVoiceEnabled ? 'volume-high' : 'volume-mute'} size={18} color={isVoiceEnabled ? '#1B5E3B' : '#999'} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.toggleBtn, isHapticEnabled && s.toggleBtnActive]}
            onPress={() => setIsHapticEnabled(v => !v)}
          >
            <Ionicons name={isHapticEnabled ? 'phone-portrait' : 'phone-portrait-outline'} size={18} color={isHapticEnabled ? '#1B5E3B' : '#999'} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.toggleBtn, isGPSMode ? s.gpsBtnActive : s.simBtnActive]}
            onPress={toggleGPSMode}
          >
            <Ionicons name={isGPSMode ? 'navigate' : 'game-controller'} size={18} color={isGPSMode ? '#22c55e' : '#f59e0b'} />
            <Text style={{ fontSize: 9, color: isGPSMode ? '#22c55e' : '#f59e0b', fontWeight: 'bold', marginTop: 1 }}>
              {isGPSMode ? (i18n.language === 'ar' ? 'GPS' : 'GPS') : (i18n.language === 'ar' ? 'محاكاة' : 'SIM')}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ══ Joystick Controls (Simulation mode only) ══ */}
      {isNavigating && !isGPSMode && (
        <View style={[s.joystickWrap, { bottom: insets.bottom + 120, right: 14 }]}>
          <View style={s.joystickRow}>
            <TouchableOpacity style={[s.joystickBtn, s.joystickBtnMain]} onPress={moveForward} activeOpacity={0.7}>
              <Ionicons name="chevron-up" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
          <View style={s.joystickRow}>
            <TouchableOpacity style={s.joystickBtn} onPress={moveLeft} activeOpacity={0.7}>
              <Ionicons name="chevron-back" size={18} color="#fff" />
            </TouchableOpacity>
            <View style={s.joystickCenter}>
              <View style={s.joystickDot} />
            </View>
            <TouchableOpacity style={s.joystickBtn} onPress={moveRight} activeOpacity={0.7}>
              <Ionicons name="chevron-forward" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
          <View style={s.joystickRow}>
            <TouchableOpacity style={s.joystickBtn} onPress={moveBackward} activeOpacity={0.7}>
              <Ionicons name="chevron-down" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ══ Nav bottom bar ══ */}
      {isNavigating && (
        <View style={[s.navBottomBar, { paddingBottom: insets.bottom + 6 }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 14, paddingVertical: 10 }}>
            {navSteps.map((st, i) => (
              <TouchableOpacity
                key={i}
                style={[s.miniStep, i === currentStep && { backgroundColor: (selected?.color ?? '#1B5E3B') + '22', borderColor: selected?.color ?? '#1B5E3B' }]}
                onPress={() => setCurrentStep(i)}
              >
                <Ionicons name={st.icon as any} size={14} color={i === currentStep ? (selected?.color ?? '#1B5E3B') : '#888'} />
                <Text style={[s.miniStepTxt, i === currentStep && { color: '#111', fontWeight: '600' }]} numberOfLines={1}>{st.instruction}</Text>
                {st.distance > 0 && <Text style={s.miniStepDist}>{st.distance}م</Text>}
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={s.navSummary}>
            <View style={s.navSummaryItem}>
              <Ionicons name="walk-outline" size={15} color="#888" />
              <Text style={s.navSummaryTxt}>{remainDist > 1000 ? `${(remainDist / 1000).toFixed(1)} كم` : `${remainDist} م`}</Text>
            </View>
            <View style={s.navSummaryItem}>
              <Ionicons name="time-outline" size={15} color="#888" />
              <Text style={s.navSummaryTxt}>~{totalTime} دقيقة</Text>
            </View>
            {floorChanges > 0 && (
              <View style={s.navSummaryItem}>
                <Ionicons name="layers-outline" size={15} color="#f97316" />
                <Text style={[s.navSummaryTxt, { color: '#f97316' }]}>{floorChanges} طابق</Text>
              </View>
            )}
            <TouchableOpacity style={s.arNavBtn} onPress={() => nav.navigate('AR')}>
              <Ionicons name="compass" size={15} color="white" />
              <Text style={s.arNavBtnTxt}>AR</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ══ Bottom sheet (when not navigating) ══ */}
      {!isNavigating && (
        <Animated.View style={[s.sheet, { height: sheetAnim, paddingBottom: insets.bottom + 4 }]}>
          <View style={s.handleWrap} {...panResponder.panHandlers}>
            <View style={s.handle} />
          </View>

          {selected && (
            <View style={s.selectedCard}>
              <View style={[s.selectedIcon, { backgroundColor: selected.color + '22' }]}>
                <Text style={{ fontSize: 22 }}>{selected.icon}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.selectedName}>{selected.name}</Text>
                <Text style={s.selectedDist}>
                  {userPos
                    ? `${calcDist(userPos.lat, userPos.lng, selected.lat, selected.lng)}م · ~${Math.ceil(calcDist(userPos.lat, userPos.lng, selected.lat, selected.lng) / 80)} دقيقة`
                    : selected.cat}
                </Text>
              </View>
              <TouchableOpacity
                style={[s.startBtn, { backgroundColor: selected.color }, routeLoading && { opacity: 0.6 }]}
                onPress={() => startNavigation(selected)}
                disabled={routeLoading}
              >
                <Ionicons name={routeLoading ? 'hourglass-outline' : 'navigate'} size={16} color="white" />
                <Text style={s.startBtnTxt}>{routeLoading ? 'جاري...' : 'ابدأ'}</Text>
              </TouchableOpacity>
              
              {/* Open in AR Button */}
              <TouchableOpacity
                style={[s.arBtn, { backgroundColor: selected.color }]}
                onPress={() => {
                  // Emit event to open in AR
                  DeviceEventEmitter.emit('navigateToAR', {
                    location: { lat: selected.lat, lng: selected.lng },
                    name: selected.name,
                  });
                  // Navigate with target params
                  nav.navigate('AR', {
                    targetLocation: { lat: selected.lat, lng: selected.lng },
                    targetName: selected.name,
                  });
                }}
              >
                <Ionicons name="camera" size={16} color="white" />
                <Text style={s.arBtnTxt}>AR</Text>
              </TouchableOpacity>
              
              <TouchableOpacity onPress={() => setSelected(null)} style={{ padding: 6 }}>
                <Ionicons name="close" size={16} color="#aaa" />
              </TouchableOpacity>
            </View>
          )}

          {/* أدوات البحث */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 8 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, flexDirection: 'row' }} style={{ flex: 1 }}>
              {CATS.map(c => (
                <TouchableOpacity key={c} style={[s.catPill, cat === c && s.catPillActive]} onPress={() => setCat(c)}>
                  <Text style={[s.catPillTxt, cat === c && s.catPillTxtActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {/* زر ذوي الاحتياجات */}
            <TouchableOpacity
              style={[{ flexDirection:'row', alignItems:'center', gap:4, paddingHorizontal:10, paddingVertical:6, borderRadius:12, borderWidth:1 },
                accessible ? { backgroundColor:'#1B5E3B', borderColor:'#1B5E3B' } : { backgroundColor:'#f8fafc', borderColor:'#e2e8f0' }]}
              onPress={() => setAccessible(v => !v)}
            >
              <Ionicons name="accessibility-outline" size={14} color={accessible ? '#fff' : '#64748b'} />
              <Text style={{ fontSize:11, color: accessible ? '#fff' : '#64748b', fontWeight:'600' }}>{t('navigation.accessibility')}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
            {filtered.map(poi => (
              <TouchableOpacity
                key={poi.id}
                style={[s.poiRow, selected?.id === poi.id && { backgroundColor: poi.color + '12' }]}
                onPress={() => selectPOI(poi)}
              >
                <View style={[s.poiIcon, { backgroundColor: poi.color + '20' }]}>
                  <Text style={{ fontSize: 20 }}>{poi.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.poiName}>{poi.name}</Text>
                  <Text style={s.poiMeta}>
                    {userPos ? `${calcDist(userPos.lat, userPos.lng, poi.lat, poi.lng)}م · ${poi.cat}` : poi.cat}
                  </Text>
                </View>
                <TouchableOpacity style={[s.goBtn, { backgroundColor: poi.color }]} onPress={() => startNavigation(poi)}>
                  <Ionicons name="navigate" size={16} color="white" />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root:    { flex: 1, backgroundColor: '#f0f4f8' },
  mapWrap: { width: '100%', overflow: 'hidden' },

  searchBar:   { position: 'absolute', top: 10, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, elevation: 5 },
  searchInput: { flex: 1, padding: 11, fontSize: 14, color: '#111' },

  mapBtns:  { position: 'absolute', right: 12, bottom: 14, gap: 8, alignItems: 'center' },
  arBtn:    { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#1B5E3B', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, elevation: 6, shadowColor: '#1B5E3B', shadowOpacity: 0.4, shadowRadius: 8 },
  arBtnTxt: { color: 'white', fontWeight: 'bold', fontSize: 13 },
  mapBtn:   { width: 46, height: 46, borderRadius: 13, backgroundColor: 'white', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#e2e8f0', shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },

  navBanner:       { backgroundColor: 'white', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', elevation: 8, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10 },
  stepIconWrap:    { width: 54, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepInstruction: { color: '#111', fontSize: 16, fontWeight: 'bold', textAlign: 'right' },
  stepDist:        { color: '#666', fontSize: 12, marginTop: 2 },
  stepCounter:     { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepCounterTxt:  { color: '#555', fontSize: 12, fontWeight: '600' },
  stopBtn:         { width: 44, height: 44, borderRadius: 13, backgroundColor: '#fef2f2', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fca5a5' },

  navBottomBar:   { backgroundColor: 'white', borderTopWidth: 1, borderTopColor: '#e2e8f0', elevation: 4 },
  miniStep:       { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f8fafc', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1.5, borderColor: '#e2e8f0', maxWidth: 160 },
  miniStepTxt:    { color: '#666', fontSize: 12, flex: 1 },
  miniStepDist:   { color: '#aaa', fontSize: 11 },
  navSummary:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 2, paddingBottom: 4, gap: 14 },
  navSummaryItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  navSummaryTxt:  { color: '#555', fontSize: 13, fontWeight: '500' },
  arNavBtn:       { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#1B5E3B', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, marginLeft: 'auto' },
  arNavBtnTxt:    { color: 'white', fontWeight: 'bold', fontSize: 13 },

  sheet:      { backgroundColor: 'white', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderTopColor: '#e2e8f0', elevation: 10, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 14, overflow: 'hidden' },
  handleWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 6 },
  handle:     { width: 40, height: 4, backgroundColor: '#cbd5e1', borderRadius: 2 },

  selectedCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, marginBottom: 10, gap: 10, backgroundColor: '#f8fafc', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  selectedIcon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  selectedName: { color: '#111', fontWeight: 'bold', fontSize: 15 },
  selectedDist: { color: '#777', fontSize: 12, marginTop: 2 },
  startBtn:     { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  startBtnTxt:  { color: 'white', fontWeight: 'bold', fontSize: 14 },

  catScrollWrap:    { flexShrink: 0, maxHeight: 46 },
  catRow:           { paddingHorizontal: 14, gap: 8, paddingBottom: 8, paddingTop: 4, alignItems: 'center' },
  catPill:          { paddingHorizontal: 16, height: 32, borderRadius: 16, backgroundColor: '#f1f5f9', borderWidth: 1.5, borderColor: '#e2e8f0', justifyContent: 'center', alignItems: 'center' },
  catPillActive:    { backgroundColor: '#1B5E3B', borderColor: '#1B5E3B' },
  catPillTxt:       { color: '#555', fontSize: 13, fontWeight: '500' },
  catPillTxtActive: { color: 'white', fontWeight: 'bold', fontSize: 13 },

  poiRow:  { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, gap: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  poiIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  poiName: { color: '#111', fontWeight: '600', fontSize: 14 },
  poiMeta: { color: '#888', fontSize: 12, marginTop: 2 },
  goBtn:   { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },

  // Mock distance badge
  mockDistBadge:  { position: 'absolute', backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 4, alignItems: 'center', zIndex: 50 },
  mockDistText:   { fontSize: 18, fontWeight: 'bold', color: '#1B5E3B' },
  mockDistLabel:  { fontSize: 9, color: '#999', marginTop: 1 },

  // Voice/Haptic toggles
  togglesWrap:    { position: 'absolute', gap: 8, zIndex: 50 },
  toggleBtn:      { width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },
  toggleBtnActive:{ backgroundColor: '#f0fdf4', borderWidth: 1.5, borderColor: '#1B5E3B' },
  gpsBtnActive:{ backgroundColor: '#f0fdf4', borderWidth: 1.5, borderColor: '#22c55e' },
  simBtnActive:{ backgroundColor: '#fffbeb', borderWidth: 1.5, borderColor: '#f59e0b' },

  // Joystick
  joystickWrap:   { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 16, padding: 6, zIndex: 50, gap: 4 },
  joystickRow:    { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 },
  joystickBtn:    { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(27,94,59,0.8)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' },
  joystickBtnMain:{ backgroundColor: 'rgba(27,94,59,1)', borderColor: '#4ade80' },
  joystickCenter: { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  joystickDot:    { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },

  // FAB خدمات سريعة
  fabBtn:    { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FF6B00', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, elevation: 6, shadowColor: '#FF6B00', shadowOpacity: 0.4, shadowRadius: 8 },
  fabPopup:  { gap: 6, marginBottom: 8, alignItems: 'flex-end' },
  fabItem:   { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, elevation: 5, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4 },
  fabItemTxt:{ color: '#fff', fontWeight: 'bold', fontSize: 13 },
});
