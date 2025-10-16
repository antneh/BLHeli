// Performance Testing Script for Bingo 75 Backend
// Run with: node performance-test.js

import fetch from 'node-fetch';
import { performance } from 'perf_hooks';

class PerformanceTester {
  constructor(baseUrl = 'http://localhost:3000') {
    this.baseUrl = baseUrl;
    this.results = {
      requests: [],
      errors: [],
      summary: {}
    };
  }

  async runTest() {
    console.log('🚀 Starting Performance Tests for Bingo 75 Backend\n');
    
    const tests = [
      { name: 'Health Check', fn: () => this.testHealthCheck() },
      { name: 'State Endpoint', fn: () => this.testStateEndpoint() },
      { name: 'Stock Endpoint', fn: () => this.testStockEndpoint() },
      { name: 'History Endpoint', fn: () => this.testHistoryEndpoint() },
      { name: 'Leaderboard Endpoint', fn: () => this.testLeaderboardEndpoint() },
      { name: 'Concurrent Requests', fn: () => this.testConcurrentRequests() },
      { name: 'SSE Connection', fn: () => this.testSSEConnection() },
      { name: 'Memory Usage', fn: () => this.testMemoryUsage() }
    ];

    for (const test of tests) {
      try {
        console.log(`Running: ${test.name}`);
        await test.fn();
        console.log(`✅ ${test.name} completed\n`);
      } catch (error) {
        console.log(`❌ ${test.name} failed: ${error.message}\n`);
        this.results.errors.push({ test: test.name, error: error.message });
      }
    }

    this.generateReport();
  }

  async testHealthCheck() {
    const start = performance.now();
    const response = await fetch(`${this.baseUrl}/api/health`);
    const end = performance.now();
    
    const responseTime = end - start;
    const data = await response.json();
    
    this.results.requests.push({
      endpoint: '/api/health',
      method: 'GET',
      status: response.status,
      responseTime,
      dataSize: JSON.stringify(data).length
    });

    if (response.status !== 200) {
      throw new Error(`Health check failed with status ${response.status}`);
    }

    console.log(`  Response time: ${responseTime.toFixed(2)}ms`);
    console.log(`  Memory usage: ${(data.memory?.heapUsed / 1024 / 1024).toFixed(2)}MB`);
  }

  async testStateEndpoint() {
    const start = performance.now();
    const response = await fetch(`${this.baseUrl}/api/state`);
    const end = performance.now();
    
    const responseTime = end - start;
    const data = await response.json();
    
    this.results.requests.push({
      endpoint: '/api/state',
      method: 'GET',
      status: response.status,
      responseTime,
      dataSize: JSON.stringify(data).length
    });

    console.log(`  Response time: ${responseTime.toFixed(2)}ms`);
    console.log(`  Data size: ${(JSON.stringify(data).length / 1024).toFixed(2)}KB`);
  }

  async testStockEndpoint() {
    const start = performance.now();
    const response = await fetch(`${this.baseUrl}/api/sales/stock`);
    const end = performance.now();
    
    const responseTime = end - start;
    const data = await response.json();
    
    this.results.requests.push({
      endpoint: '/api/sales/stock',
      method: 'GET',
      status: response.status,
      responseTime,
      dataSize: JSON.stringify(data).length
    });

    console.log(`  Response time: ${responseTime.toFixed(2)}ms`);
    console.log(`  Stock items: ${data.stock?.length || 0}`);
  }

  async testHistoryEndpoint() {
    const testTgId = '123456789'; // Test Telegram ID
    
    const start = performance.now();
    const response = await fetch(`${this.baseUrl}/api/history?tg=${testTgId}`);
    const end = performance.now();
    
    const responseTime = end - start;
    const data = await response.json();
    
    this.results.requests.push({
      endpoint: '/api/history',
      method: 'GET',
      status: response.status,
      responseTime,
      dataSize: JSON.stringify(data).length
    });

    console.log(`  Response time: ${responseTime.toFixed(2)}ms`);
    console.log(`  History items: ${data.list?.length || 0}`);
  }

