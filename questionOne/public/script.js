// Global variables
let timelineChart = null;
let equipmentChart = null;
let reasonChart = null;
let trendChart = null;
let currentData = null;
let timeline = null;

// Initialize app when DOM loaded
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

// Initialize application
async function initializeApp() {
    try {
        showToast('Initializing dashboard...', 'info');
        
        // Check API health
        await checkAPIHealth();
        
        // Setup event listeners
        setupEventListeners();
        
        // Initialize timeline
        initializeTimeline();
        
        showToast('Dashboard ready!', 'success');
        
    } catch (error) {
        console.error('Failed to initialize app:', error);
        showToast('Failed to initialize dashboard', 'error');
    }
}

// Check API health status
async function checkAPIHealth() {
    try {
        const response = await fetch('/api/health');
        const data = await response.json();
        
        if (data.status === 'healthy') {
            updateAPIStatus(true);
            return true;
        } else {
            updateAPIStatus(false);
            return false;
        }
    } catch (error) {
        console.error('API health check failed:', error);
        updateAPIStatus(false);
        return false;
    }
}

// Update API status indicator
function updateAPIStatus(isHealthy) {
    const statusDot = document.querySelector('.status-dot');
    const statusText = document.querySelector('.status-text');
    
    if (isHealthy) {
        statusDot.classList.add('healthy');
        statusText.textContent = 'API Connected';
    } else {
        statusDot.classList.remove('healthy');
        statusText.textContent = 'API Disconnected';
    }
}

// Setup event listeners
function setupEventListeners() {
    // Process button
    document.getElementById('processBtn').addEventListener('click', processDowntimeData);
    
    // Refresh button
    document.getElementById('refreshBtn').addEventListener('click', refreshData);
    
    // Export buttons
    document.getElementById('exportCsv').addEventListener('click', exportToCSV);
    document.getElementById('exportJson').addEventListener('click', exportToJSON);
    
    // Timeline controls
    document.getElementById('timelineZoomFit').addEventListener('click', fitTimelineView);
    
    // Export Image
    document.getElementById('exportTimelineBtn').addEventListener('click', showExportModal);

    // Modal close
    document.getElementById('modalClose').addEventListener('click', closeModal);
    
    // Tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => switchTab(e.target.dataset.tab));
    });
    
    // Filters
    document.getElementById('equipmentFilter').addEventListener('change', applyFilters);
    document.getElementById('dateFilter').addEventListener('change', applyFilters);
    
    // Close modal when clicking outside
    document.getElementById('detailsModal').addEventListener('click', (e) => {
        if (e.target.id === 'detailsModal') {
            closeModal();
        }
    });
}

// Process downtime data
async function processDowntimeData() {
    try {
        showLoading(true);
        showToast('Processing downtime data...', 'info');
        
        const response = await fetch('/api/downtime-aggregation', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            }
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.status === 'success') {
            currentData = data;
            
            // Update UI with data
            updateSummaryCards(data.summary);
            updateAggregationTable(data.results);
            
            // Build real timeline from JSON data
            await buildTimelineFromRealData(data);
            
            updateCharts(data.results);
            updateEquipmentFilter(data.results);
            updateDateFilter(); // Add date filter options
            
            // Update last update time
            document.getElementById('lastUpdate').textContent = 
                `Last updated: ${new Date().toLocaleString()}`;
            
            showToast('Data processed successfully!', 'success');
        } else {
            throw new Error(data.message || 'Processing failed');
        }
        
    } catch (error) {
        console.error('Error processing data:', error);
        showToast(`Error: ${error.message}`, 'error');
    } finally {
        showLoading(false);
    }
}

// Build timeline from real JSON data
async function buildTimelineFromRealData(processedData) {
    try {
        // Fetch raw JSON data directly
        const [statusResponse, manualResponse] = await Promise.all([
            fetch('/status.json'),
            fetch('/manual_status.json')
        ]);
        
        if (!statusResponse.ok || !manualResponse.ok) {
            throw new Error('Failed to load JSON files');
        }
        
        const statusData = await statusResponse.json();
        const manualData = await manualResponse.json();
        
        // Store raw data globally for filtering
        window.rawStatusData = statusData;
        window.rawManualData = manualData;
        
        // Process and update timeline with ALL data
        updateTimelineWithAllData(statusData, manualData, processedData);
        
    } catch (error) {
        console.error('Error building timeline from real data:', error);
        // Fallback to sample data
        updateTimeline(processedData.processing_details, processedData.results);
    }
}

