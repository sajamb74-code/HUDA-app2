# Supabase Configuration
# ======================
# Copy this to .env file and update with your actual values

# Database (Supabase PostgreSQL)
SUPABASE_URL=https://titljcoginenkwfdsskv.supabase.co
SUPABASE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRpdGxqY29naW5lbmt3ZmRzc2t2Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NzkxMzA5OSwiZXhwIjoyMDkzNDg5MDk5fQ.zaJ_qJbIBHyr9rm7bSLdmkh2zF9NTEhmnrh3bZSWrc4

# Database Connection String (from Supabase Dashboard > Settings > Database)
# Format: postgresql://postgres:[YOUR-PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres
DB_HOST=aws-0-eu-central-1.pooler.supabase.com
DB_PORT=6543
DB_NAME=postgres
DB_USER=postgres
DB_PASSWORD=Huda.0195@hud
DB_POOL_MIN=1
DB_POOL_MAX=10

# Application
APP_NAME=Huda
APP_VERSION=1.0.0
APP_ENV=production
APP_HOST=0.0.0.0
APP_PORT=8000
APP_DEBUG=true

# JWT
JWT_SECRET_KEY=your-256-bit-secret-key-here-change-in-production
JWT_ALGORITHM=HS256
JWT_ACCESS_TOKEN_EXPIRE_MINUTES=30
JWT_REFRESH_TOKEN_EXPIRE_DAYS=7

# Redis (for caching - can use Redis Cloud or local)
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# CORS
CORS_ORIGINS=https://your-domain.com,http://localhost:3000,http://localhost:8081,exp://*

# OTP
OTP_EXPIRE_MINUTES=10
OTP_LENGTH=6
