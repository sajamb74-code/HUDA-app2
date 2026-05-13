#!/usr/bin/env python3
"""
مزامنة POIs من graph_data.py إلى قاعدة البيانات
===============================================
تحديث أسماء وإحداثيات النقاط في الـ DB لتتطابق مع بيانات الملاحة
"""

import sys
import os
import asyncio
import asyncpg
from typing import Optional

# Setup paths
script_dir = os.path.dirname(os.path.abspath(__file__))
backend_dir = os.path.join(script_dir, '..')
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from backend.routing.graph_data import NODES, NODE_MAP, NODE_POI, NODE_GATE, NODE_WC, NODE_FACILITY
from backend.core.config import settings

# Categories mapping
NODE_TYPE_TO_CATEGORY = {
    NODE_POI: 'poi',
    NODE_GATE: 'gate',
    NODE_WC: 'wc',
    NODE_FACILITY: 'facility',
    'waypoint': 'waypoint',
    'stair': 'navigation',
    'escalator': 'navigation',
    'elevator': 'navigation',
    'gate': 'gate',
}


async def sync_pois_to_database():
    """مزامنة جميع النقاط من graph_data إلى قاعدة البيانات"""
    
    # Connect to database
    dsn = settings.DATABASE_URL or "postgresql://user:pass@localhost/huda"
    conn = await asyncpg.connect(dsn)
    
    print("🔗 Connected to database")
    print(f"📊 Syncing {len(NODES)} nodes...\n")
    
    stats = {
        'created': 0,
        'updated': 0,
        'skipped': 0,
        'errors': 0,
    }
    
    for node in NODES:
        try:
            # Check if POI exists
            existing = await conn.fetchrow(
                "SELECT id, name_ar, name_en, lat, lng, floor FROM pois WHERE id=$1",
                node.id
            )
            
            category = NODE_TYPE_TO_CATEGORY.get(node.node_type, 'poi')
            
            if existing:
                # Check if data matches
                needs_update = (
                    existing['name_ar'] != node.name_ar or
                    existing['name_en'] != node.name_en or
                    abs(existing['lat'] - node.lat) > 0.00001 or
                    abs(existing['lng'] - node.lng) > 0.00001 or
                    existing['floor'] != node.floor
                )
                
                if needs_update:
                    await conn.execute(
                        """
                        UPDATE pois 
                        SET name_ar=$2, name_en=$3, lat=$4, lng=$5, floor=$6, 
                            category=$7, updated_at=NOW()
                        WHERE id=$1
                        """,
                        node.id, node.name_ar, node.name_en, 
                        node.lat, node.lng, node.floor, category
                    )
                    stats['updated'] += 1
                    print(f"🔄 Updated: {node.id} - {node.name_ar}")
                else:
                    stats['skipped'] += 1
            else:
                # Create new POI
                await conn.execute(
                    """
                    INSERT INTO pois (id, name_ar, name_en, category, lat, lng, floor, 
                                     gender, is_active, created_at)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, NOW())
                    """,
                    node.id, node.name_ar, node.name_en, category,
                    node.lat, node.lng, node.floor, node.gender
                )
                stats['created'] += 1
                print(f"✅ Created: {node.id} - {node.name_ar}")
                
        except Exception as e:
            stats['errors'] += 1
            print(f"❌ Error with {node.id}: {e}")
    
    await conn.close()
    
    print(f"\n📊 Sync Complete:")
    print(f"   ✅ Created: {stats['created']}")
    print(f"   🔄 Updated: {stats['updated']}")
    print(f"   ⏭️  Skipped: {stats['skipped']}")
    print(f"   ❌ Errors: {stats['errors']}")


async def verify_sync():
    """التحقق من تطابق البيانات"""
    dsn = settings.DATABASE_URL or "postgresql://user:pass@localhost/huda"
    conn = await asyncpg.connect(dsn)
    
    print("\n🔍 Verifying sync...")
    
    mismatches = []
    
    for node in NODES:
        db_poi = await conn.fetchrow(
            "SELECT name_ar, name_en, lat, lng FROM pois WHERE id=$1",
            node.id
        )
        
        if not db_poi:
            mismatches.append(f"Missing in DB: {node.id}")
        elif db_poi['name_ar'] != node.name_ar:
            mismatches.append(f"Name mismatch for {node.id}: DB='{db_poi['name_ar']}' vs Graph='{node.name_ar}'")
    
    await conn.close()
    
    if mismatches:
        print(f"⚠️  Found {len(mismatches)} mismatches:")
        for m in mismatches[:10]:
            print(f"   - {m}")
    else:
        print("✅ All data matches perfectly!")


if __name__ == "__main__":
    print("╔══════════════════════════════════════════════════════════════╗")
    print("║          مزامنة POIs إلى قاعدة البيانات                     ║")
    print("╚══════════════════════════════════════════════════════════════╝\n")
    
    asyncio.run(sync_pois_to_database())
    asyncio.run(verify_sync())