  async testLeaderboardEndpoint() {
    const start = performance.now();
    const response = await fetch(`${this.baseUrl}/api/leaderboard`);
    const end = performance.now();
    
    const responseTime = end - start;
    const data = await response.json();
    
    this.results.requests.push({
      endpoint: '/api/leaderboard',
      method: 'GET',
      status: response.status,
      responseTime,
      dataSize: JSON.stringify(data).length
    });

    console.log(`  Response time: ${responseTime.toFixed(2)}ms`);
    console.log(`  Leaderboard entries: ${data.leaderboard?.length || 0}`);
  }

  async testConcurrentRequests() {
    const concurrentRequests = 50;
    const requests = [];
    
    console.log(`  Testing ${concurrentRequests} concurrent requests...`);
    
    const start = performance.now();
    
    for (let i = 0; i < concurrentRequests; i++) {
      requests.push(
        fetch(`${this.baseUrl}/api/state`)
          .then(res => res.json())
          .then(data => ({ success: true, data }))
          .catch(error => ({ success: false, error: error.message }))
      );
    }
    
    const results = await Promise.all(requests);
    const end = performance.now();
    
    const totalTime = end - start;
    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    
    this.results.requests.push({
      endpoint: '/api/state (concurrent)',
      method: 'GET',
      status: successful > 0 ? 200 : 500,
      responseTime: totalTime,
      concurrent: concurrentRequests,
      successful,
      failed
    });

    console.log(`  Total time: ${totalTime.toFixed(2)}ms`);
    console.log(`  Successful: ${successful}/${concurrentRequests}`);
    console.log(`  Failed: ${failed}/${concurrentRequests}`);
    console.log(`  Requests/second: ${(concurrentRequests / (totalTime / 1000)).toFixed(2)}`);
  }

  async testSSEConnection() {
    return new Promise((resolve, reject) => {
      const start = performance.now();
      const eventSource = new EventSource(`${this.baseUrl}/api/sse`);
      
      let messageCount = 0;
      const maxMessages = 5;
      
      eventSource.onmessage = (event) => {
        messageCount++;
        console.log(`  Received SSE message ${messageCount}: ${event.type}`);
        
        if (messageCount >= maxMessages) {
          const end = performance.now();
          const responseTime = end - start;
          
          this.results.requests.push({
            endpoint: '/api/sse',
            method: 'GET',
            status: 200,
            responseTime,
            messagesReceived: messageCount
          });
          
          eventSource.close();
          resolve();
        }
      };
      
      eventSource.onerror = (error) => {
        console.log(`  SSE error: ${error}`);
        eventSource.close();
        reject(new Error('SSE connection failed'));
      };
      
      // Timeout after 10 seconds
      setTimeout(() => {
        eventSource.close();
        if (messageCount === 0) {
          reject(new Error('SSE connection timeout'));
        } else {
          resolve();
        }
      }, 10000);
    });
  }

  async testMemoryUsage() {
    const response = await fetch(`${this.baseUrl}/api/health`);
    const data = await response.json();
    
    const memory = data.memory || {};
    const heapUsed = memory.heapUsed || 0;
    const heapTotal = memory.heapTotal || 0;
    const external = memory.external || 0;
    const rss = memory.rss || 0;
    
    console.log(`  Heap Used: ${(heapUsed / 1024 / 1024).toFixed(2)}MB`);
    console.log(`  Heap Total: ${(heapTotal / 1024 / 1024).toFixed(2)}MB`);
    console.log(`  External: ${(external / 1024 / 1024).toFixed(2)}MB`);
    console.log(`  RSS: ${(rss / 1024 / 1024).toFixed(2)}MB`);
    
    // Check for memory leaks
    const heapUsagePercent = (heapUsed / heapTotal) * 100;
    if (heapUsagePercent > 80) {
      console.log(`  ⚠️  High memory usage: ${heapUsagePercent.toFixed(1)}%`);
    }
    
    this.results.requests.push({
      endpoint: 'memory-usage',
      method: 'GET',
      status: 200,
      responseTime: 0,
      memory: {
        heapUsed,
        heapTotal,
        external,
        rss,
        heapUsagePercent
      }
    });
  }

