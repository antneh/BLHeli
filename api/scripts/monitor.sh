#!/bin/bash

# Bingo API Performance Monitoring Script
set -e

# Configuration
CONTAINER_NAME="bingo-api-container"
LOG_FILE="./logs/performance.log"
ALERT_THRESHOLD_CPU=80
ALERT_THRESHOLD_MEMORY=80
ALERT_THRESHOLD_RESPONSE_TIME=1000
CHECK_INTERVAL=30

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Logging functions
log_info() {
    echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')] [INFO]${NC} $1" | tee -a "$LOG_FILE"
}

log_warn() {
    echo -e "${YELLOW}[$(date '+%Y-%m-%d %H:%M:%S')] [WARN]${NC} $1" | tee -a "$LOG_FILE"
}

log_error() {
    echo -e "${RED}[$(date '+%Y-%m-%d %H:%M:%S')] [ERROR]${NC} $1" | tee -a "$LOG_FILE"
}

log_metric() {
    echo -e "${BLUE}[$(date '+%Y-%m-%d %H:%M:%S')] [METRIC]${NC} $1" | tee -a "$LOG_FILE"
}

# Check if container is running
check_container() {
    if ! docker ps | grep -q "$CONTAINER_NAME"; then
        log_error "Container $CONTAINER_NAME is not running"
        return 1
    fi
    return 0
}

# Get container stats
get_container_stats() {
    local stats=$(docker stats "$CONTAINER_NAME" --no-stream --format "table {{.CPUPerc}}\t{{.MemPerc}}\t{{.MemUsage}}")
    echo "$stats" | tail -n 1
}

