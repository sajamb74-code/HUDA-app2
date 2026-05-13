# 🗄️ توثيق قاعدة البيانات — Database
> المنصة: Supabase (PostgreSQL + Realtime + Storage + Auth)

---

## 🏗️ المعمارية العامة

```
┌─────────────────────────────────────────────┐
│                  Supabase                    │
│                                             │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│  │PostgreSQL│  │Realtime  │  │ Storage  │  │
│  │(البيانات)│  │(الفوري)  │  │(الملفات) │  │
│  └──────────┘  └──────────┘  └──────────┘  │
│                                             │
│  ┌──────────┐  ┌──────────┐               │
│  │   Auth   │  │Edge Func │               │
│  │(المصادقة)│  │(Serverless│               │
│  └──────────┘  └──────────┘               │
└─────────────────────────────────────────────┘
```

---

## 📊 جداول قاعدة البيانات

### 👤 جدول المستخدمين `users`
```sql
users
├── id              UUID (PK)
├── phone           TEXT UNIQUE        -- رقم الجوال
├── name            TEXT               -- الاسم الكامل
├── nationality     TEXT               -- الجنسية
├── language        TEXT DEFAULT 'ar'  -- اللغة المفضلة
├── user_type       ENUM(hajj, umrah, visitor) -- حاج/معتمر/زائر
├── permit_number   TEXT               -- رقم التصريح (للحجاج)
├── gender          ENUM(male, female)
├── hotel_lat       FLOAT              -- موقع الفندق
├── hotel_lng       FLOAT
├── hotel_name      TEXT
├── avatar_url      TEXT
├── push_token      TEXT               -- للإشعارات
├── created_at      TIMESTAMPTZ
└── updated_at      TIMESTAMPTZ
```

### 📍 جدول المواقع الفعلية `user_locations`
```sql
user_locations
├── id              UUID (PK)
├── user_id         UUID (FK → users)
├── lat             FLOAT
├── lng             FLOAT
├── altitude        FLOAT              -- الارتفاع (للطوابق)
├── floor           INT DEFAULT 0      -- الطابق المحسوب
├── heading         FLOAT              -- الاتجاه
├── accuracy        FLOAT
├── recorded_at     TIMESTAMPTZ        -- وقت التسجيل
```
```
ملاحظة: هذا الجدول يُحدَّث كل 30 ثانية
التحديث الفعلي (أسرع) يمر عبر Redis مؤقتاً
```

### 🕋 جدول جلسات العبادة `ritual_sessions`
```sql
ritual_sessions
├── id              UUID (PK)
├── user_id         UUID (FK → users)
├── type            ENUM(tawaf, sai, jamarat)
├── status          ENUM(active, completed, cancelled)
├── laps_done       INT DEFAULT 0      -- الأشواط المكتملة
├── total_laps      INT DEFAULT 7
├── started_at      TIMESTAMPTZ
├── completed_at    TIMESTAMPTZ
└── notes           TEXT
```

### 📍 جدول نقاط الاهتمام `pois`
```sql
pois
├── id              UUID (PK)
├── name_ar         TEXT               -- الاسم بالعربي
├── name_en         TEXT               -- الاسم بالإنجليزي
├── category        TEXT               -- باب/مصلى/دورة مياه/...
├── lat             FLOAT
├── lng             FLOAT
├── floor           INT DEFAULT 0
├── gender          ENUM(all, male, female)
├── icon            TEXT               -- رمز الأيقونة
├── color           TEXT               -- لون العلامة
├── is_active       BOOL DEFAULT true
├── added_by        UUID (FK → users)  -- من أضافها (أدمن)
└── created_at      TIMESTAMPTZ
```

### 🗺️ جدول شبكة المسارات `routing_graph`
```sql
routing_nodes (نقاط الشبكة)
├── id              TEXT (PK)          -- مثل: "node_001"
├── lat             FLOAT
├── lng             FLOAT
├── floor           INT
├── node_type       ENUM(path, stairs, elevator, gate, area)
├── gender          ENUM(all, male, female)
└── is_blocked      BOOL DEFAULT false

routing_edges (الروابط بين النقاط)
├── id              UUID (PK)
├── from_node       TEXT (FK → routing_nodes)
├── to_node         TEXT (FK → routing_nodes)
├── distance        FLOAT              -- المسافة بالمترات
├── is_bidirectional BOOL DEFAULT true
├── is_blocked      BOOL DEFAULT false
└── blocked_reason  TEXT
```

