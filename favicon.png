#!/usr/bin/env python3
"""
إعادة تعبئة جدول POIs من الصفر
=============================
1. حذف جميع البيانات القديمة
2. إدخال البيانات الجديدة من graph_data.py
"""

import sys
import os
import uuid
script_dir = os.path.dirname(os.path.abspath(__file__))
backend_dir = os.path.join(script_dir, '..')
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)
sys.path.insert(0, os.path.join(backend_dir, '..'))

import asyncio
import asyncpg
from dotenv import load_dotenv

# Load environment variables from .env files
env_paths = [
    os.path.join(script_dir, '..', '..', '.env'),  # Project root
    os.path.join(script_dir, '..', '..', 'native', '.env'),  # Native folder
]
for env_path in env_paths:
    if os.path.exists(env_path):
        load_dotenv(env_path)

from backend.routing.graph_data import NODES, NODE_POI, NODE_GATE, NODE_WC, NODE_FACILITY, NODE_STAIR, NODE_ESCALATOR, NODE_ELEVATOR

# Mapping node types to categories
TYPE_TO_CATEGORY = {
    NODE_POI: 'poi',
    NODE_GATE: 'gate',
    NODE_WC: 'wc',
    NODE_FACILITY: 'facility',
    NODE_STAIR: 'navigation',
    NODE_ESCALATOR: 'navigation',
    NODE_ELEVATOR: 'navigation',
}


async def reset_and_populate_pois():
    """حذف القديم وإدخال الجديد"""
    
    # Build DSN from .env or use default with correct password
    db_host = os.getenv('DB_HOST', 'localhost')
    db_port = os.getenv('DB_PORT', '5432')
    db_name = os.getenv('DB_NAME', 'huda')
    db_user = os.getenv('DB_USER', 'postgres')
    db_pass = os.getenv('DB_PASSWORD', 'OoEsamh.0195')
    
    dsn = f"postgresql://{db_user}:{db_pass}@{db_host}:{db_port}/{db_name}"
    conn = await asyncpg.connect(dsn)
    
    print("🔗 Connected to database")
    print("⚠️  DELETING all existing POIs...")
    
    # Count before
    count_before = await conn.fetchval("SELECT COUNT(*) FROM pois")
    print(f"   Before: {count_before} POIs")
    
    # Delete all
    await conn.execute("DELETE FROM pois")
    print("✅ Deleted all existing POIs")
    
    # Reset sequence if exists
    try:
        await conn.execute("ALTER SEQUENCE pois_id_seq RESTART WITH 1")
    except:
        pass  # Sequence might not exist
    
    print(f"\n📥 Inserting {len(NODES)} new POIs...")
    print("─" * 60)
    
    inserted = 0
    errors = 0
    
    # Create UUID mapping for all nodes
    uuid_map = {}  # node_id -> uuid
    for node in NODES:
        # Generate deterministic UUID from node ID
        uuid_map[node.id] = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"huda.ai/{node.id,1}"))
    
    for node in NODES:
        try:
            category = TYPE_TO_CATEGORY.get(node.node_type, 'poi')
            
            # Determine icon based on type
            icon = get_icon_for_type(node.node_type, node.id)
            
            await conn.execute(
                """
                INSERT INTO pois (id, name_ar, name_en, category, lat, lng, floor, 
                                 gender, icon, color, is_active, created_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, NOW())
                """,
                uuid_map[node.id],  # UUID for id column
                node.name_ar,
                node.name_en,
                category,
                node.lat,
                node.lng,
                node.floor,
                node.gender,
                icon,
                get_color_for_category(category),
                
            )
            inserted += 1
            
            if inserted % 20 == 0:
                print(f"   Progress: {inserted}/{len(NODES)}")
                
        except Exception as e:
            errors += 1
            print(f"   ❌ Error inserting {node.id}: {e}")
    
    # Count after
    count_after = await conn.fetchval("SELECT COUNT(*) FROM pois")
    
    await conn.close()
    
    print("\n" + "=" * 60)
    print("✅ RESET COMPLETE!")
    print(f"   Deleted: {count_before} old POIs")
    print(f"   Inserted: {inserted} new POIs")
    print(f"   Errors: {errors}")
    print(f"   Total in DB: {count_after}")
    
    # Summary by category
    print("\n📊 By Category:")
    for cat, count in sorted(get_category_summary().items()):
        print(f"   • {cat}: {count}")


def get_icon_for_type(node_type: str, node_id: str) -> str:
    """تحديد الأيقونة المناسبة"""
    if 'GATE' in node_id:
        return 'gate'
    if node_type == NODE_WC:
        return 'wc'
    if node_type == NODE_FACILITY:
        return 'facility'
    if node_type in (NODE_STAIR, NODE_ESCALATOR, NODE_ELEVATOR):
        return 'stairs'
    if node_id in ['KAABA', 'SAFA_0', 'MARWA_0']:
        return 'mosque'
    return 'place'


def get_color_for_category(category: str) -> str:
    """تحديد اللون حسب التصنيف"""
    colors = {
        'poi': '#1B5E3B',      # أخضر
        'gate': '#D4AF37',     # ذهبي
        'wc': '#3B82F6',       # أزرق
        'facility': '#10B981', # أخضر فاتح
        'navigation': '#6B7280', # رمادي
    }
    return colors.get(category, '#1B5E3B')


def get_category_summary():
    """إحصائيات حسب التصنيف"""
    summary = {}
    for node in NODES:
        cat = TYPE_TO_CATEGORY.get(node.node_type, 'poi')
        summary[cat] = summary.get(cat, 0) + 1
    return summary


if __name__ == "__main__":
    print("╔══════════════════════════════════════════════════════════════╗")
    print("║     إعادة تعبئة جدول POIs (حذف القديم + إدخال الجديد)      ║")
    print("╚══════════════════════════════════════════════════════════════╝\n")
    
    confirm = input("⚠️  This will DELETE ALL existing POIs. Continue? (yes/no): ")
    if confirm.lower() != 'yes':
        print("❌ Cancelled")
        sys.exit(0)
    
    asyncio.run(reset_and_populate_pois())
