# Bingo 75 Backend - Performance Optimized Deployment Guide

## 🚀 Quick Start

### 1. Prerequisites
- Node.js 18+ 
- PostgreSQL 13+
- Redis (optional, for advanced caching)
- PM2 (for production process management)

### 2. Installation
```bash
# Clone and setup
git clone <your-repo>
cd bingo75-backend
npm install

# Copy optimized files
cp api-optimized.js api/src/server.js
cp package-optimized.json package.json

# Install production dependencies
npm install --production
```

### 3. Environment Configuration
```bash
# Create .env file
cat > .env << EOF
# Database
DATABASE_URL="postgresql://username:password@localhost:5432/bingo75"

# Performance Settings
CACHE_STATE_TTL=1000
CACHE_USER_HISTORY_TTL=30000
CACHE_CARD_TTL=300000
CACHE_STOCK_TTL=5000
CACHE_MAX_SIZE=1000

# Memory Settings
NODE_OPTIONS="--max-old-space-size=4096 --optimize-for-size"

# Database Pool
DB_POOL_SIZE=20
DB_POOL_TIMEOUT=30000

# Monitoring
ENABLE_PERFORMANCE_MONITORING=true
LOG_SLOW_QUERIES=true
SLOW_QUERY_THRESHOLD=1000

# Game Settings
LOBBY_MS=45000
GETREADY_MS=2000
CALL_EVERY_MS=4000
MONEY_MULT=1
MIN_DEPOSIT_ETB=5
PLAY_BONUS_PCT=0.10

# Security
ADMIN_SECRET="your-secure-admin-secret"
BOT_TOKEN="your-telegram-bot-token"
ADMIN_CHAT_ID="your-admin-chat-id"

# CORS
FRONTEND_ORIGIN="https://play.mayagames.et"
EOF
```

## 🏗️ Production Deployment

### 1. Using PM2 (Recommended)
```bash
# Install PM2 globally
npm install -g pm2

# Create PM2 ecosystem file
cat > ecosystem.config.js << EOF
module.exports = {
  apps: [{
    name: 'bingo75-api',
    script: 'api-optimized.js',
    instances: 'max',
    exec_mode: 'cluster',
    max_memory_restart: '2G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    env_production: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    error_file: './logs/err.log',
    out_file: './logs/out.log',
    log_file: './logs/combined.log',
    time: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    merge_logs: true,
    max_restarts: 10,
    min_uptime: '10s',
    restart_delay: 4000,
    watch: false,
    ignore_watch: ['node_modules', 'logs'],
    kill_timeout: 5000,
    wait_ready: true,
    listen_timeout: 10000
  }]
};
EOF

# Start the application
pm2 start ecosystem.config.js --env production

# Save PM2 configuration
pm2 save
pm2 startup
```

### 2. Using Docker
```dockerfile
# Dockerfile
FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci --only=production

# Copy application code
COPY . .

# Create logs directory
RUN mkdir -p logs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

# Start application
CMD ["node", "api-optimized.js"]
```

```yaml
# docker-compose.yml
version: '3.8'
services:
  bingo-api:
    build: .
    ports:
      - "3000:3000"
    environment:
      - NODE_ENV=production
      - DATABASE_URL=postgresql://postgres:password@db:5432/bingo75
    depends_on:
      - db
      - redis
    volumes:
      - ./logs:/app/logs
    restart: unless-stopped
    
  db:
    image: postgres:15-alpine
    environment:
      - POSTGRES_DB=bingo75
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=password
    volumes:
      - postgres_data:/var/lib/postgresql/data
    restart: unless-stopped
    
  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    restart: unless-stopped

volumes:
  postgres_data:
  redis_data:
```

### 3. Using Nginx (Reverse Proxy)
```nginx
# /etc/nginx/sites-available/bingo75
upstream bingo_backend {
    least_conn;
    server 127.0.0.1:3000 max_fails=3 fail_timeout=30s;
    server 127.0.0.1:3001 max_fails=3 fail_timeout=30s;
    server 127.0.0.1:3002 max_fails=3 fail_timeout=30s;
    server 127.0.0.1:3003 max_fails=3 fail_timeout=30s;
}

server {
    listen 80;
    server_name api.mayagames.et;
    
    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    
    # Rate limiting
    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
    limit_req zone=api burst=20 nodelay;
    
    # API routes
    location /api/ {
        proxy_pass http://bingo_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Timeouts
        proxy_connect_timeout 5s;
        proxy_send_timeout 10s;
        proxy_read_timeout 30s;
        
        # Buffer settings
        proxy_buffering on;
        proxy_buffer_size 4k;
        proxy_buffers 8 4k;
    }
    
    # SSE routes
    location /api/sse {
        proxy_pass http://bingo_backend;
        proxy_http_version 1.1;
        proxy_set_header Connection '';
        proxy_set_header Cache-Control no-cache;
        proxy_buffering off;
        proxy_read_timeout 24h;
        proxy_send_timeout 24h;
    }
    
    # Static files
    location / {
        root /var/www/bingo75/dist;
        try_files $uri $uri/ /index.html;
        
        # Cache static assets
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
            expires 1y;
            add_header Cache-Control "public, immutable";
        }
    }
}
```

