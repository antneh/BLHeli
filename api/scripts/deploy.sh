#!/bin/bash

# Bingo API Optimized Deployment Script
set -e

echo "🚀 Starting Bingo API Optimized Deployment..."

# Configuration
DOCKER_IMAGE="bingo-api-optimized"
CONTAINER_NAME="bingo-api-container"
BACKUP_DIR="./backups"
LOG_DIR="./logs"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Functions
log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check prerequisites
check_prerequisites() {
    log_info "Checking prerequisites..."
    
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed"
        exit 1
    fi
    
    if ! command -v docker-compose &> /dev/null; then
        log_error "Docker Compose is not installed"
        exit 1
    fi
    
    if [ ! -f ".env" ]; then
        log_warn ".env file not found. Creating from .env.example..."
        cp .env.example .env
        log_warn "Please edit .env file with your configuration before continuing"
        exit 1
    fi
    
    log_info "Prerequisites check passed ✓"
}

# Create necessary directories
setup_directories() {
    log_info "Setting up directories..."
    
    mkdir -p $BACKUP_DIR
    mkdir -p $LOG_DIR
    mkdir -p ./data
    
    # Set proper permissions
    chmod 755 ./data
    chmod 755 $LOG_DIR
    
    log_info "Directories setup completed ✓"
}

# Backup existing data
backup_data() {
    if [ -d "./data" ] && [ "$(ls -A ./data)" ]; then
        log_info "Creating backup of existing data..."
        
        TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
        BACKUP_FILE="$BACKUP_DIR/data_backup_$TIMESTAMP.tar.gz"
        
        tar -czf "$BACKUP_FILE" ./data
        log_info "Backup created: $BACKUP_FILE ✓"
    else
        log_info "No existing data to backup"
    fi
}

# Build optimized Docker image
build_image() {
    log_info "Building optimized Docker image..."
    
    # Build with performance optimizations
    docker build \
        --target production \
        --build-arg NODE_ENV=production \
        --build-arg NODE_OPTIONS="--max-old-space-size=256 --optimize-for-size" \
        -t $DOCKER_IMAGE .
    
    log_info "Docker image built successfully ✓"
}

# Deploy with Docker Compose
deploy() {
    log_info "Deploying with Docker Compose..."
    
    # Stop existing containers gracefully
    if docker-compose ps | grep -q "Up"; then
        log_info "Stopping existing containers..."
        docker-compose down --timeout 30
    fi
    
    # Start services
    docker-compose up -d --remove-orphans
    
    log_info "Services started ✓"
}

# Health check
health_check() {
    log_info "Performing health check..."
    
    local max_attempts=30
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        if curl -f http://localhost:3000/api/health > /dev/null 2>&1; then
            log_info "Health check passed ✓"
            return 0
        fi
        
        log_warn "Health check attempt $attempt/$max_attempts failed, retrying in 5s..."
        sleep 5
        ((attempt++))
    done
    
    log_error "Health check failed after $max_attempts attempts"
    return 1
}

# Performance test
performance_test() {
    log_info "Running performance test..."
    
    if command -v artillery &> /dev/null; then
        artillery run load-test.yml --output performance-results.json
        log_info "Performance test completed ✓"
    else
        log_warn "Artillery not installed, skipping performance test"
        log_info "Install with: npm install -g artillery"
    fi
}

# Show deployment status
show_status() {
    log_info "Deployment Status:"
    echo "===================="
    
    docker-compose ps
    
    echo ""
    log_info "Service URLs:"
    echo "- API Health: http://localhost:3000/api/health"
    echo "- Admin Panel: http://localhost:3000/admin/withdrawals"
    echo "- Nginx (if enabled): http://localhost:80"
    
    echo ""
    log_info "Logs:"
    echo "- View logs: docker-compose logs -f bingo-api"
    echo "- Performance logs: tail -f $LOG_DIR/performance.log"
}

# Cleanup old images
cleanup() {
    log_info "Cleaning up old Docker images..."
    
    # Remove dangling images
    docker image prune -f
    
    # Remove old versions of our image (keep last 3)
    docker images $DOCKER_IMAGE --format "table {{.ID}}\t{{.CreatedAt}}" | \
        tail -n +4 | \
        awk '{print $1}' | \
        xargs -r docker rmi
    
    log_info "Cleanup completed ✓"
}

# Main deployment flow
main() {
    log_info "Starting Bingo API Optimized Deployment"
    echo "========================================"
    
    check_prerequisites
    setup_directories
    backup_data
    build_image
    deploy
    
    if health_check; then
        show_status
        
        # Optional performance test
        read -p "Run performance test? (y/N): " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            performance_test
        fi
        
        cleanup
        
        log_info "🎉 Deployment completed successfully!"
        log_info "Your optimized Bingo API is now running with enhanced performance"
    else
        log_error "Deployment failed - health check unsuccessful"
        log_info "Check logs with: docker-compose logs bingo-api"
        exit 1
    fi
}

# Handle script arguments
case "${1:-deploy}" in
    "deploy")
        main
        ;;
    "health")
        health_check
        ;;
    "test")
        performance_test
        ;;
    "status")
        show_status
        ;;
    "backup")
        backup_data
        ;;
    "cleanup")
        cleanup
        ;;
    "logs")
        docker-compose logs -f bingo-api
        ;;
    *)
        echo "Usage: $0 {deploy|health|test|status|backup|cleanup|logs}"
        echo ""
        echo "Commands:"
        echo "  deploy  - Full deployment (default)"
        echo "  health  - Run health check only"
        echo "  test    - Run performance test only"
        echo "  status  - Show deployment status"
        echo "  backup  - Create data backup only"
        echo "  cleanup - Clean up old Docker images"
        echo "  logs    - Show live logs"
        exit 1
        ;;
esac