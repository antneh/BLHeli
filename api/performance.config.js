// Performance configuration and monitoring
export const PERFORMANCE_CONFIG = {
  // Caching settings
  CACHE: {
    HISTORY_TTL: 30000, // 30 seconds
    CARD_CACHE_SIZE: 1000, // Maximum cards to cache
    RAKE_CACHE_SIZE: 100, // Maximum rake calculations to cache
    USER_CACHE_SIZE: 500, // Maximum users to cache
  },
  
  // Database optimization
  DATABASE: {
    CONNECTION_POOL_SIZE: 10,
    QUERY_TIMEOUT: 30000, // 30 seconds
    BATCH_SIZE: 50, // For batch operations
    MAX_RETRIES: 3,
  },
  
  // Memory management
  MEMORY: {
    MAX_SSE_CONNECTIONS: 1000,
    CLEANUP_INTERVAL: 60000, // 1 minute
    MAX_CALLED_NUMBERS: 75,
    MAX_TICKETS_PER_USER: 10,
  },
  
  // API optimization
  API: {
    RATE_LIMIT_WINDOW: 60000, // 1 minute
    RATE_LIMIT_MAX: 100, // requests per window
    RESPONSE_TIMEOUT: 10000, // 10 seconds
    COMPRESSION_THRESHOLD: 1024, // bytes
  },
  
  // Game optimization
  GAME: {
    CARD_GENERATION_BATCH_SIZE: 10,
    WIN_DETECTION_CACHE_SIZE: 1000,
    BROADCAST_BATCH_SIZE: 100,
    LOBBY_CLEANUP_INTERVAL: 300000, // 5 minutes
  }
};

// Performance monitoring utilities
export class PerformanceMonitor {
  constructor() {
    this.metrics = {
      requests: 0,
      responseTime: [],
      memoryUsage: [],
      dbQueries: 0,
      cacheHits: 0,
      cacheMisses: 0,
      errors: 0
    };
    
    this.startTime = Date.now();
  }
  
  recordRequest(responseTime) {
    this.metrics.requests++;
    this.metrics.responseTime.push(responseTime);
    
    // Keep only last 1000 response times
    if (this.metrics.responseTime.length > 1000) {
      this.metrics.responseTime = this.metrics.responseTime.slice(-1000);
    }
  }
  
  recordDbQuery() {
    this.metrics.dbQueries++;
  }
  
  recordCacheHit() {
    this.metrics.cacheHits++;
  }
  
  recordCacheMiss() {
    this.metrics.cacheMisses++;
  }
  
  recordError() {
    this.metrics.errors++;
  }
  
  recordMemoryUsage() {
    const usage = process.memoryUsage();
    this.metrics.memoryUsage.push({
      timestamp: Date.now(),
      rss: usage.rss,
      heapUsed: usage.heapUsed,
      heapTotal: usage.heapTotal,
      external: usage.external
    });
    
    // Keep only last 100 memory snapshots
    if (this.metrics.memoryUsage.length > 100) {
      this.metrics.memoryUsage = this.metrics.memoryUsage.slice(-100);
    }
  }
  
  getStats() {
    const avgResponseTime = this.metrics.responseTime.length > 0 
      ? this.metrics.responseTime.reduce((a, b) => a + b, 0) / this.metrics.responseTime.length 
      : 0;
    
    const uptime = Date.now() - this.startTime;
    const requestsPerSecond = this.metrics.requests / (uptime / 1000);
    
    const cacheHitRate = this.metrics.cacheHits + this.metrics.cacheMisses > 0
      ? this.metrics.cacheHits / (this.metrics.cacheHits + this.metrics.cacheMisses)
      : 0;
    
    return {
      uptime,
      requests: this.metrics.requests,
      requestsPerSecond: Math.round(requestsPerSecond * 100) / 100,
      avgResponseTime: Math.round(avgResponseTime * 100) / 100,
      dbQueries: this.metrics.dbQueries,
      cacheHitRate: Math.round(cacheHitRate * 100) / 100,
      errors: this.metrics.errors,
      memoryUsage: this.metrics.memoryUsage[this.metrics.memoryUsage.length - 1] || null
    };
  }
  
  reset() {
    this.metrics = {
      requests: 0,
      responseTime: [],
      memoryUsage: [],
      dbQueries: 0,
      cacheHits: 0,
      cacheMisses: 0,
      errors: 0
    };
    this.startTime = Date.now();
  }
}

