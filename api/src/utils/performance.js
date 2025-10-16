// Performance monitoring and optimization utilities
import { performance } from 'perf_hooks';
import { EventEmitter } from 'events';

class PerformanceMonitor extends EventEmitter {
  constructor() {
    super();
    this.metrics = new Map();
    this.intervals = new Map();
    this.startTime = Date.now();
  }

  // Track operation timing
  time(label) {
    const start = performance.now();
    return {
      end: () => {
        const duration = performance.now() - start;
        this.recordMetric(label, duration);
        return duration;
      }
    };
  }

  // Record custom metrics
  recordMetric(name, value, unit = 'ms') {
    if (!this.metrics.has(name)) {
      this.metrics.set(name, {
        count: 0,
        total: 0,
        min: Infinity,
        max: -Infinity,
        avg: 0,
        recent: [],
        unit
      });
    }

    const metric = this.metrics.get(name);
    metric.count++;
    metric.total += value;
    metric.min = Math.min(metric.min, value);
    metric.max = Math.max(metric.max, value);
    metric.avg = metric.total / metric.count;
    
    // Keep last 100 values for trend analysis
    metric.recent.push({ value, timestamp: Date.now() });
    if (metric.recent.length > 100) {
      metric.recent.shift();
    }

    this.emit('metric', { name, value, metric });
  }

  // Get performance summary
  getSummary() {
    const summary = {
      uptime: Date.now() - this.startTime,
      memory: process.memoryUsage(),
      metrics: {}
    };

    for (const [name, metric] of this.metrics) {
      summary.metrics[name] = {
        count: metric.count,
        avg: Math.round(metric.avg * 100) / 100,
        min: Math.round(metric.min * 100) / 100,
        max: Math.round(metric.max * 100) / 100,
        unit: metric.unit,
        trend: this.calculateTrend(metric.recent)
      };
    }

    return summary;
  }

  // Calculate performance trend
  calculateTrend(recent) {
    if (recent.length < 10) return 'insufficient_data';
    
    const firstHalf = recent.slice(0, Math.floor(recent.length / 2));
    const secondHalf = recent.slice(Math.floor(recent.length / 2));
    
    const firstAvg = firstHalf.reduce((sum, item) => sum + item.value, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((sum, item) => sum + item.value, 0) / secondHalf.length;
    
    const change = ((secondAvg - firstAvg) / firstAvg) * 100;
    
    if (Math.abs(change) < 5) return 'stable';
    return change > 0 ? 'degrading' : 'improving';
  }

  // Start monitoring system resources
  startResourceMonitoring(interval = 30000) {
    const resourceInterval = setInterval(() => {
      const usage = process.memoryUsage();
      const cpuUsage = process.cpuUsage();
      
      this.recordMetric('memory_heap_used', usage.heapUsed / 1024 / 1024, 'MB');
      this.recordMetric('memory_heap_total', usage.heapTotal / 1024 / 1024, 'MB');
      this.recordMetric('memory_rss', usage.rss / 1024 / 1024, 'MB');
      this.recordMetric('cpu_user', cpuUsage.user / 1000, 'ms');
      this.recordMetric('cpu_system', cpuUsage.system / 1000, 'ms');
    }, interval);

    this.intervals.set('resources', resourceInterval);
  }

  // Stop all monitoring
  stop() {
    for (const interval of this.intervals.values()) {
      clearInterval(interval);
    }
    this.intervals.clear();
  }
}

// Memory optimization utilities
export class MemoryOptimizer {
  static forceGC() {
    if (global.gc) {
      global.gc();
      return true;
    }
    return false;
  }

  static getMemoryUsage() {
    const usage = process.memoryUsage();
    return {
      heapUsed: Math.round(usage.heapUsed / 1024 / 1024 * 100) / 100,
      heapTotal: Math.round(usage.heapTotal / 1024 / 1024 * 100) / 100,
      external: Math.round(usage.external / 1024 / 1024 * 100) / 100,
      rss: Math.round(usage.rss / 1024 / 1024 * 100) / 100
    };
  }

