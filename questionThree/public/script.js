// script.js - OEE Dashboard JavaScript
class OEEDashboard {
    constructor() {
        this.data = null;
        this.allDailyData = [];
        this.filteredData = [];
        this.currentFilter = 'all';
        
        // DOM elements
        this.elements = {
            loading: document.getElementById('loading'),
            error: document.getElementById('error'),
            dashboard: document.getElementById('dashboard'),
            errorMessage: document.getElementById('error-message'),
            equipmentFilter: document.getElementById('equipment-filter'),
            dailyTableBody: document.getElementById('daily-table-body'),
            tableInfoText: document.getElementById('table-info-text')
        };
        
        this.init();
    }
    
    async init() {
        await this.loadData();
        this.setupEventListeners();
    }
    
    showLoading() {
        this.elements.loading.style.display = 'block';
        this.elements.error.style.display = 'none';
        this.elements.dashboard.style.display = 'none';
    }
    
    showError(message) {
        this.elements.loading.style.display = 'none';
        this.elements.error.style.display = 'block';
        this.elements.dashboard.style.display = 'none';
        this.elements.errorMessage.textContent = message;
    }
    
    showDashboard() {
        this.elements.loading.style.display = 'none';
        this.elements.error.style.display = 'none';
        this.elements.dashboard.style.display = 'block';
    }
    
    async loadData() {
        try {
            this.showLoading();
            
            // Fetch complete OEE data
            const response = await fetch('/api/oee/complete');
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const result = await response.json();
            
            if (!result.success) {
                throw new Error(result.error || 'Failed to load data');
            }
            
            this.data = result.data;
            this.processData();
            this.renderDashboard();
            this.showDashboard();
            
        } catch (error) {
            console.error('Error loading data:', error);
            this.showError(`Failed to load OEE data: ${error.message}`);
        }
    }
    
    processData() {
        // Extract daily data from all equipment
        this.allDailyData = [];
        
        if (this.data && this.data.equipment_results) {
            this.data.equipment_results.forEach(equipment => {
                if (equipment.daily_results) {
                    equipment.daily_results.forEach(day => {
                        // Only include days with production data
                        if (day.oee !== null) {
                            this.allDailyData.push({
                                equipment_id: equipment.equipment_id,
                                date: day.date,
                                availability: day.availability,
                                performance: day.performance,
                                quality: day.quality,
                                oee: day.oee,
                                category: day.category
                            });
                        }
                    });
                }
            });
        }
        
        // Sort by equipment, then by date
        this.allDailyData.sort((a, b) => {
            if (a.equipment_id !== b.equipment_id) {
                return a.equipment_id - b.equipment_id;
            }
            return new Date(a.date) - new Date(b.date);
        });
        
        this.filteredData = [...this.allDailyData];
    }
    
    renderDashboard() {
        this.renderDataSummary();
        this.renderOverallSummary();
        this.renderEquipmentFilter();
        this.renderDailyTable();
        this.renderPerformanceMetrics();
    }
    
    renderDataSummary() {
        // Calculate summary from performance metrics and data
        const statusRecords = this.data.performance_metrics?.records_processed?.status || 0;
        const productionRecords = this.data.performance_metrics?.records_processed?.production || 0;
        const equipmentCount = this.data.summary?.total_equipment || 0;
        const totalDays = this.data.summary?.total_days || 0;
        
        // Extract date range
        const dateRange = this.data.date_range || '';
        const dateRangeFormatted = dateRange.replace(' to ', ' → ');
        
        document.getElementById('status-records').textContent = statusRecords.toLocaleString();
        document.getElementById('production-records').textContent = productionRecords.toLocaleString();
        document.getElementById('equipment-count').textContent = equipmentCount;
        document.getElementById('date-range').textContent = dateRangeFormatted;
        document.getElementById('total-days').textContent = `${totalDays} days`;
    }
    
    renderOverallSummary() {
        const overall = this.data.overall_average;
        
        document.getElementById('overall-availability').textContent = this.formatPercentage(overall.availability);
        document.getElementById('overall-performance').textContent = this.formatPercentage(overall.performance);
        document.getElementById('overall-quality').textContent = this.formatPercentage(overall.quality);
        document.getElementById('overall-oee').textContent = this.formatPercentage(overall.oee);
        
        const categoryElement = document.getElementById('overall-category');
        categoryElement.textContent = overall.category;
        categoryElement.className = `category-badge ${this.getCategoryClass(overall.category)}`;
    }
    
    renderEquipmentFilter() {
        const filter = this.elements.equipmentFilter;
        
        // Get unique equipment IDs
        const equipmentIds = [...new Set(this.allDailyData.map(d => d.equipment_id))].sort((a, b) => a - b);
        
        // Clear existing options (except "All Equipment")
        while (filter.children.length > 1) {
            filter.removeChild(filter.lastChild);
        }
        
        // Add equipment options
        equipmentIds.forEach(id => {
            const option = document.createElement('option');
            option.value = id;
            option.textContent = `Equipment ${id}`;
            filter.appendChild(option);
        });
    }
    