// Memory management utilities
export class MemoryManager {
  constructor() {
    this.cleanupInterval = null;
  }
  
  startCleanup() {
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, PERFORMANCE_CONFIG.MEMORY.CLEANUP_INTERVAL);
  }
  
  stopCleanup() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }
  
  cleanup() {
    // Force garbage collection if available
    if (global.gc) {
      global.gc();
    }
    
    // Log memory usage
    const usage = process.memoryUsage();
    console.log(`[MEMORY] RSS: ${Math.round(usage.rss / 1024 / 1024)}MB, Heap: ${Math.round(usage.heapUsed / 1024 / 1024)}MB`);
  }
  
  checkMemoryPressure() {
    const usage = process.memoryUsage();
    const heapUsedMB = usage.heapUsed / 1024 / 1024;
    const heapTotalMB = usage.heapTotal / 1024 / 1024;
    
    // If heap usage is over 80%, trigger cleanup
    if (heapUsedMB / heapTotalMB > 0.8) {
      console.warn(`[MEMORY] High memory usage detected: ${Math.round(heapUsedMB)}MB / ${Math.round(heapTotalMB)}MB`);
      this.cleanup();
      return true;
    }
    
    return false;
  }
}

// Cache management utilities
export class CacheManager {
  constructor() {
    this.caches = new Map();
  }
  
  createCache(name, maxSize = 1000, ttl = 30000) {
    const cache = new Map();
    const timestamps = new Map();
    
    this.caches.set(name, {
      data: cache,
      timestamps,
      maxSize,
      ttl
    });
    
    return {
      get: (key) => {
        const entry = cache.get(key);
        const timestamp = timestamps.get(key);
        
        if (!entry || !timestamp) return null;
        
        // Check TTL
        if (Date.now() - timestamp > ttl) {
          cache.delete(key);
          timestamps.delete(key);
          return null;
        }
        
        return entry;
      },
      
      set: (key, value) => {
        // Remove oldest entries if cache is full
        if (cache.size >= maxSize) {
          const oldestKey = cache.keys().next().value;
          cache.delete(oldestKey);
          timestamps.delete(oldestKey);
        }
        
        cache.set(key, value);
        timestamps.set(key, Date.now());
      },
      
      clear: () => {
        cache.clear();
        timestamps.clear();
      },
      
      size: () => cache.size
    };
  }
  
  getCache(name) {
    return this.caches.get(name);
  }
  
  clearAll() {
    for (const cache of this.caches.values()) {
      cache.data.clear();
      cache.timestamps.clear();
    }
  }
  
  cleanup() {
    const now = Date.now();
    
    for (const [name, cache] of this.caches.entries()) {
      const { data, timestamps, ttl } = cache;
      
      for (const [key, timestamp] of timestamps.entries()) {
        if (now - timestamp > ttl) {
          data.delete(key);
          timestamps.delete(key);
        }
      }
    }
  }
}

// Rate limiting utilities
export class RateLimiter {
  constructor(windowMs = 60000, maxRequests = 100) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.requests = new Map();
  }
  
  isAllowed(identifier) {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    
    // Clean up old entries
    for (const [key, timestamps] of this.requests.entries()) {
      const validTimestamps = timestamps.filter(ts => ts > windowStart);
      if (validTimestamps.length === 0) {
        this.requests.delete(key);
      } else {
        this.requests.set(key, validTimestamps);
      }
    }
    
    // Check current identifier
    const userRequests = this.requests.get(identifier) || [];
    const validRequests = userRequests.filter(ts => ts > windowStart);
    
    if (validRequests.length >= this.maxRequests) {
      return false;
    }
    
    validRequests.push(now);
    this.requests.set(identifier, validRequests);
    
    return true;
  }
  
  getRemainingRequests(identifier) {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const userRequests = this.requests.get(identifier) || [];
    const validRequests = userRequests.filter(ts => ts > windowStart);
    
    return Math.max(0, this.maxRequests - validRequests.length);
  }
  
  reset(identifier) {
    this.requests.delete(identifier);
  }
}

// Export singleton instances
export const performanceMonitor = new PerformanceMonitor();
export const memoryManager = new MemoryManager();
export const cacheManager = new CacheManager();
export const rateLimiter = new RateLimiter();