```
مثال على الشبكة:
باب الملك فهد ──── ممر رئيسي ──── صحن الحرم
      │                                   │
   سلم/مصعد                          طواف (دائري)
      │                                   │
  الطابق الأول ───────────────── مسعى الطابق الأول
```

### 👥 جدول المجموعات `groups`
```sql
groups
├── id              UUID (PK)
├── name            TEXT
├── code            TEXT UNIQUE        -- كود الانضمام (6 أرقام)
├── owner_id        UUID (FK → users)
├── max_members     INT DEFAULT 20
├── created_at      TIMESTAMPTZ
└── is_active       BOOL DEFAULT true

group_members
├── id              UUID (PK)
├── group_id        UUID (FK → groups)
├── user_id         UUID (FK → users)
├── role            ENUM(owner, admin, member)
├── joined_at       TIMESTAMPTZ
└── is_active       BOOL DEFAULT true
```

---

## 🛡️ جداول الجهات الرسمية

### 👨‍💼 جدول موظفي الجهات الرسمية `staff`
```sql
staff
├── id              UUID (PK)
├── user_id         UUID (FK → users)       -- حساب الموظف
├── department      ENUM(
│                     admin,               -- الإدارة العليا
│                     security,            -- الأمن
│                     emergency,           -- الإسعاف
│                     maintenance,         -- الصيانة
│                     guidance             -- الإرشاد
│                   )
├── badge_number    TEXT UNIQUE             -- رقم الشارة
├── full_name       TEXT
├── rank            TEXT                    -- الرتبة / المسمى الوظيفي
├── region          TEXT                    -- القطاع المسؤول عنه
├── is_on_duty      BOOL DEFAULT false      -- هل في الخدمة الآن
├── shift_start     TIME                    -- بداية الوردية
├── shift_end       TIME                    -- نهاية الوردية
├── created_at      TIMESTAMPTZ
└── is_active       BOOL DEFAULT true
```

```
العلاقة:
users (حساب عادي) ──── staff (صلاحيات إضافية)
  ↑
كل موظف له حساب مستخدم عادي + سجل في staff يمنحه الصلاحيات
```

---

### 🔐 جدول الصلاحيات `staff_permissions`
```sql
staff_permissions
├── id              UUID (PK)
├── staff_id        UUID (FK → staff)
├── permission      ENUM(
│                     view_all_users,      -- رؤية كل المستخدمين
│                     view_locations,      -- رؤية مواقع الجميع
│                     manage_pois,         -- إدارة نقاط الاهتمام
│                     draw_zones,          -- رسم مناطق على الخريطة
│                     block_routes,        -- إغلاق مسارات
│                     handle_emergency,    -- معالجة الطوارئ
│                     send_alerts,         -- إرسال تنبيهات
│                     manage_staff,        -- إدارة الموظفين
│                     view_reports,        -- الاطلاع على التقارير
│                     full_control         -- كل الصلاحيات (Super Admin)
│                   )
└── granted_at      TIMESTAMPTZ
```

```
مثال الصلاحيات حسب القسم:
┌──────────────┬─────────────────────────────────────────┐
│ القسم        │ الصلاحيات                               │
├──────────────┼─────────────────────────────────────────┤
│ admin        │ full_control                            │
│ security     │ view_locations, send_alerts, block_routes│
│ emergency    │ view_locations, handle_emergency         │
│ maintenance  │ block_routes, draw_zones                 │
│ guidance     │ view_locations, manage_pois              │
└──────────────┴─────────────────────────────────────────┘
```

---

### 🚨 جدول الطوارئ `emergency_requests` (مفصّل)
```sql
emergency_requests
├── id              UUID (PK)
├── user_id         UUID (FK → users)       -- من أرسل الطلب
├── type            ENUM(
│                     medical,             -- حالة طبية
│                     security,            -- حالة أمنية
│                     lost_person,         -- شخص ضائع
│                     lost_child,          -- طفل ضائع
│                     fire,               -- حريق
│                     crowd,              -- تدافع / ازدحام خطر
│                     other
│                   )
├── lat             FLOAT                   -- موقع الحادثة
├── lng             FLOAT
├── floor           INT                     -- الطابق
├── description     TEXT                    -- وصف الحالة
├── media_url       TEXT                    -- صورة/فيديو اختياري
├── status          ENUM(
│                     pending,             -- في الانتظار
│                     assigned,            -- تم التكليف
│                     en_route,            -- في الطريق
│                     on_scene,            -- وصل الموقع
│                     resolved,            -- تم الحل
│                     false_alarm          -- إنذار كاذب
│                   )
├── assigned_staff  UUID (FK → staff)       -- الموظف المكلّف
├── assigned_at     TIMESTAMPTZ
├── resolved_at     TIMESTAMPTZ
├── response_notes  TEXT                    -- ملاحظات الموظف
└── created_at      TIMESTAMPTZ
```