  generateReport() {
    console.log('\n📊 PERFORMANCE TEST REPORT');
    console.log('==========================\n');
    
    // Calculate summary statistics
    const successfulRequests = this.results.requests.filter(r => r.status < 400);
    const responseTimes = successfulRequests.map(r => r.responseTime);
    
    if (responseTimes.length > 0) {
      const avgResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
      const minResponseTime = Math.min(...responseTimes);
      const maxResponseTime = Math.max(...responseTimes);
      
      // Calculate percentiles
      const sortedTimes = responseTimes.sort((a, b) => a - b);
      const p50 = sortedTimes[Math.floor(sortedTimes.length * 0.5)];
      const p95 = sortedTimes[Math.floor(sortedTimes.length * 0.95)];
      const p99 = sortedTimes[Math.floor(sortedTimes.length * 0.99)];
      
      this.results.summary = {
        totalRequests: this.results.requests.length,
        successfulRequests: successfulRequests.length,
        failedRequests: this.results.requests.length - successfulRequests.length,
        avgResponseTime,
        minResponseTime,
        maxResponseTime,
        p50ResponseTime: p50,
        p95ResponseTime: p95,
        p99ResponseTime: p99,
        errors: this.results.errors.length
      };
      
      console.log('Response Time Statistics:');
      console.log(`  Average: ${avgResponseTime.toFixed(2)}ms`);
      console.log(`  Minimum: ${minResponseTime.toFixed(2)}ms`);
      console.log(`  Maximum: ${maxResponseTime.toFixed(2)}ms`);
      console.log(`  P50: ${p50.toFixed(2)}ms`);
      console.log(`  P95: ${p95.toFixed(2)}ms`);
      console.log(`  P99: ${p99.toFixed(2)}ms\n`);
    }
    
    console.log('Request Summary:');
    console.log(`  Total Requests: ${this.results.summary.totalRequests}`);
    console.log(`  Successful: ${this.results.summary.successfulRequests}`);
    console.log(`  Failed: ${this.results.summary.failedRequests}`);
    console.log(`  Errors: ${this.results.summary.errors}\n`);
    
    // Performance recommendations
    console.log('Performance Recommendations:');
    
    if (this.results.summary.avgResponseTime > 500) {
      console.log('  ⚠️  Average response time is high (>500ms)');
      console.log('     - Consider implementing caching');
      console.log('     - Optimize database queries');
      console.log('     - Check for N+1 query problems');
    }
    
    if (this.results.summary.p95ResponseTime > 1000) {
      console.log('  ⚠️  P95 response time is very high (>1000ms)');
      console.log('     - Investigate slow endpoints');
      console.log('     - Consider database indexing');
      console.log('     - Review query performance');
    }
    
    if (this.results.summary.failedRequests > 0) {
      console.log('  ⚠️  Some requests failed');
      console.log('     - Check error logs');
      console.log('     - Verify endpoint availability');
      console.log('     - Review error handling');
    }
    
    // Check memory usage
    const memoryRequest = this.results.requests.find(r => r.endpoint === 'memory-usage');
    if (memoryRequest && memoryRequest.memory) {
      const heapUsagePercent = memoryRequest.memory.heapUsagePercent;
      if (heapUsagePercent > 80) {
        console.log('  ⚠️  High memory usage detected');
        console.log('     - Consider increasing heap size');
        console.log('     - Review memory leaks');
        console.log('     - Optimize object creation');
      }
    }
    
    console.log('\n✅ Performance test completed!');
    
    // Save results to file
    const fs = await import('fs');
    fs.writeFileSync('performance-test-results.json', JSON.stringify(this.results, null, 2));
    console.log('📄 Results saved to performance-test-results.json');
  }
}

// Run the performance test
const tester = new PerformanceTester();
tester.runTest().catch(console.error);