// Update timeline with ALL real data (multi-date support)
function updateTimelineWithAllData(statusData, manualData, processedData) {
    if (!timeline) return;
    
    // Status colors
    const statusColors = {
        'RUNNING': '#27ae60',   // Green
        'IDLE': '#f39c12',      // Orange  
        'DOWN': '#e74c3c',      // Red
        'OFFLINE': '#95a5a6'    // Gray
    };
    
    const items = [];
    const groups = [];
    
    // Get ALL equipment from both sources
    const statusEquipment = [...new Set(statusData.map(r => r.equipment_id))];
    const manualEquipment = [...new Set(manualData.map(r => r.equipment_id))];
    const allEquipment = [...new Set([...statusEquipment, ...manualEquipment])].sort();
    
    // Get date range info
    const statusDates = [...new Set(statusData.map(item => item.start_time.split(' ')[0]))];
    const manualDates = [...new Set(manualData.map(item => item.start_time.split(' ')[0]))];
    const allDates = [...new Set([...statusDates, ...manualDates])].sort();
    
    console.log('=== TIMELINE DATA INFO ===');
    console.log('All equipment:', allEquipment);
    console.log('Date range:', allDates[0], 'to', allDates[allDates.length - 1]);
    console.log('Total dates:', allDates.length);
    console.log('Status data points:', statusData.length);
    console.log('Manual data points:', manualData.length);
    
    // Create groups with correct order: Status → Manual → Merged
    allEquipment.forEach(eq => {
        groups.push({
            id: `eq${eq}_status`,
            content: `Eq ${eq} - Status`,
            order: eq * 100 + 1
        });
        groups.push({
            id: `eq${eq}_manual`, 
            content: `Eq ${eq} - Manual`,
            order: eq * 100 + 2
        });
        groups.push({
            id: `eq${eq}_merged`,
            content: `Eq ${eq} - Merged`, 
            order: eq * 100 + 3
        });
    });
    
    // Sort groups by order
    groups.sort((a, b) => a.order - b.order);
    
    let itemId = 0;
    
    // Get current filter values
    const selectedEquipment = document.getElementById('equipmentFilter').value;
    const selectedDate = document.getElementById('dateFilter').value;
    
    // Process each equipment
    allEquipment.forEach(equipmentId => {
        
        // Apply equipment filter
        if (selectedEquipment !== 'all' && parseInt(selectedEquipment) !== equipmentId) {
            return;
        }
        
        console.log(`\nProcessing Equipment ${equipmentId}...`);
        
        // 1. STATUS TRACK - from status.json (continuous, no reason)
        let statusPeriods = statusData
            .filter(item => item.equipment_id === equipmentId)
            .sort((a, b) => new Date(parseTimeString(a.start_time)) - new Date(parseTimeString(b.start_time)));
        
        // Apply date filter if selected
        if (selectedDate) {
            const targetDate = selectedDate.replace(/-/g, '/').replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, '$1/$2/$3');
            statusPeriods = statusPeriods.filter(item => item.start_time.startsWith(targetDate));
        }
        
        console.log(`Equipment ${equipmentId} status periods:`, statusPeriods.length);
        
        statusPeriods.forEach(period => {
            items.push({
                id: itemId++,
                group: `eq${equipmentId}_status`,
                start: parseTimeString(period.start_time),
                end: parseTimeString(period.end_time),
                content: period.status,
                style: `background-color: ${statusColors[period.status]}; border-color: ${statusColors[period.status]}; color: white; font-weight: bold;`,
                title: `Eq ${equipmentId} - Status: ${period.status}\nPeriod: ${period.start_time} - ${period.end_time}\nSource: Original Status Data`,
                className: `status-${period.status.toLowerCase()}`
            });
        });
        
        // 2. MANUAL TRACK - from manual_status.json (sparse, has reason)
        let manualPeriods = manualData
            .filter(item => item.equipment_id === equipmentId)
            .sort((a, b) => new Date(parseTimeString(a.start_time)) - new Date(parseTimeString(b.start_time)));
        
        // Apply date filter if selected
        if (selectedDate) {
            const targetDate = selectedDate.replace(/-/g, '/').replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, '$1/$2/$3');
            manualPeriods = manualPeriods.filter(item => item.start_time.startsWith(targetDate));
        }
        
        console.log(`Equipment ${equipmentId} manual periods:`, manualPeriods.length);
        
        manualPeriods.forEach(period => {
            items.push({
                id: itemId++,
                group: `eq${equipmentId}_manual`,
                start: parseTimeString(period.start_time),
                end: parseTimeString(period.end_time),
                content: period.reason || period.status,
                style: `background-color: ${statusColors[period.status]}; border-color: ${statusColors[period.status]}; color: white; font-weight: bold; border-width: 3px;`,
                title: `Eq ${equipmentId} - Manual: ${period.reason || period.status}\nPeriod: ${period.start_time} - ${period.end_time}\nSource: Manual Override`,
                className: `manual-${period.status.toLowerCase()}`
            });
        });
        
        // 3. MERGED TRACK - apply manual priority over status
        const mergedPeriods = generateAdvancedMergedTimeline(statusPeriods, manualPeriods);
        
        console.log(`Equipment ${equipmentId} merged periods:`, mergedPeriods.length);
        
        mergedPeriods.forEach(period => {
            const isManualOverride = period.source === 'manual';
            const borderStyle = isManualOverride ? 'border: 3px solid #fff; box-shadow: inset 0 0 0 1px rgba(0,0,0,0.2);' : '';
            
            items.push({
                id: itemId++,
                group: `eq${equipmentId}_merged`,
                start: parseTimeString(period.start_time),
                end: parseTimeString(period.end_time),
                content: isManualOverride ? `${period.content} (M)` : period.content,
                style: `background-color: ${statusColors[period.status]}; border-color: ${statusColors[period.status]}; color: white; font-weight: bold; ${borderStyle}`,
                title: `Eq ${equipmentId} - Merged: ${period.content}\nPeriod: ${period.start_time} - ${period.end_time}\nSource: ${isManualOverride ? 'Manual Override' : 'Original Status'}`,
                className: `merged-${period.status.toLowerCase()} ${isManualOverride ? 'manual-override' : ''}`
            });
        });
    });
    
    console.log(`\nTotal timeline items created: ${items.length}`);
    console.log('Items per equipment:', allEquipment.map(eq => ({
        equipment: eq,
        count: items.filter(item => item.group.startsWith(`eq${eq}`)).length
    })));
    
    // Update timeline
    timeline.setData({ items, groups });
    
    // Set intelligent time window
    if (items.length > 0) {
        const allStartTimes = items.map(item => item.start);
        const allEndTimes = items.map(item => item.end);
        
        const earliestTime = new Date(Math.min(...allStartTimes));
        const latestTime = new Date(Math.max(...allEndTimes));
        
        // Add padding (10% of total range on each side)
        const totalRange = latestTime - earliestTime;
        const padding = totalRange * 0.1;
        
        const windowStart = new Date(earliestTime.getTime() - padding);
        const windowEnd = new Date(latestTime.getTime() + padding);
        
        timeline.setWindow(windowStart, windowEnd);
        
        console.log(`Timeline window: ${windowStart.toISOString()} to ${windowEnd.toISOString()}`);
    } else {
        // Fallback to default window
        const today = new Date();
        timeline.setWindow(today, new Date(today.getTime() + 24 * 3600000));
    }
}

