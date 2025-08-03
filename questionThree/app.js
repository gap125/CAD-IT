// app.js (Complete REST API for OEE Calculator)
const express = require('express');
const cors = require('cors');
const { 
    calculateOEE,
    calculateOEEMultipleDays,
    calculateOEEMultipleEquipment,
    calculateOEEMultipleEquipmentAndDays,
    loadData,
    getAllEquipmentIds,
    generateDateRange
} = require('./oeeCalculator');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Load data once at startup
let statusData, productionData, allEquipmentIds;

try {
    const data = loadData();
    statusData = data.statusData;
    productionData = data.productionData;
    allEquipmentIds = getAllEquipmentIds(statusData, productionData);
    console.log(`✅ Data loaded: ${statusData.length} status, ${productionData.length} production records`);
    console.log(`🏭 Equipment: [${allEquipmentIds.join(', ')}]`);
} catch (error) {
    console.error('❌ Failed to load data:', error.message);
    process.exit(1);
}

// Helper function to validate date format
function validateDate(dateStr) {
    const regex = /^\d{4}-\d{2}-\d{2}$/;
    if (!regex.test(dateStr)) return false;
    const date = new Date(dateStr);
    return date instanceof Date && !isNaN(date);
}

// Helper function to validate equipment ID
function validateEquipmentId(equipmentId) {
    const id = parseInt(equipmentId);
    return !isNaN(id) && allEquipmentIds.includes(id);
}

// Error handler middleware
function handleError(res, error, message = 'Internal server error') {
    console.error('Error:', error);
    res.status(500).json({
        success: false,
        error: message,
        details: error.message
    });
}

// Success response helper
function successResponse(res, data, message = 'Success') {
    res.json({
        success: true,
        message: message,
        data: data,
        timestamp: new Date().toISOString()
    });
}

// Routes

// Root endpoint - API info
app.get('/', (req, res) => {
    res.json({
        name: 'OEE Calculator API',
        version: '1.0.0',
        description: 'Overall Equipment Effectiveness Calculator with REST API',
        endpoints: {
            'GET /api/oee/equipment/:id/date/:date': 'Single equipment, single day OEE',
            'GET /api/oee/equipment/:id/range/:start/:end': 'Single equipment, multiple days OEE',
            'GET /api/oee/equipment/all/date/:date': 'All equipment, single day OEE',
            'GET /api/oee/equipment/all/range/:start/:end': 'All equipment, multiple days OEE (COMPLETE)',
            'GET /api/oee/complete': 'Complete dataset analysis',
            'GET /api/info': 'Dataset information'
        },
        equipment: allEquipmentIds,
        total_records: {
            status: statusData.length,
            production: productionData.length
        }
    });
});

// Dataset info
app.get('/api/info', (req, res) => {
    try {
        // Get date range from production data
        const allDates = productionData.map(p => {
            const date = new Date(p.start_production.replace(/\//g, '-'));
            return date.toISOString().split('T')[0];
        });
        
        const minDate = allDates.reduce((min, date) => date < min ? date : min);
        const maxDate = allDates.reduce((max, date) => date > max ? date : max);
        
        successResponse(res, {
            equipment: allEquipmentIds,
            date_range: {
                start: minDate,
                end: maxDate,
                total_days: generateDateRange(minDate, maxDate).length
            },
            records: {
                status: statusData.length,
                production: productionData.length
            }
        }, 'Dataset information');
    } catch (error) {
        handleError(res, error, 'Failed to get dataset info');
    }
});

// Single equipment, single day
app.get('/api/oee/equipment/:id/date/:date', (req, res) => {
    try {
        const equipmentId = parseInt(req.params.id);
        const date = req.params.date;
        
        // Validation
        if (!validateEquipmentId(equipmentId)) {
            return res.status(400).json({
                success: false,
                error: `Invalid equipment ID. Available: [${allEquipmentIds.join(', ')}]`
            });
        }
        
        if (!validateDate(date)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid date format. Use YYYY-MM-DD'
            });
        }
        
        const result = calculateOEE(equipmentId, date, statusData, productionData);
        
        if (result === null) {
            return res.status(404).json({
                success: false,
                error: `No production data found for Equipment ${equipmentId} on ${date}`
            });
        }
        
        successResponse(res, {
            equipment_id: equipmentId,
            date: date,
            oee: result
        }, `OEE calculated for Equipment ${equipmentId} on ${date}`);
        
    } catch (error) {
        handleError(res, error, 'Failed to calculate single equipment OEE');
    }
});