---

### 🔴 جدول التنبيهات الأمنية `security_alerts`
```sql
security_alerts
├── id              UUID (PK)
├── issued_by       UUID (FK → staff)       -- من أصدر التنبيه
├── type            ENUM(
│                     route_closed,        -- مسار مغلق
│                     area_restricted,     -- منطقة محظورة
│                     crowd_warning,       -- تحذير ازدحام
│                     general_announcement -- إعلان عام
│                   )
├── title_ar        TEXT
├── title_en        TEXT
├── message_ar      TEXT
├── message_en      TEXT
├── target          ENUM(all, group, region) -- الجمهور المستهدف
├── target_id       UUID                    -- ID المجموعة أو المنطقة
├── lat             FLOAT                   -- موقع التنبيه (اختياري)
├── lng             FLOAT
├── radius_m        FLOAT                   -- نطاق التنبيه بالمترات
├── valid_until     TIMESTAMPTZ
├── created_at      TIMESTAMPTZ
└── is_active       BOOL DEFAULT true
```

---

### 🔧 جدول بلاغات الصيانة `maintenance_reports`
```sql
maintenance_reports
├── id              UUID (PK)
├── reported_by     UUID (FK → users)       -- المستخدم أو الموظف
├── category        ENUM(
│                     route_blocked,       -- مسار مغلق بسبب أعمال
│                     facility_broken,     -- منشأة معطلة
│                     escalator_down,      -- سلم متحرك متوقف
│                     elevator_down,       -- مصعد متوقف
│                     cleaning,            -- أعمال تنظيف
│                     construction         -- أعمال بناء
│                   )
├── lat             FLOAT
├── lng             FLOAT
├── floor           INT
├── description     TEXT
├── estimated_end   TIMESTAMPTZ             -- متى ينتهي العمل
├── status          ENUM(active, resolved)
├── handled_by      UUID (FK → staff)
└── created_at      TIMESTAMPTZ
```

---

### 📊 جدول تقارير الأدمن `admin_reports`
```sql
admin_reports
├── id              UUID (PK)
├── generated_by    UUID (FK → staff)
├── type            ENUM(
│                     daily_visitors,      -- إحصاء الزوار اليومي
│                     emergency_summary,   -- ملخص الطوارئ
│                     tawaf_stats,         -- إحصاء الطواف
│                     crowd_heatmap,       -- خريطة حرارة الازدحام
│                     route_usage          -- استخدام المسارات
│                   )
├── data            JSONB                  -- بيانات التقرير
├── period_from     TIMESTAMPTZ
├── period_to       TIMESTAMPTZ
└── created_at      TIMESTAMPTZ
```

---

### 🗺️ جدول مناطق رسم الأدمن `admin_zones`
```sql
admin_zones
├── id              UUID (PK)
├── name_ar         TEXT
├── name_en         TEXT
├── type            ENUM(
│                     male_only,           -- رجال فقط
│                     female_only,         -- نساء فقط
│                     vip,                -- VIP
│                     restricted,          -- محظور
│                     prayer_area,         -- منطقة صلاة
│                     emergency_exit,      -- مخرج طوارئ
│                     first_aid            -- إسعافات أولية
│                   )
├── polygon         JSONB                  -- إحداثيات الشكل المرسوم
│                                          -- [{ lat, lng }, ...]
├── floor           INT DEFAULT 0
├── color           TEXT                   -- لون العرض على الخريطة
├── drawn_by        UUID (FK → staff)      -- من رسمها
├── valid_from      TIMESTAMPTZ
├── valid_until     TIMESTAMPTZ
├── created_at      TIMESTAMPTZ
└── is_active       BOOL DEFAULT true
```