    renderDailyTable() {
        const tbody = this.elements.dailyTableBody;
        tbody.innerHTML = '';
        
        if (this.filteredData.length === 0) {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td colspan="7" style="text-align: center; padding: 2rem; color: #666;">
                    No data available for the selected filter
                </td>
            `;
            tbody.appendChild(row);
            return;
        }
        
        this.filteredData.forEach(item => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><strong>Equipment ${item.equipment_id}</strong></td>
                <td>${this.formatDate(item.date)}</td>
                <td>${this.formatPercentage(item.availability)}</td>
                <td>${this.formatPercentage(item.performance)}</td>
                <td>${this.formatPercentage(item.quality)}</td>
                <td><strong>${this.formatPercentage(item.oee)}</strong></td>
                <td><span class="category-badge ${this.getCategoryClass(item.category)}">${item.category}</span></td>
            `;
            tbody.appendChild(row);
        });
        
        this.updateTableInfo();
    }
    
    renderPerformanceMetrics() {
        const metrics = this.data.performance_metrics;
        
        document.getElementById('calc-time').textContent = `${metrics.calculation_time_ms} ms`;
        document.getElementById('data-points').textContent = metrics.data_points_processed.toLocaleString();
        
        // Calculate production coverage
        const totalEquipmentDays = this.data.summary.total_equipment * this.data.summary.total_days;
        const productionDays = this.data.equipment_results.reduce((sum, eq) => {
            return sum + (eq.summary?.production_days || 0);
        }, 0);
        const coverage = totalEquipmentDays > 0 ? (productionDays / totalEquipmentDays * 100) : 0;
        
        document.getElementById('production-coverage').textContent = `${coverage.toFixed(1)}%`;
    }
    
    setupEventListeners() {
        // Equipment filter change
        this.elements.equipmentFilter.addEventListener('change', (e) => {
            this.currentFilter = e.target.value;
            this.applyFilter();
        });
        
        // Retry button (in error state)
        window.loadData = () => this.loadData();
    }
    
    applyFilter() {
        if (this.currentFilter === 'all') {
            this.filteredData = [...this.allDailyData];
        } else {
            const equipmentId = parseInt(this.currentFilter);
            this.filteredData = this.allDailyData.filter(item => item.equipment_id === equipmentId);
        }
        
        this.renderDailyTable();
    }
    
    updateTableInfo() {
        const total = this.allDailyData.length;
        const filtered = this.filteredData.length;
        
        let infoText;
        if (this.currentFilter === 'all') {
            infoText = `Showing all ${total} records across ${this.getUniqueEquipmentCount()} equipment`;
        } else {
            const equipmentId = this.currentFilter;
            infoText = `Showing ${filtered} records for Equipment ${equipmentId}`;
        }
        
        this.elements.tableInfoText.textContent = infoText;
    }
    
    getUniqueEquipmentCount() {
        return new Set(this.allDailyData.map(d => d.equipment_id)).size;
    }
    
    formatPercentage(value) {
        if (value === null || value === undefined) return '-';
        return `${(value * 100).toFixed(2)}%`;
    }
    
    formatDate(dateStr) {
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
    }
    
    getCategoryClass(category) {
        if (!category) return '';
        return `category-${category.toLowerCase()}`;
    }
}

// Utility functions for error handling
function handleNetworkError(error) {
    console.error('Network error:', error);
    
    if (error.name === 'TypeError' && error.message.includes('fetch')) {
        return 'Cannot connect to server. Please ensure the API server is running.';
    }
    
    return error.message || 'An unexpected error occurred';
}

// Initialize dashboard when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Initializing OEE Dashboard...');
    
    try {
        new OEEDashboard();
    } catch (error) {
        console.error('Failed to initialize dashboard:', error);
        
        // Fallback error display
        const loading = document.getElementById('loading');
        const error_div = document.getElementById('error');
        
        if (loading) loading.style.display = 'none';
        if (error_div) {
            error_div.style.display = 'block';
            const errorMessage = document.getElementById('error-message');
            if (errorMessage) {
                errorMessage.textContent = 'Failed to initialize dashboard';
            }
        }
    }
});

// Export for potential testing or external use
window.OEEDashboard = OEEDashboard;

// Add some global utility functions
window.refreshDashboard = () => {
    location.reload();
};

// Console helpers for debugging
console.log('📊 OEE Dashboard Script Loaded');
console.log('🔧 Available functions: window.OEEDashboard, window.refreshDashboard()');

// Service worker registration (for potential future caching)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        // Service worker can be added later for offline capability
        console.log('🔧 Service Worker support detected (not implemented yet)');
    });
}