// Advanced merged timeline generation with PROPER conflict resolution
function generateAdvancedMergedTimeline(statusPeriods, manualPeriods) {
    if (statusPeriods.length === 0 && manualPeriods.length === 0) {
        return [];
    }
    
    // Convert to timeline events dengan time parsing
    const events = [];
    
    // Add status events dengan priority 1 (lower)
    statusPeriods.forEach(period => {
        events.push({
            time: parseTimeString(period.start_time),
            type: 'start',
            source: 'status',
            priority: 1,
            data: {
                ...period,
                content: period.status,
                end_time: period.end_time
            }
        });
        events.push({
            time: parseTimeString(period.end_time),
            type: 'end',
            source: 'status',
            priority: 1,
            data: period
        });
    });
    
    // Add manual events dengan priority 2 (higher - wins conflicts)
    manualPeriods.forEach(period => {
        events.push({
            time: parseTimeString(period.start_time),
            type: 'start',
            source: 'manual',
            priority: 2,
            data: {
                ...period,
                content: period.reason || period.status,
                end_time: period.end_time
            }
        });
        events.push({
            time: parseTimeString(period.end_time),
            type: 'end',
            source: 'manual',
            priority: 2,
            data: period
        });
    });
    
    // Sort events by time, then by priority (manual first in case of ties)
    events.sort((a, b) => {
        if (a.time.getTime() !== b.time.getTime()) {
            return a.time - b.time;
        }
        // Same time: prioritize manual events (higher priority)
        return b.priority - a.priority;
    });
    
    console.log('Merge events for equipment:', events.length, 'events');
    
    // Process events to generate merged timeline
    const merged = [];
    const activeStates = new Map(); // source -> active period
    let lastTime = null;
    
    events.forEach((event, index) => {
        const currentTime = event.time;
        
        // Generate period from last event to current event
        if (lastTime && lastTime < currentTime) {
            // Determine active period (manual overrides status)
            const manualPeriod = activeStates.get('manual');
            const statusPeriod = activeStates.get('status');
            const activePeriod = manualPeriod || statusPeriod; // Manual has priority
            
            if (activePeriod) {
                merged.push({
                    start_time: formatDateTime(lastTime),
                    end_time: formatDateTime(currentTime),
                    status: activePeriod.status,
                    content: activePeriod.content,
                    source: activePeriod.source || (manualPeriod ? 'manual' : 'status')
                });
            }
        }
        
        // Update active states based on event
        if (event.type === 'start') {
            activeStates.set(event.source, event.data);
        } else if (event.type === 'end') {
            activeStates.delete(event.source);
        }
        
        lastTime = currentTime;
    });
    
    console.log('Generated merged periods:', merged.length);
    return merged;
}