# Get API health metrics
get_api_health() {
    local response=$(curl -s -w "%{http_code}:%{time_total}" http://localhost:3000/api/health 2>/dev/null)
    local http_code=$(echo "$response" | cut -d':' -f2)
    local response_time=$(echo "$response" | cut -d':' -f3)
    local body=$(echo "$response" | cut -d':' -f1)
    
    echo "$http_code:$response_time:$body"
}

# Parse performance metrics from API
get_performance_metrics() {
    local health_response=$(curl -s http://localhost:3000/api/health 2>/dev/null)
    
    if [ $? -eq 0 ] && [ -n "$health_response" ]; then
        echo "$health_response" | jq -r '.cacheStats // empty'
    else
        echo ""
    fi
}

# Monitor system resources
monitor_resources() {
    log_info "Starting resource monitoring..."
    
    while true; do
        if check_container; then
            # Get container stats
            local stats=$(get_container_stats)
            local cpu_percent=$(echo "$stats" | awk '{print $1}' | sed 's/%//')
            local mem_percent=$(echo "$stats" | awk '{print $2}' | sed 's/%//')
            local mem_usage=$(echo "$stats" | awk '{print $3}')
            
            # Get API health
            local api_health=$(get_api_health)
            local http_code=$(echo "$api_health" | cut -d':' -f1)
            local response_time_ms=$(echo "$api_health" | cut -d':' -f2 | awk '{print int($1*1000)}')
            
            # Log metrics
            log_metric "CPU: ${cpu_percent}%, Memory: ${mem_percent}% ($mem_usage), Response Time: ${response_time_ms}ms"
            
            # Check thresholds and alert
            if (( $(echo "$cpu_percent > $ALERT_THRESHOLD_CPU" | bc -l) )); then
                log_warn "HIGH CPU USAGE: ${cpu_percent}% (threshold: ${ALERT_THRESHOLD_CPU}%)"
            fi
            
            if (( $(echo "$mem_percent > $ALERT_THRESHOLD_MEMORY" | bc -l) )); then
                log_warn "HIGH MEMORY USAGE: ${mem_percent}% (threshold: ${ALERT_THRESHOLD_MEMORY}%)"
            fi
            
            if [ "$response_time_ms" -gt "$ALERT_THRESHOLD_RESPONSE_TIME" ]; then
                log_warn "SLOW RESPONSE TIME: ${response_time_ms}ms (threshold: ${ALERT_THRESHOLD_RESPONSE_TIME}ms)"
            fi
            
            if [ "$http_code" != "200" ]; then
                log_error "API HEALTH CHECK FAILED: HTTP $http_code"
            fi
            
            # Get detailed performance metrics
            local perf_metrics=$(get_performance_metrics)
            if [ -n "$perf_metrics" ]; then
                log_metric "Cache Stats: $perf_metrics"
            fi
            
        else
            log_error "Container monitoring failed - container not running"
        fi
        
        sleep "$CHECK_INTERVAL"
    done
}

# Generate performance report
generate_report() {
    log_info "Generating performance report..."
    
    local report_file="./logs/performance_report_$(date +%Y%m%d_%H%M%S).txt"
    
    {
        echo "Bingo API Performance Report"
        echo "Generated: $(date)"
        echo "================================="
        echo ""
        
        echo "Container Status:"
        docker ps | grep "$CONTAINER_NAME" || echo "Container not running"
        echo ""
        
        echo "Current Resource Usage:"
        if check_container; then
            get_container_stats
        else
            echo "Cannot get stats - container not running"
        fi
        echo ""
        
        echo "API Health Check:"
        local health=$(get_api_health)
        echo "HTTP Code: $(echo "$health" | cut -d':' -f1)"
        echo "Response Time: $(echo "$health" | cut -d':' -f2)s"
        echo ""
        
        echo "Performance Metrics (Last 24 hours):"
        tail -n 2880 "$LOG_FILE" | grep "METRIC" | tail -n 20
        echo ""
        
        echo "Alerts (Last 24 hours):"
        tail -n 2880 "$LOG_FILE" | grep -E "(WARN|ERROR)" | tail -n 10
        echo ""
        
        echo "Docker Container Logs (Last 50 lines):"
        docker logs --tail 50 "$CONTAINER_NAME" 2>&1
        
    } > "$report_file"
    
    log_info "Performance report generated: $report_file"
}

# Real-time dashboard
show_dashboard() {
    while true; do
        clear
        echo "🎯 Bingo API Performance Dashboard"
        echo "=================================="
        echo "Last updated: $(date)"
        echo ""
        
        if check_container; then
            local stats=$(get_container_stats)
            local cpu_percent=$(echo "$stats" | awk '{print $1}')
            local mem_percent=$(echo "$stats" | awk '{print $2}')
            local mem_usage=$(echo "$stats" | awk '{print $3}')
            
            echo "📊 Resource Usage:"
            echo "  CPU: $cpu_percent"
            echo "  Memory: $mem_percent ($mem_usage)"
            
            local api_health=$(get_api_health)
            local http_code=$(echo "$api_health" | cut -d':' -f1)
            local response_time=$(echo "$api_health" | cut -d':' -f2)
            
            echo ""
            echo "🌐 API Health:"
            echo "  Status: HTTP $http_code"
            echo "  Response Time: ${response_time}s"
            
            # Show cache stats if available
            local perf_metrics=$(get_performance_metrics)
            if [ -n "$perf_metrics" ]; then
                echo ""
                echo "💾 Cache Performance:"
                echo "$perf_metrics" | jq -r 'to_entries[] | "  \(.key): \(.value.size)/\(.value.maxSize)"' 2>/dev/null || echo "  Cache data unavailable"
            fi
            
            echo ""
            echo "📈 Recent Alerts:"
            tail -n 5 "$LOG_FILE" | grep -E "(WARN|ERROR)" | tail -n 3 || echo "  No recent alerts"
            
        else
            echo "❌ Container not running"
        fi
        
        echo ""
        echo "Press Ctrl+C to exit"
        sleep 5
    done
}

# Load test runner
run_load_test() {
    log_info "Running load test..."
    
    if ! command -v artillery &> /dev/null; then
        log_error "Artillery not installed. Install with: npm install -g artillery"
        return 1
    fi
    
    local test_results="./logs/load_test_$(date +%Y%m%d_%H%M%S).json"
    
    artillery run load-test.yml --output "$test_results"
    
    if [ $? -eq 0 ]; then
        log_info "Load test completed successfully. Results: $test_results"
        
        # Generate HTML report if possible
        if artillery report "$test_results" --output "${test_results%.json}.html" 2>/dev/null; then
            log_info "HTML report generated: ${test_results%.json}.html"
        fi
    else
        log_error "Load test failed"
        return 1
    fi
}

# Cleanup old logs
cleanup_logs() {
    log_info "Cleaning up old logs..."
    
    # Keep logs from last 7 days
    find ./logs -name "*.log" -type f -mtime +7 -delete
    find ./logs -name "performance_report_*.txt" -type f -mtime +7 -delete
    find ./logs -name "load_test_*.json" -type f -mtime +7 -delete
    find ./logs -name "load_test_*.html" -type f -mtime +7 -delete
    
    # Rotate main log if it's too large (>100MB)
    if [ -f "$LOG_FILE" ] && [ $(stat -f%z "$LOG_FILE" 2>/dev/null || stat -c%s "$LOG_FILE" 2>/dev/null || echo 0) -gt 104857600 ]; then
        mv "$LOG_FILE" "${LOG_FILE}.$(date +%Y%m%d_%H%M%S)"
        touch "$LOG_FILE"
        log_info "Log file rotated due to size"
    fi
    
    log_info "Log cleanup completed"
}

# Main function
main() {
    # Ensure logs directory exists
    mkdir -p ./logs
    
    case "${1:-monitor}" in
        "monitor")
            monitor_resources
            ;;
        "dashboard")
            show_dashboard
            ;;
        "report")
            generate_report
            ;;
        "test")
            run_load_test
            ;;
        "cleanup")
            cleanup_logs
            ;;
        *)
            echo "Usage: $0 {monitor|dashboard|report|test|cleanup}"
            echo ""
            echo "Commands:"
            echo "  monitor   - Start continuous monitoring (default)"
            echo "  dashboard - Show real-time dashboard"
            echo "  report    - Generate performance report"
            echo "  test      - Run load test"
            echo "  cleanup   - Clean up old log files"
            exit 1
            ;;
    esac
}

# Handle Ctrl+C gracefully
trap 'echo -e "\n${YELLOW}Monitoring stopped${NC}"; exit 0' INT

main "$@"