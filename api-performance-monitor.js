// Performance Monitoring Module for Bingo 75 Backend
// This module provides real-time performance monitoring and metrics

class PerformanceMonitor {
  constructor() {
    this.metrics = {
      requests: {
        total: 0,
        successful: 0,
        failed: 0,
        averageResponseTime: 0,
        responseTimes: []
      },
      database: {
        queries: 0,
        slowQueries: 0,
        averageQueryTime: 0,
        queryTimes: []
      },
      cache: {
        hits: 0,
        misses: 0,
        hitRate: 0,
        evictions: 0
      },
      memory: {
        heapUsed: 0,
        heapTotal: 0,
        external: 0,
        rss: 0
      },
      sse: {
        activeConnections: 0,
        totalConnections: 0,
        messagesSent: 0,
        deadConnections: 0
      },
      game: {
        activeRounds: 0,
        totalPlayers: 0,
        averagePotSize: 0,
        gamesCompleted: 0
      }
    };
    
    this.startTime = Date.now();
    this.slowQueryThreshold = 1000; // 1 second
    this.maxResponseTimeHistory = 1000;
    this.maxQueryTimeHistory = 1000;
    
    // Start monitoring intervals
    this.startMonitoring();
  }

  startMonitoring() {
    // Update memory metrics every 5 seconds
    setInterval(() => {
      this.updateMemoryMetrics();
    }, 5000);

    // Update cache metrics every 10 seconds
    setInterval(() => {
      this.updateCacheMetrics();
    }, 10000);

    // Log performance summary every 60 seconds
    setInterval(() => {
      this.logPerformanceSummary();
    }, 60000);

    // Clean up old metrics every 5 minutes
    setInterval(() => {
      this.cleanupOldMetrics();
    }, 300000);
  }

  updateMemoryMetrics() {
    const memUsage = process.memoryUsage();
    this.metrics.memory = {
      heapUsed: memUsage.heapUsed,
      heapTotal: memUsage.heapTotal,
      external: memUsage.external,
      rss: memUsage.rss
    };
  }

  updateCacheMetrics() {
    // This would be called by the cache system
    const total = this.metrics.cache.hits + this.metrics.cache.misses;
    this.metrics.cache.hitRate = total > 0 ? (this.metrics.cache.hits / total) * 100 : 0;
  }

  recordRequest(responseTime, success = true) {
    this.metrics.requests.total++;
    if (success) {
      this.metrics.requests.successful++;
    } else {
      this.metrics.requests.failed++;
    }

    this.metrics.requests.responseTimes.push(responseTime);
    if (this.metrics.requests.responseTimes.length > this.maxResponseTimeHistory) {
      this.metrics.requests.responseTimes.shift();
    }

    // Calculate average response time
    const total = this.metrics.requests.responseTimes.reduce((a, b) => a + b, 0);
    this.metrics.requests.averageResponseTime = total / this.metrics.requests.responseTimes.length;
  }

  recordDatabaseQuery(queryTime, query = '') {
    this.metrics.database.queries++;
    
    if (queryTime > this.slowQueryThreshold) {
      this.metrics.database.slowQueries++;
      console.warn(`[SLOW QUERY] ${queryTime}ms: ${query}`);
    }

    this.metrics.database.queryTimes.push(queryTime);
    if (this.metrics.database.queryTimes.length > this.maxQueryTimeHistory) {
      this.metrics.database.queryTimes.shift();
    }

    // Calculate average query time
    const total = this.metrics.database.queryTimes.reduce((a, b) => a + b, 0);
    this.metrics.database.averageQueryTime = total / this.metrics.database.queryTimes.length;
  }

  recordCacheHit() {
    this.metrics.cache.hits++;
  }

  recordCacheMiss() {
    this.metrics.cache.misses++;
  }

  recordCacheEviction() {
    this.metrics.cache.evictions++;
  }

  updateSSEMetrics(activeConnections, totalConnections, messagesSent, deadConnections) {
    this.metrics.sse.activeConnections = activeConnections;
    this.metrics.sse.totalConnections = totalConnections;
    this.metrics.sse.messagesSent = messagesSent;
    this.metrics.sse.deadConnections = deadConnections;
  }

  updateGameMetrics(activeRounds, totalPlayers, averagePotSize, gamesCompleted) {
    this.metrics.game.activeRounds = activeRounds;
    this.metrics.game.totalPlayers = totalPlayers;
    this.metrics.game.averagePotSize = averagePotSize;
    this.metrics.game.gamesCompleted = gamesCompleted;
  }

  getMetrics() {
    const uptime = Date.now() - this.startTime;
    return {
      ...this.metrics,
      uptime: uptime,
      uptimeFormatted: this.formatUptime(uptime),
      timestamp: new Date().toISOString()
    };
  }