// Parse time string to Date object
function parseTimeString(timeStr) {
    // Convert "2024/12/1 08:00:00" to Date
    const [datePart, timePart] = timeStr.split(' ');
    const [year, month, day] = datePart.split('/');
    const [hour, minute, second] = timePart.split(':');
    
    return new Date(
        parseInt(year),
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute),
        parseInt(second)
    );
}

// Format Date to time string
function formatDateTime(date) {
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString();
    const day = date.getDate().toString();
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const seconds = date.getSeconds().toString().padStart(2, '0');
    
    return `${year}/${month}/${day} ${hours}:${minutes}:${seconds}`;
}

// Update date filter with available dates
function updateDateFilter() {
    if (!window.rawStatusData || !window.rawManualData) return;
    
    const statusDates = [...new Set(window.rawStatusData.map(item => item.start_time.split(' ')[0]))];
    const manualDates = [...new Set(window.rawManualData.map(item => item.start_time.split(' ')[0]))];
    const allDates = [...new Set([...statusDates, ...manualDates])].sort();
    
    const dateFilter = document.getElementById('dateFilter');
    
    // Set min and max dates
    if (allDates.length > 0) {
        const firstDate = allDates[0].replace(/\//g, '-');
        const lastDate = allDates[allDates.length - 1].replace(/\//g, '-');
        
        dateFilter.min = firstDate;
        dateFilter.max = lastDate;
        dateFilter.value = ''; // Default to show all dates
    }
}

// Apply filters and refresh timeline
function applyFilters() {
    if (!window.rawStatusData || !window.rawManualData || !currentData) return;
    
    console.log('Applying filters...');
    updateTimelineWithAllData(window.rawStatusData, window.rawManualData, currentData);
}

// Update summary cards
function updateSummaryCards(summary) {
    document.getElementById('totalDowntime').textContent = 
        summary.downtime_summary.total_downtime_occurrences;
    
    document.getElementById('affectedEquipments').textContent = 
        new Set(currentData.results.map(r => r.equipment)).size;
    
    document.getElementById('timeSpan').textContent = 
        new Set(currentData.results.map(r => r.date)).size;
    
    document.getElementById('mergeConflicts').textContent = 
        summary.processing_summary.overlaps_detected_count;
}

// Update aggregation table
function updateAggregationTable(results) {
    const tbody = document.getElementById('aggregationTableBody');
    tbody.innerHTML = '';
    
    if (results.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="no-data">
                    <i class="fas fa-info-circle"></i>
                    No downtime data found
                </td>
            </tr>
        `;
        return;
    }
    
    results.forEach((item, index) => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>Equipment ${item.equipment}</td>
            <td>${item.date}</td>
            <td>${item.reason}</td>
            <td>
                <span class="occurrence-badge">${item.total_occurrence}</span>
            </td>
            <td>
                <span class="source-badge ${getSourceClass(item.periods)}">${getMainSource(item.periods)}</span>
            </td>
            <td>
                <button class="btn btn-sm" onclick="showPeriodDetails(${index})">
                    <i class="fas fa-eye"></i> Details
                </button>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// Get main source for display
function getMainSource(periods) {
    const sources = periods.map(p => p.source);
    const manualCount = sources.filter(s => s === 'manual').length;
    const statusCount = sources.filter(s => s === 'status').length;
    
    if (manualCount > statusCount) return 'Manual';
    if (statusCount > manualCount) return 'Status';
    return 'Mixed';
}

// Get CSS class for source
function getSourceClass(periods) {
    const source = getMainSource(periods);
    return source.toLowerCase();
}

// Initialize timeline chart
function initializeTimeline() {
    const container = document.getElementById('timelineVisualization');
    
    // Timeline options
    const options = {
        stack: false,           // Prevent items from stacking within groups
        stackSubgroups: false,  // Prevent subgroup stacking
        horizontalScroll: true,
        zoomKey: 'ctrlKey',
        orientation: 'top',
        margin: {
            item: 2,            // Smaller margin between items
            axis: 20
        },
        editable: false,
        selectable: true,
        multiselect: false,
        showMajorLabels: true,
        showMinorLabels: true,
        groupOrder: 'order',    // Sort by order property
        itemsAlwaysDraggable: false,
        
        // Auto-fit content
        autoResize: true,
        
        // Format waktu yang lebih baik
        format: {
            majorLabels: {
                millisecond:'HH:mm:ss',
                second:     'DD/MM HH:mm',
                minute:     'DD/MM HH:mm',
                hour:       'DD/MM HH:mm',
                weekday:    'MMM DD',
                day:        'MMM DD',
                month:      'MMM YYYY',
                year:       'YYYY'
            },
            minorLabels: {
                millisecond:'mm:ss',
                second:     'mm:ss',
                minute:     'HH:mm',
                hour:       'HH:mm',
                weekday:    'DD',
                day:        'DD',
                month:      'MMM',
                year:       'YYYY'
            }
        }
    };
    
    // Initialize timeline
    timeline = new vis.Timeline(container, null, options);
    
    // Timeline event listeners
    timeline.on('select', function(event) {
        if (event.items.length > 0) {
            const itemId = event.items[0];
            showTimelineItemDetails(itemId);
        }
    });
    
    // Double click to fit view
    timeline.on('doubleClick', function(event) {
        timeline.fit();
    });
}

// Fallback update timeline function
function updateTimeline(processingDetails, results) {
    if (!timeline) return;
    
    // This is fallback for when real data loading fails
    const items = [];
    const groups = [];
    
    // Get unique equipment
    const equipments = [...new Set(results.map(r => r.equipment))];
    
    // Create groups
    equipments.forEach(eq => {
        groups.push({
            id: `eq${eq}_status`,
            content: `Eq ${eq} - Status`,
            order: eq * 100 + 1
        });
        groups.push({
            id: `eq${eq}_manual`, 
            content: `Eq ${eq} - Manual`,
            order: eq * 100 + 2
        });
        groups.push({
            id: `eq${eq}_merged`,
            content: `Eq ${eq} - Merged`, 
            order: eq * 100 + 3
        });
    });
    
    groups.sort((a, b) => a.order - b.order);
    
    // Add fallback sample data
    addSampleTimelineData(items, groups);
    
    // Update timeline
    timeline.setData({ items, groups });
    
    // Set proper time window
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    timeline.setWindow(today, new Date(today.getTime() + 24 * 3600000));
}

// Fallback sample data
function addSampleTimelineData(items, groups) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const statusColors = {
        'RUNNING': '#27ae60',
        'IDLE': '#f39c12', 
        'DOWN': '#e74c3c',
        'OFFLINE': '#95a5a6'
    };
    
    // Sample data for Equipment 1
    items.push({
        id: 'sample1',
        group: 'eq1_status',
        start: new Date(today.getTime() + 0 * 3600000),
        end: new Date(today.getTime() + 6 * 3600000),
        content: 'RUNNING',
        style: `background-color: ${statusColors.RUNNING}; border-color: ${statusColors.RUNNING}; color: white; font-weight: bold;`,
        title: 'Sample Status Data - Equipment 1 Running'
    });
    
    // Add more sample items...
}

// Update charts
function updateCharts(results) {
    updateEquipmentChart(results);
    updateReasonChart(results);
    updateTrendChart(results);
}

// Update equipment chart
function updateEquipmentChart(results) {
    const ctx = document.getElementById('equipmentChart').getContext('2d');
    
    // Aggregate by equipment
    const equipmentData = {};
    results.forEach(item => {
        if (!equipmentData[item.equipment]) {
            equipmentData[item.equipment] = 0;
        }
        equipmentData[item.equipment] += item.total_occurrence;
    });
    
    const labels = Object.keys(equipmentData).map(eq => `Equipment ${eq}`);
    const data = Object.values(equipmentData);
    
    if (equipmentChart) {
        equipmentChart.destroy();
    }
    
    equipmentChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Downtime Events',
                data: data,
                backgroundColor: '#3498db',
                borderColor: '#2980b9',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

// Update reason chart
function updateReasonChart(results) {
    const ctx = document.getElementById('reasonChart').getContext('2d');
    
    // Aggregate by reason
    const reasonData = {};
    results.forEach(item => {
        if (!reasonData[item.reason]) {
            reasonData[item.reason] = 0;
        }
        reasonData[item.reason] += item.total_occurrence;
    });
    
    const labels = Object.keys(reasonData);
    const data = Object.values(reasonData);
    const colors = ['#e74c3c', '#f39c12', '#9b59b6', '#34495e', '#1abc9c'];
    
    if (reasonChart) {
        reasonChart.destroy();
    }
    
    reasonChart = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors.slice(0, labels.length),
                borderWidth: 2,
                borderColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom'
                }
            }
        }
    });
}

// Update trend chart
function updateTrendChart(results) {
    const ctx = document.getElementById('trendChart').getContext('2d');
    
    // Aggregate by date
    const dateData = {};
    results.forEach(item => {
        if (!dateData[item.date]) {
            dateData[item.date] = 0;
        }
        dateData[item.date] += item.total_occurrence;
    });
    
    const labels = Object.keys(dateData).sort();
    const data = labels.map(date => dateData[date]);
    
    if (trendChart) {
        trendChart.destroy();
    }
    
    trendChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Daily Downtime Events',
                data: data,
                borderColor: '#e74c3c',
                backgroundColor: 'rgba(231, 76, 60, 0.1)',
                borderWidth: 2,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

// Update equipment filter
function updateEquipmentFilter(results) {
    const select = document.getElementById('equipmentFilter');
    const equipments = [...new Set(results.map(r => r.equipment))].sort();
    
    // Clear existing options except "All"
    select.innerHTML = '<option value="all">All Equipment</option>';
    
    equipments.forEach(eq => {
        const option = document.createElement('option');
        option.value = eq;
        option.textContent = `Equipment ${eq}`;
        select.appendChild(option);
    });
}

// Utility functions
function showLoading(show) {
    const overlay = document.getElementById('loadingOverlay');
    overlay.style.display = show ? 'flex' : 'none';
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i class="fas fa-${getToastIcon(type)}"></i> ${message}`;
    
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, 3000);
}

function getToastIcon(type) {
    const icons = {
        'success': 'check-circle',
        'error': 'exclamation-circle',
        'info': 'info-circle',
        'warning': 'exclamation-triangle'
    };
    return icons[type] || 'info-circle';
}

function refreshData() {
    location.reload();
}

function fitTimelineView() {
    if (timeline) {
        timeline.fit();
    }
}

function exportToCSV() {
    if (!currentData || !currentData.results) {
        showToast('No data to export', 'warning');
        return;
    }
    
    // CSV export logic
    const csv = convertToCSV(currentData.results);
    downloadFile(csv, 'downtime-aggregation.csv', 'text/csv');
    showToast('CSV exported successfully', 'success');
}

function exportToJSON() {
    if (!currentData) {
        showToast('No data to export', 'warning');
        return;
    }
    
    // JSON export logic
    const json = JSON.stringify(currentData, null, 2);
    downloadFile(json, 'downtime-aggregation.json', 'application/json');
    showToast('JSON exported successfully', 'success');
 }
 
 function convertToCSV(data) {
    const headers = ['Equipment', 'Date', 'Reason', 'Total Occurrence'];
    const rows = data.map(item => [
        item.equipment,
        item.date,
        item.reason,
        item.total_occurrence
    ]);
    
    return [headers, ...rows].map(row => row.join(',')).join('\n');
 }
 
 function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);
 }
 
 function showPeriodDetails(index) {
    if (!currentData || !currentData.results[index]) return;
    
    const item = currentData.results[index];
    
    // Show detailed information in modal
    const detailsHtml = `
        <div class="period-details">
            <h4>Equipment ${item.equipment} - ${item.reason}</h4>
            <p><strong>Date:</strong> ${item.date}</p>
            <p><strong>Total Occurrences:</strong> ${item.total_occurrence}</p>
            <p><strong>Source:</strong> ${getMainSource(item.periods)}</p>
            
            <h5>Individual Periods:</h5>
            <div class="periods-list">
                ${item.periods.map(period => `
                    <div class="period-item">
                        <strong>${period.start_time} - ${period.end_time}</strong>
                        <span class="source-tag ${period.source}">${period.source}</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
    
    document.getElementById('rawDataDetails').innerHTML = detailsHtml;
    document.getElementById('detailsModal').style.display = 'flex';
    switchTab('raw');
 }
 
 function showTimelineItemDetails(itemId) {
    // Find the timeline item data
    const timelineData = timeline.itemsData.get(itemId);
    if (!timelineData) return;
    
    const details = `
        <div class="timeline-item-details">
            <h4>Timeline Item Details</h4>
            <p><strong>Content:</strong> ${timelineData.content}</p>
            <p><strong>Start:</strong> ${timelineData.start.toLocaleString()}</p>
            <p><strong>End:</strong> ${timelineData.end.toLocaleString()}</p>
            <p><strong>Duration:</strong> ${formatDuration(timelineData.end - timelineData.start)}</p>
            <p><strong>Group:</strong> ${timelineData.group}</p>
            ${timelineData.title ? `<p><strong>Details:</strong> ${timelineData.title.replace(/\n/g, '<br>')}</p>` : ''}
        </div>
    `;
    
    document.getElementById('timelineDetails').innerHTML = details;
 }
 
 function formatDuration(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) {
        return `${days}d ${hours % 24}h ${minutes % 60}m`;
    } else if (hours > 0) {
        return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
        return `${minutes}m ${seconds % 60}s`;
    } else {
        return `${seconds}s`;
    }
 }
 
 function closeModal() {
    document.getElementById('detailsModal').style.display = 'none';
 }
 
 function switchTab(tabName) {
    // Hide all tab panels
    document.querySelectorAll('.tab-panel').forEach(panel => {
        panel.classList.remove('active');
    });
    
    // Remove active class from all tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Show selected tab panel
    document.getElementById(`${tabName}Tab`).classList.add('active');
    
    // Add active class to selected tab button
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
 }

 // Export timeline modal