  static optimizeObject(obj) {
    // Remove undefined properties to save memory
    if (typeof obj === 'object' && obj !== null) {
      for (const key in obj) {
        if (obj[key] === undefined) {
          delete obj[key];
        } else if (typeof obj[key] === 'object') {
          this.optimizeObject(obj[key]);
        }
      }
    }
    return obj;
  }
}

// Database query optimization
export class QueryOptimizer {
  constructor() {
    this.queryCache = new Map();
    this.cacheHits = 0;
    this.cacheMisses = 0;
  }

  // Cache query results
  cacheQuery(key, result, ttl = 60000) {
    this.queryCache.set(key, {
      result,
      timestamp: Date.now(),
      ttl
    });
  }

  // Get cached query result
  getCachedQuery(key) {
    const cached = this.queryCache.get(key);
    if (!cached) {
      this.cacheMisses++;
      return null;
    }

    if (Date.now() - cached.timestamp > cached.ttl) {
      this.queryCache.delete(key);
      this.cacheMisses++;
      return null;
    }

    this.cacheHits++;
    return cached.result;
  }

  // Get cache statistics
  getCacheStats() {
    return {
      size: this.queryCache.size,
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRate: this.cacheHits / (this.cacheHits + this.cacheMisses) * 100
    };
  }

  // Clear expired cache entries
  clearExpired() {
    const now = Date.now();
    let cleared = 0;
    
    for (const [key, cached] of this.queryCache) {
      if (now - cached.timestamp > cached.ttl) {
        this.queryCache.delete(key);
        cleared++;
      }
    }
    
    return cleared;
  }
}

// Connection pool manager
export class ConnectionPoolManager {
  constructor(maxConnections = 100) {
    this.maxConnections = maxConnections;
    this.activeConnections = new Set();
    this.connectionQueue = [];
    this.stats = {
      created: 0,
      destroyed: 0,
      active: 0,
      queued: 0
    };
  }

  addConnection(connection) {
    if (this.activeConnections.size >= this.maxConnections) {
      this.connectionQueue.push(connection);
      this.stats.queued++;
      return false;
    }

    this.activeConnections.add(connection);
    this.stats.created++;
    this.stats.active = this.activeConnections.size;
    return true;
  }

  removeConnection(connection) {
    this.activeConnections.delete(connection);
    this.stats.destroyed++;
    this.stats.active = this.activeConnections.size;

    // Process queued connections
    if (this.connectionQueue.length > 0) {
      const queued = this.connectionQueue.shift();
      this.addConnection(queued);
      this.stats.queued = this.connectionQueue.length;
    }
  }

  getStats() {
    return {
      ...this.stats,
      utilization: (this.stats.active / this.maxConnections) * 100
    };
  }
}

// Request rate limiter
export class RateLimiter {
  constructor(windowMs = 60000, maxRequests = 100) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.requests = new Map();
  }

  isAllowed(identifier) {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    if (!this.requests.has(identifier)) {
      this.requests.set(identifier, []);
    }

    const userRequests = this.requests.get(identifier);
    
    // Remove old requests
    while (userRequests.length > 0 && userRequests[0] < windowStart) {
      userRequests.shift();
    }

    if (userRequests.length >= this.maxRequests) {
      return false;
    }

    userRequests.push(now);
    return true;
  }

  cleanup() {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    for (const [identifier, requests] of this.requests) {
      while (requests.length > 0 && requests[0] < windowStart) {
        requests.shift();
      }
      
      if (requests.length === 0) {
        this.requests.delete(identifier);
      }
    }
  }
}

// Export singleton instances
export const performanceMonitor = new PerformanceMonitor();
export const queryOptimizer = new QueryOptimizer();
export const connectionPoolManager = new ConnectionPoolManager();
export const rateLimiter = new RateLimiter();

// Start monitoring by default
performanceMonitor.startResourceMonitoring();

// Cleanup expired entries every 5 minutes
setInterval(() => {
  queryOptimizer.clearExpired();
  rateLimiter.cleanup();
}, 5 * 60 * 1000);