  getHealthStatus() {
    const memUsage = process.memoryUsage();
    const heapUsagePercent = (memUsage.heapUsed / memUsage.heapTotal) * 100;
    
    const health = {
      status: 'healthy',
      issues: [],
      recommendations: []
    };

    // Check memory usage
    if (heapUsagePercent > 80) {
      health.status = 'warning';
      health.issues.push('High memory usage');
      health.recommendations.push('Consider increasing heap size or optimizing memory usage');
    }

    // Check response times
    if (this.metrics.requests.averageResponseTime > 500) {
      health.status = 'warning';
      health.issues.push('Slow response times');
      health.recommendations.push('Check database queries and consider caching');
    }

    // Check cache hit rate
    if (this.metrics.cache.hitRate < 70 && this.metrics.cache.hits + this.metrics.cache.misses > 100) {
      health.status = 'warning';
      health.issues.push('Low cache hit rate');
      health.recommendations.push('Review cache configuration and TTL settings');
    }

    // Check error rate
    const errorRate = this.metrics.requests.total > 0 ? 
      (this.metrics.requests.failed / this.metrics.requests.total) * 100 : 0;
    
    if (errorRate > 5) {
      health.status = 'critical';
      health.issues.push('High error rate');
      health.recommendations.push('Investigate error logs and fix underlying issues');
    }

    return health;
  }

  formatUptime(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d ${hours % 24}h ${minutes % 60}m`;
    if (hours > 0) return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  }

  logPerformanceSummary() {
    const metrics = this.getMetrics();
    const health = this.getHealthStatus();
    
    console.log('\n=== PERFORMANCE SUMMARY ===');
    console.log(`Uptime: ${metrics.uptimeFormatted}`);
    console.log(`Status: ${health.status.toUpperCase()}`);
    
    if (health.issues.length > 0) {
      console.log('Issues:', health.issues.join(', '));
      console.log('Recommendations:', health.recommendations.join(', '));
    }
    
    console.log(`Requests: ${metrics.requests.total} (${metrics.requests.successful} success, ${metrics.requests.failed} failed)`);
    console.log(`Avg Response Time: ${metrics.requests.averageResponseTime.toFixed(2)}ms`);
    console.log(`DB Queries: ${metrics.database.queries} (${metrics.database.slowQueries} slow)`);
    console.log(`Cache Hit Rate: ${metrics.cache.hitRate.toFixed(1)}%`);
    console.log(`Memory: ${(metrics.memory.heapUsed / 1024 / 1024).toFixed(2)}MB / ${(metrics.memory.heapTotal / 1024 / 1024).toFixed(2)}MB`);
    console.log(`SSE Connections: ${metrics.sse.activeConnections} active`);
    console.log('===========================\n');
  }

  cleanupOldMetrics() {
    // Keep only recent response times
    if (this.metrics.requests.responseTimes.length > this.maxResponseTimeHistory) {
      this.metrics.requests.responseTimes = this.metrics.requests.responseTimes.slice(-this.maxResponseTimeHistory);
    }

    // Keep only recent query times
    if (this.metrics.database.queryTimes.length > this.maxQueryTimeHistory) {
      this.metrics.database.queryTimes = this.metrics.database.queryTimes.slice(-this.maxQueryTimeHistory);
    }
  }

  // Performance alerting
  checkAlerts() {
    const alerts = [];
    const memUsage = process.memoryUsage();
    const heapUsagePercent = (memUsage.heapUsed / memUsage.heapTotal) * 100;

    if (heapUsagePercent > 90) {
      alerts.push({
        level: 'critical',
        message: 'Memory usage critical',
        value: `${heapUsagePercent.toFixed(1)}%`,
        action: 'Restart service or increase memory'
      });
    }

    if (this.metrics.requests.averageResponseTime > 1000) {
      alerts.push({
        level: 'warning',
        message: 'Response times very slow',
        value: `${this.metrics.requests.averageResponseTime.toFixed(2)}ms`,
        action: 'Check database and optimize queries'
      });
    }

    if (this.metrics.cache.hitRate < 50 && this.metrics.cache.hits + this.metrics.cache.misses > 100) {
      alerts.push({
        level: 'warning',
        message: 'Cache hit rate very low',
        value: `${this.metrics.cache.hitRate.toFixed(1)}%`,
        action: 'Review cache configuration'
      });
    }

    return alerts;
  }
}

// Middleware for Express to track requests
export function performanceMiddleware(monitor) {
  return (req, res, next) => {
    const startTime = Date.now();
    
    res.on('finish', () => {
      const responseTime = Date.now() - startTime;
      const success = res.statusCode < 400;
      monitor.recordRequest(responseTime, success);
    });
    
    next();
  };
}

// Database query wrapper to track queries
export function trackDatabaseQuery(monitor) {
  return (queryFn) => {
    return async (...args) => {
      const startTime = Date.now();
      try {
        const result = await queryFn(...args);
        const queryTime = Date.now() - startTime;
        monitor.recordDatabaseQuery(queryTime, queryFn.name || 'unknown');
        return result;
      } catch (error) {
        const queryTime = Date.now() - startTime;
        monitor.recordDatabaseQuery(queryTime, `ERROR: ${queryFn.name || 'unknown'}`);
        throw error;
      }
    };
  };
}

export default PerformanceMonitor;