## 📊 Performance Monitoring

### 1. Application Metrics
```bash
# Monitor with PM2
pm2 monit

# View logs
pm2 logs bingo75-api

# Restart if needed
pm2 restart bingo75-api

# View metrics
pm2 show bingo75-api
```

### 2. System Monitoring
```bash
# Install monitoring tools
npm install -g clinic

# Run performance analysis
clinic doctor -- node api-optimized.js

# Memory analysis
clinic heapprofiler -- node api-optimized.js

# CPU analysis
clinic flame -- node api-optimized.js
```

### 3. Database Monitoring
```sql
-- Monitor slow queries
SELECT query, mean_time, calls, total_time 
FROM pg_stat_statements 
ORDER BY mean_time DESC 
LIMIT 10;

-- Monitor connections
SELECT count(*) as active_connections 
FROM pg_stat_activity 
WHERE state = 'active';

-- Monitor database size
SELECT pg_size_pretty(pg_database_size('bingo75'));
```

## 🔧 Performance Tuning

### 1. Node.js Optimization
```bash
# Production flags
export NODE_OPTIONS="--max-old-space-size=4096 --optimize-for-size --gc-interval=100"

# Enable V8 optimizations
export NODE_OPTIONS="$NODE_OPTIONS --max-semi-space-size=128 --max-old-space-size=4096"
```

### 2. Database Optimization
```sql
-- Create indexes for better performance
CREATE INDEX CONCURRENTLY idx_roundplayer_user_round ON "RoundPlayer"("userId", "roundNo");
CREATE INDEX CONCURRENTLY idx_roundplayer_round_committed ON "RoundPlayer"("roundNo", "committed");
CREATE INDEX CONCURRENTLY idx_wallettx_user_kind ON "WalletTx"("userId", "kind");
CREATE INDEX CONCURRENTLY idx_wallettx_ref ON "WalletTx"("ref");
CREATE INDEX CONCURRENTLY idx_winclaim_round ON "WinClaim"("roundNo");
CREATE INDEX CONCURRENTLY idx_winclaim_user ON "WinClaim"("userId");

-- Update table statistics
ANALYZE "User";
ANALYZE "Round";
ANALYZE "RoundPlayer";
ANALYZE "WalletTx";
ANALYZE "WinClaim";
```

### 3. Redis Caching (Optional)
```bash
# Install Redis
sudo apt-get install redis-server

# Configure Redis
cat >> /etc/redis/redis.conf << EOF
# Performance settings
maxmemory 256mb
maxmemory-policy allkeys-lru
save 900 1
save 300 10
save 60 10000
EOF

# Restart Redis
sudo systemctl restart redis-server
```

## 🚨 Troubleshooting

### Common Issues and Solutions

#### 1. High Memory Usage
```bash
# Check memory usage
pm2 show bingo75-api

# Restart if memory is too high
pm2 restart bingo75-api

# Increase memory limit
pm2 restart bingo75-api --max-memory-restart 3G
```

#### 2. Slow Database Queries
```sql
-- Enable query logging
ALTER SYSTEM SET log_min_duration_statement = 1000;
SELECT pg_reload_conf();

-- Check slow queries
SELECT query, mean_time, calls 
FROM pg_stat_statements 
WHERE mean_time > 1000 
ORDER BY mean_time DESC;
```

#### 3. SSE Connection Issues
```bash
# Check active connections
curl -s http://localhost:3000/api/health | jq '.sse'

# Monitor connection drops
pm2 logs bingo75-api | grep "deadConnections"
```

#### 4. Cache Performance
```bash
# Check cache hit rates
curl -s http://localhost:3000/api/cache/stats

# Clear cache if needed
curl -X POST http://localhost:3000/api/cache/clear
```

## 📈 Scaling Strategies

### 1. Horizontal Scaling
- Use PM2 cluster mode
- Load balance with Nginx
- Database read replicas
- Redis cluster for caching

### 2. Vertical Scaling
- Increase server resources
- Optimize database configuration
- Tune Node.js memory settings
- Use faster storage (SSD)

### 3. Database Scaling
- Read replicas for queries
- Connection pooling
- Query optimization
- Partitioning large tables

## 🔒 Security Considerations

### 1. Environment Security
```bash
# Secure environment file
chmod 600 .env
chown app:app .env

# Use secrets management
# Consider using HashiCorp Vault or AWS Secrets Manager
```

### 2. Network Security
- Use HTTPS/TLS
- Implement rate limiting
- Use firewall rules
- Monitor for attacks

### 3. Application Security
- Validate all inputs
- Use parameterized queries
- Implement proper authentication
- Regular security updates

## 📋 Maintenance Checklist

### Daily
- [ ] Check application health
- [ ] Monitor memory usage
- [ ] Review error logs
- [ ] Check database performance

### Weekly
- [ ] Update dependencies
- [ ] Review performance metrics
- [ ] Clean up old logs
- [ ] Check disk space

### Monthly
- [ ] Security updates
- [ ] Performance analysis
- [ ] Backup verification
- [ ] Capacity planning

This deployment guide ensures your Bingo 75 backend runs optimally in production with proper monitoring, scaling, and maintenance procedures.