```
آلية رسم الأدمن:
الأدمن يرسم على الخريطة في لوحة التحكم
    ↓
يتحول لمصفوفة إحداثيات (polygon)
    ↓
يُحفظ في admin_zones
    ↓
Supabase Realtime يبث التحديث
    ↓
التطبيق يعرض المنطقة فوراً لكل المستخدمين
```

---

### 💬 جدول رسائل المجموعات `group_messages`
```sql
group_messages
├── id              UUID (PK)
├── group_id        UUID (FK → groups)
├── sender_id       UUID (FK → users)
├── content         TEXT
├── type            ENUM(text, location, alert)
├── sent_at         TIMESTAMPTZ
└── is_deleted      BOOL DEFAULT false
```

### 🚨 جدول الطوارئ `emergency_requests`
```sql
emergency_requests
├── id              UUID (PK)
├── user_id         UUID (FK → users)
├── type            ENUM(medical, security, lost, other)
├── lat             FLOAT
├── lng             FLOAT
├── floor           INT
├── description     TEXT
├── status          ENUM(pending, assigned, resolved)
├── assigned_to     UUID               -- الجهة المختصة
├── created_at      TIMESTAMPTZ
└── resolved_at     TIMESTAMPTZ
```

### 🔒 جدول المناطق المحظورة `restricted_zones`
```sql
restricted_zones
├── id              UUID (PK)
├── name            TEXT
├── type            ENUM(male_only, female_only, maintenance, security, closed)
├── polygon         JSONB              -- إحداثيات الشكل (رسم على الخريطة)
├── floor           INT DEFAULT 0
├── added_by        UUID (FK → users)
├── valid_from      TIMESTAMPTZ
├── valid_until     TIMESTAMPTZ
└── is_active       BOOL DEFAULT true
```

### 📿 جدول الأذكار `azkar`
```sql
azkar
├── id              UUID (PK)
├── text_ar         TEXT               -- نص الذكر
├── text_en         TEXT
├── occasion        TEXT               -- طواف/سعي/جمرات/عام
├── lap_number      INT                -- رقم الشوط (للطواف/السعي)
├── audio_url       TEXT               -- رابط ملف الصوت
├── repeat_count    INT DEFAULT 1
└── order_index     INT                -- الترتيب
```

---

## ⚡ Realtime Channels (Supabase)

```
القناة: group_locations_{group_id}
  ← تحديث موقع كل عضو فورياً

القناة: group_messages_{group_id}
  ← رسائل جديدة فورياً

القناة: map_updates
  ← تحديث مسارات مغلقة / POIs جديدة

القناة: emergency_{region}
  ← تنبيهات الطوارئ للجهات المختصة
```

---

## 🔐 Row Level Security (RLS)

```
users:
  SELECT → المستخدم يرى بياناته فقط
  UPDATE → المستخدم يعدّل بياناته فقط

user_locations:
  SELECT → أعضاء نفس المجموعة فقط
  INSERT → المستخدم نفسه فقط

group_messages:
  SELECT → أعضاء المجموعة فقط
  INSERT → أعضاء المجموعة فقط

pois:
  SELECT → الجميع (قراءة)
  INSERT/UPDATE/DELETE → ADMIN فقط

restricted_zones:
  SELECT → الجميع
  INSERT/UPDATE → SECURITY / MAINTENANCE / ADMIN

emergency_requests:
  SELECT → صاحب الطلب + EMERGENCY staff
  INSERT → أي مستخدم
  UPDATE → EMERGENCY staff فقط
```

---

## 🗃️ Supabase Storage Buckets

```
avatars/          — صور المستخدمين
audio/azkar/      — ملفات صوت الأذكار
maps/tiles/       — خرائط مخصصة (إن وُجدت)
docs/             — وثائق رسمية
```

---

## 📈 الفهارس (Indexes) للأداء

```sql
-- للبحث السريع بالموقع الجغرافي
CREATE INDEX idx_locations_user ON user_locations(user_id, recorded_at DESC);
CREATE INDEX idx_pois_category ON pois(category, is_active);
CREATE INDEX idx_nodes_floor ON routing_nodes(floor, is_blocked);

-- للمجموعات
CREATE INDEX idx_members_group ON group_members(group_id, is_active);
CREATE INDEX idx_messages_group ON group_messages(group_id, sent_at DESC);
```
