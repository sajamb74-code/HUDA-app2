# ⚙️ توثيق الخادم الخلفي — Backend
> التقنية: FastAPI (Python) + WebSocket + Redis

---

## 🏗️ المعمارية العامة

```
┌─────────────────────────────────────────────────────┐
│                  React Native App                    │
└──────────────┬──────────────────────┬───────────────┘
               │ REST API             │ WebSocket
               ▼                      ▼
┌──────────────────────┐   ┌─────────────────────────┐
│     FastAPI Server   │   │   Supabase Realtime      │
│  (الطلبات العادية)   │   │  (التحديث الفوري)        │
└──────┬───────────────┘   └─────────────────────────┘
       │
       ├── PostgreSQL (Supabase)
       ├── Redis (Cache + Sessions)
       └── External APIs
           ├── OSRM (fallback للمسارات)
           └── OneSignal (إشعارات Push)
```

---

## 📡 نقاط النهاية (API Endpoints)

### 🔐 المصادقة
```
POST /auth/send-otp          — إرسال كود التحقق للجوال
POST /auth/verify-otp        — التحقق من الكود
POST /auth/refresh-token     — تجديد التوكن
GET  /auth/profile           — بيانات المستخدم
PUT  /auth/profile           — تحديث البيانات
```

### 🗺️ المسارات والخريطة
```
POST /routing/calculate      — حساب مسار بخوارزمية A*
     Body: { from, to, floor, gender, avoid[] }
     
GET  /routing/graph          — جلب Graph مسارات الحرم
GET  /routing/blocked        — المسارات المغلقة حالياً
GET  /pois                   — جميع نقاط الاهتمام
GET  /pois/{id}              — تفاصيل نقطة اهتمام
GET  /floors/{building_id}   — طوابق مبنى معين
```

### 🕋 الطواف والسعي
```
POST /ritual/tawaf/start     — بدء جلسة طواف
POST /ritual/tawaf/lap       — تسجيل شوط مكتمل
POST /ritual/tawaf/complete  — إنهاء الطواف
POST /ritual/sai/start       — بدء جلسة سعي
POST /ritual/sai/lap         — تسجيل شوط سعي
POST /ritual/sai/complete    — إنهاء السعي
GET  /ritual/history         — سجل العبادات
```

### 👥 المجموعات
```
POST /groups/create          — إنشاء مجموعة
POST /groups/join            — الانضمام برمز
GET  /groups/{id}/members    — أعضاء المجموعة
GET  /groups/{id}/locations  — مواقع الأعضاء (Snapshot)
DELETE /groups/{id}/leave    — مغادرة المجموعة
POST /groups/{id}/message    — إرسال رسالة
GET  /groups/{id}/messages   — سجل الرسائل
```

### 🔔 الإشعارات
```
POST /notifications/send     — إرسال إشعار لعضو/مجموعة
GET  /notifications          — إشعارات المستخدم
PUT  /notifications/{id}/read — تحديد كمقروء
```

### 🛡️ البوابات الرسمية
```
-- بوابة الأدمن --
POST /admin/pois/add         — إضافة نقطة اهتمام
PUT  /admin/pois/{id}        — تعديل نقطة
DELETE /admin/pois/{id}      — حذف نقطة
POST /admin/zones/draw       — رسم منطقة (رجال/نساء/مغلقة)
POST /admin/routing/block    — إغلاق مسار
DELETE /admin/routing/block/{id} — فتح مسار

-- بوابة الأمن --
GET  /security/users/map     — خريطة الحضور
POST /security/alert         — تنبيه أمني
GET  /security/alerts        — سجل التنبيهات

-- بوابة الإسعاف --
POST /emergency/request      — طلب إسعاف
GET  /emergency/requests     — طلبات نشطة
PUT  /emergency/{id}/status  — تحديث حالة الطلب

-- بوابة الصيانة --
POST /maintenance/report     — تقرير صيانة
GET  /maintenance/zones      — مناطق الصيانة
```

---

## ⚡ التحديث الفعلي (WebSocket)

```
FastAPI WebSocket Channels:
│
├── /ws/group/{group_id}
│   ├── broadcast: location_update
│   ├── broadcast: member_joined / member_left
│   └── broadcast: new_message
│
├── /ws/map/updates
│   ├── broadcast: route_blocked
│   ├── broadcast: poi_updated
│   └── broadcast: emergency_alert
│
└── /ws/user/{user_id}
    ├── broadcast: group_invitation
    └── broadcast: personal_notification
```

```
تدفق الموقع الفعلي:
المستخدم (GPS كل 3 ثوانٍ)
    → FastAPI WebSocket
    → Redis (تخزين مؤقت للموقع)
    → Supabase (تخزين دائم كل 30 ثانية)
    → broadcast للمجموعة
    → أعضاء المجموعة يرون الموقع فورياً
```

---

## 🧭 خوارزمية A* للمسارات

```python
# هيكل عقدة الـ Graph
class Node:
    id: str
    lat: float
    lng: float
    floor: int          # الطابق
    type: str           # ممر / سلم / مصعد / ساحة
    gender: str         # all / male / female
    is_blocked: bool    # مغلق أم لا

# حساب المسار
def astar(start: Node, end: Node, graph: Graph) -> list[Node]:
    # heuristic = المسافة الجغرافية المباشرة (Haversine)
    # cost = طول المسار الفعلي + عقوبة الازدحام
    # يتجنب: المسارات المغلقة، المناطق المحظورة بالجنس
    ...
```

---

## 🔒 الأمان

```
JWT Tokens — كل طلب
Row Level Security (RLS) في Supabase
Rate Limiting — Redis
HTTPS فقط
صلاحيات منفصلة:
  USER → بياناته فقط
  GROUP_ADMIN → إدارة مجموعته
  SECURITY → بيانات الأمن
  EMERGENCY → بيانات الإسعاف
  SUPER_ADMIN → كل شيء
```

---

## 🖥️ متطلبات الخادم

```
Python 3.11+
FastAPI
uvicorn (ASGI server)
redis-py
supabase-py
httpx (للطلبات الخارجية)
shapely (للعمليات الجغرافية)
geopy (حساب المسافات)
```