// Single equipment, multiple days
app.get('/api/oee/equipment/:id/range/:start/:end', (req, res) => {
    try {
        const equipmentId = parseInt(req.params.id);
        const startDate = req.params.start;
        const endDate = req.params.end;
        
        // Validation
        if (!validateEquipmentId(equipmentId)) {
            return res.status(400).json({
                success: false,
                error: `Invalid equipment ID. Available: [${allEquipmentIds.join(', ')}]`
            });
        }
        
        if (!validateDate(startDate) || !validateDate(endDate)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid date format. Use YYYY-MM-DD'
            });
        }
        
        if (startDate > endDate) {
            return res.status(400).json({
                success: false,
                error: 'Start date must be before or equal to end date'
            });
        }
        
        const dateRange = generateDateRange(startDate, endDate);
        const result = calculateOEEMultipleDays(equipmentId, dateRange, statusData, productionData);
        
        if (result === null) {
            return res.status(404).json({
                success: false,
                error: `No production data found for Equipment ${equipmentId} in range ${startDate} to ${endDate}`
            });
        }
        
        successResponse(res, result, `Multi-day OEE calculated for Equipment ${equipmentId}`);
        
    } catch (error) {
        handleError(res, error, 'Failed to calculate multi-day OEE');
    }
});

// All equipment, single day
app.get('/api/oee/equipment/all/date/:date', (req, res) => {
    try {
        const date = req.params.date;
        
        if (!validateDate(date)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid date format. Use YYYY-MM-DD'
            });
        }
        
        const result = calculateOEEMultipleEquipment(allEquipmentIds, date, statusData, productionData);
        
        if (result === null) {
            return res.status(404).json({
                success: false,
                error: `No production data found for any equipment on ${date}`
            });
        }
        
        successResponse(res, result, `Multi-equipment OEE calculated for ${date}`);
        
    } catch (error) {
        handleError(res, error, 'Failed to calculate multi-equipment OEE');
    }
});

// All equipment, multiple days (COMPLETE SOLUTION)
app.get('/api/oee/equipment/all/range/:start/:end', (req, res) => {
    try {
        const startDate = req.params.start;
        const endDate = req.params.end;
        
        if (!validateDate(startDate) || !validateDate(endDate)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid date format. Use YYYY-MM-DD'
            });
        }
        
        if (startDate > endDate) {
            return res.status(400).json({
                success: false,
                error: 'Start date must be before or equal to end date'
            });
        }
        
        const dateRange = generateDateRange(startDate, endDate);
        const startTime = Date.now();
        
        const result = calculateOEEMultipleEquipmentAndDays(allEquipmentIds, dateRange, statusData, productionData);
        
        const endTime = Date.now();
        
        if (result === null) {
            return res.status(404).json({
                success: false,
                error: `No production data found for any equipment in range ${startDate} to ${endDate}`
            });
        }
        
        // Add performance metrics
        result.performance_metrics = {
            calculation_time_ms: endTime - startTime,
            data_points_processed: result.summary.total_data_points,
            records_processed: {
                status: statusData.length,
                production: productionData.length
            }
        };
        
        successResponse(res, result, `Complete OEE analysis for all equipment and multiple days`);
        
    } catch (error) {
        handleError(res, error, 'Failed to calculate complete OEE analysis');
    }
});

// Complete dataset analysis (convenience endpoint)
app.get('/api/oee/complete', (req, res) => {
    try {
        // Get full date range from data
        const allDates = productionData.map(p => {
            const date = new Date(p.start_production.replace(/\//g, '-'));
            return date.toISOString().split('T')[0];
        });
        
        const minDate = allDates.reduce((min, date) => date < min ? date : min);
        const maxDate = allDates.reduce((max, date) => date > max ? date : max);
        const dateRange = generateDateRange(minDate, maxDate);
        
        const startTime = Date.now();
        const result = calculateOEEMultipleEquipmentAndDays(allEquipmentIds, dateRange, statusData, productionData);
        const endTime = Date.now();
        
        if (result === null) {
            return res.status(404).json({
                success: false,
                error: 'No production data found in complete dataset'
            });
        }
        
        // Add performance metrics
        result.performance_metrics = {
            calculation_time_ms: endTime - startTime,
            data_points_processed: result.summary.total_data_points,
            records_processed: {
                status: statusData.length,
                production: productionData.length
            }
        };
        
        successResponse(res, result, 'Complete dataset OEE analysis');
        
    } catch (error) {
        handleError(res, error, 'Failed to analyze complete dataset');
    }
});

// Handle 404
app.use('*', (req, res) => {
    res.status(404).json({
        success: false,
        error: 'Endpoint not found',
        available_endpoints: [
            'GET /',
            'GET /api/info',
            'GET /api/oee/equipment/:id/date/:date',
            'GET /api/oee/equipment/:id/range/:start/:end',
            'GET /api/oee/equipment/all/date/:date',
            'GET /api/oee/equipment/all/range/:start/:end',
            'GET /api/oee/complete'
        ]
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 OEE Calculator API running on port ${PORT}`);
    console.log(`📊 Dataset: ${statusData.length} status records, ${productionData.length} production records`);
    console.log(`🏭 Equipment: [${allEquipmentIds.join(', ')}]`);
    console.log(`🌐 Access: http://localhost:${PORT}`);
    console.log(`🎯 Complete OEE: http://localhost:${PORT}/api/oee/complete`);
});

module.exports = app;