function showExportModal() {
    // Create export modal if doesn't exist
    if (!document.getElementById('exportModal')) {
        createExportModal();
    }
    
    document.getElementById('exportModal').style.display = 'flex';
}

// Create export modal
function createExportModal() {
    const modalHTML = `
        <div class="export-modal" id="exportModal">
            <div class="export-modal-content">
                <h3><i class="fas fa-download"></i> Export Timeline as Image</h3>
                <p>Choose export format and quality:</p>
                
                <div class="export-options">
                    <div class="export-option selected" data-format="png">
                        <i class="fas fa-image"></i><br>
                        <strong>PNG</strong><br>
                        <small>High quality, larger file</small>
                    </div>
                    <div class="export-option" data-format="jpeg">
                        <i class="fas fa-file-image"></i><br>
                        <strong>JPEG</strong><br>
                        <small>Compressed, smaller file</small>
                    </div>
                </div>
                
                <div class="export-settings">
                    <label>
                        <strong>Resolution:</strong>
                        <select id="exportResolution">
                            <option value="1">Standard (1x)</option>
                            <option value="2" selected>High (2x)</option>
                            <option value="3">Ultra (3x)</option>
                        </select>
                    </label>
                </div>
                
                <div class="export-actions" style="margin-top: 20px;">
                    <button id="exportConfirmBtn" class="btn btn-primary">
                        <i class="fas fa-download"></i> Export Timeline
                    </button>
                    <button id="exportCancelBtn" class="btn btn-secondary">
                        Cancel
                    </button>
                </div>
                
                <div id="exportProgress" style="display: none; margin-top: 15px;">
                    <div class="spinner"></div>
                    <p>Generating image...</p>
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    // Add event listeners
    document.querySelectorAll('.export-option').forEach(option => {
        option.addEventListener('click', function() {
            document.querySelectorAll('.export-option').forEach(o => o.classList.remove('selected'));
            this.classList.add('selected');
        });
    });
    
    document.getElementById('exportConfirmBtn').addEventListener('click', exportTimelineImage);
    document.getElementById('exportCancelBtn').addEventListener('click', closeExportModal);
    
    // Close on outside click
    document.getElementById('exportModal').addEventListener('click', function(e) {
        if (e.target.id === 'exportModal') {
            closeExportModal();
        }
    });
}

// Export timeline as image
async function exportTimelineImage() {
    try {
        showExportProgress(true);
        
        const format = document.querySelector('.export-option.selected').dataset.format;
        const resolution = parseInt(document.getElementById('exportResolution').value);
        
        // Get timeline container
        const timelineContainer = document.querySelector('.chart-section');
        
        // Use html2canvas library for better results
        if (typeof html2canvas === 'undefined') {
            // Fallback: load html2canvas dynamically
            await loadHtml2Canvas();
        }
        
        // Capture timeline section
        const canvas = await html2canvas(timelineContainer, {
            scale: resolution,
            useCORS: true,
            allowTaint: true,
            backgroundColor: '#ffffff',
            width: timelineContainer.offsetWidth,
            height: timelineContainer.offsetHeight
        });
        
        // Convert to desired format
        const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
        const quality = format === 'jpeg' ? 0.9 : undefined;
        
        // Create download link
        canvas.toBlob(function(blob) {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `timeline-export-${getCurrentDateString()}.${format}`;
            link.click();
            
            // Cleanup
            URL.revokeObjectURL(url);
            
            showToast(`Timeline exported as ${format.toUpperCase()}!`, 'success');
            closeExportModal();
        }, mimeType, quality);
        
    } catch (error) {
        console.error('Export failed:', error);
        showToast('Export failed. Please try again.', 'error');
    } finally {
        showExportProgress(false);
    }
}

// Load html2canvas library dynamically
function loadHtml2Canvas() {
    return new Promise((resolve, reject) => {
        if (typeof html2canvas !== 'undefined') {
            resolve();
            return;
        }
        
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

// Utility functions for export
function getCurrentDateString() {
    const now = new Date();
    return now.toISOString().slice(0, 19).replace(/[:-]/g, '').replace('T', '-');
}

function showExportProgress(show) {
    document.getElementById('exportProgress').style.display = show ? 'block' : 'none';
    document.getElementById('exportConfirmBtn').disabled = show;
}

function closeExportModal() {
    document.getElementById('exportModal').style.display = 'none';
}