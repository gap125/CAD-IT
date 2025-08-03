// oeeCalculator.js (Complete Version with Multi-Equipment & Multi-Days)
const moment = require('moment');
const fs = require('fs');
const { parseDateTime, splitMidnightSpan, calculateDuration } = require('./timeUtils');

/**
 * Load data from JSON files
 */
function loadData() {
    try {
        const statusData = JSON.parse(fs.readFileSync('./data/status.json', 'utf8'));
        const productionData = JSON.parse(fs.readFileSync('./data/production.json', 'utf8'));
        return { statusData, productionData };
    } catch (error) {
        throw new Error(`Failed to load data: ${error.message}`);
    }
}

/**
 * Process status data - handle midnight spans and filter by date/equipment
 */
function processStatusData(statusData, equipmentId, targetDate) {
    let processedStatus = [];
    
    // Filter by equipment
    const equipmentStatus = statusData.filter(status => status.equipment_id === equipmentId);
    
    // Split midnight spans and filter by date
    for (const status of equipmentStatus) {
        const splitPeriods = splitMidnightSpan(status.start_time, status.end_time, status.status);
        
        for (const period of splitPeriods) {
            const periodDate = parseDateTime(period.start_time).format('YYYY-MM-DD');
            if (periodDate === targetDate) {
                processedStatus.push(period);
            }
        }
    }
    
    return processedStatus;
}

/**
 * Get production periods for specific equipment and date
 */
function getProductionPeriods(productionData, equipmentId, targetDate) {
    return productionData.filter(prod => {
        const prodDate = parseDateTime(prod.start_production).format('YYYY-MM-DD');
        return prod.equipment_id === equipmentId && prodDate === targetDate;
    });
}

/**
 * Calculate time intersection between status period and production periods
 */
function calculateStatusInProduction(statusPeriod, productionPeriods) {
    let totalDuration = 0;
    
    for (const production of productionPeriods) {
        // Find overlap between status period and production period
        const statusStart = parseDateTime(statusPeriod.start_time);
        const statusEnd = parseDateTime(statusPeriod.end_time);
        const prodStart = parseDateTime(production.start_production);
        const prodEnd = parseDateTime(production.finish_production);
        
        // Calculate intersection
        const overlapStart = moment.max(statusStart, prodStart);
        const overlapEnd = moment.min(statusEnd, prodEnd);
        
        if (overlapStart.isBefore(overlapEnd)) {
            totalDuration += overlapEnd.diff(overlapStart, 'seconds');
        }
    }
    
    return totalDuration;
}

/**
 * Calculate Availability (A) for single equipment, single day
 */
function calculateAvailability(equipmentId, targetDate, statusData, productionData) {
    const processedStatus = processStatusData(statusData, equipmentId, targetDate);
    const productionPeriods = getProductionPeriods(productionData, equipmentId, targetDate);
    
    if (productionPeriods.length === 0) {
        return null; // No production = skip dari calculation
    }
    
    let runningTime = 0;
    let idleTime = 0;
    let downTime = 0;
    // Note: OFFLINE tidak dihitung dalam Total Time sesuai requirement
    
    for (const status of processedStatus) {
        const duration = calculateStatusInProduction(status, productionPeriods);
        
        switch (status.status) {
            case 'RUNNING':
                runningTime += duration;
                break;
            case 'IDLE':
                idleTime += duration;
                break;
            case 'DOWN':
                downTime += duration;
                break;
            // OFFLINE ignored
        }
    }
    
    const totalTime = runningTime + idleTime + downTime;
    const activeTime = runningTime + idleTime;
    
    return totalTime > 0 ? activeTime / totalTime : 0;
}

/**
 * Calculate Performance (P) for single equipment, single day
 */
function calculatePerformance(equipmentId, targetDate, productionData) {
    const productionPeriods = getProductionPeriods(productionData, equipmentId, targetDate);
    
    if (productionPeriods.length === 0) {
        return null; // No production = skip dari calculation
    }
    
    let totalPlannedDuration = 0;
    let totalPlannedQuantity = 0;
    let totalActualDuration = 0;
    let totalActualQuantity = 0;
    
    for (const production of productionPeriods) {
        totalPlannedDuration += production.planned_duration_in_second;
        totalPlannedQuantity += production.planned_quantity;
        
        // Calculate actual duration from timestamps
        const actualDuration = calculateDuration(production.start_production, production.finish_production);
        totalActualDuration += actualDuration;
        totalActualQuantity += production.actual_quantity;
    }
    
    // Calculate cycle times
    const idealCycleTime = totalPlannedQuantity > 0 ? totalPlannedDuration / totalPlannedQuantity : 0;
    const actualCycleTime = totalActualQuantity > 0 ? totalActualDuration / totalActualQuantity : 0;
    
    // Performance = Ideal Cycle Time / Actual Cycle Time
    let performance = 0;
    if (actualCycleTime > 0) {
        performance = idealCycleTime / actualCycleTime;
        
        // Apply constraint: use P = 1 when P > 1
        if (performance > 1) {
            performance = 1;
        }
    }
    
    return performance;
}

/**
 * Calculate Quality (Q) for single equipment, single day
 */
function calculateQuality(equipmentId, targetDate, productionData) {
    const productionPeriods = getProductionPeriods(productionData, equipmentId, targetDate);
    
    if (productionPeriods.length === 0) {
        return null; // No production = skip dari calculation
    }
    
    let totalActualQuantity = 0;
    let totalDefectQuantity = 0;
    
    for (const production of productionPeriods) {
        totalActualQuantity += production.actual_quantity;
        totalDefectQuantity += production.defect_quantity;
    }
    
    // Quality = (Actual Quantity - Defect Quantity) / Actual Quantity
    const goodQuantity = totalActualQuantity - totalDefectQuantity;
    return totalActualQuantity > 0 ? goodQuantity / totalActualQuantity : 0;
}

/**
 * Calculate complete OEE for single equipment, single day
 */
function calculateOEE(equipmentId, targetDate, statusData, productionData) {
    const A = calculateAvailability(equipmentId, targetDate, statusData, productionData);
    const P = calculatePerformance(equipmentId, targetDate, productionData);
    const Q = calculateQuality(equipmentId, targetDate, productionData);
    
    if (A === null || P === null || Q === null) {
        return null; // No production data
    }
    
    const oee = A * P * Q;
    
    return {
        availability: A,
        performance: P,
        quality: Q,
        oee: oee,
        category: categorizeOEE(oee)
    };
}

/**
 * Categorize OEE value according to specification
 */
function categorizeOEE(oeeValue) {
    if (oeeValue <= 0.5) return 'Bad';
    if (oeeValue <= 0.6) return 'Minimum';
    if (oeeValue <= 0.75) return 'Good';
    if (oeeValue <= 0.85) return 'Recommended';
    return 'Excellent';
}

/**
 * Calculate OEE for multiple days (single equipment)
 * Skip days without production dari averaging
 */
function calculateOEEMultipleDays(equipmentId, dateRange, statusData, productionData) {
    const results = [];
    let availabilitySum = 0;
    let performanceSum = 0;
    let qualitySum = 0;
    let validDays = 0;
    
    for (const date of dateRange) {
        const dailyOEE = calculateOEE(equipmentId, date, statusData, productionData);
        if (dailyOEE !== null) {
            results.push({
                date: date,
                ...dailyOEE
            });
            
            availabilitySum += dailyOEE.availability;
            performanceSum += dailyOEE.performance;
            qualitySum += dailyOEE.quality;
            validDays++;
        } else {
            // Track no-production days
            results.push({
                date: date,
                availability: null,
                performance: null,
                quality: null,
                oee: null,
                category: 'No Production'
            });
        }
    }
    
    if (validDays === 0) {
        return null;
    }
    
    // Calculate averages (only from production days)
    const avgA = availabilitySum / validDays;
    const avgP = performanceSum / validDays;
    const avgQ = qualitySum / validDays;
    const avgOEE = avgA * avgP * avgQ;
    
    return {
        equipment_id: equipmentId,
        date_range: `${dateRange[0]} to ${dateRange[dateRange.length - 1]}`,
        daily_results: results,
        average: {
            availability: avgA,
            performance: avgP,
            quality: avgQ,
            oee: avgOEE,
            category: categorizeOEE(avgOEE)
        },
        summary: {
            total_days: dateRange.length,
            production_days: validDays,
            no_production_days: dateRange.length - validDays
        }
    };
}

/**
 * Calculate OEE for multiple equipment (single day)
 * Skip equipment without production dari averaging
 */
function calculateOEEMultipleEquipment(equipmentIds, targetDate, statusData, productionData) {
    const results = [];
    let availabilitySum = 0;
    let performanceSum = 0;
    let qualitySum = 0;
    let validEquipments = 0;
    
    for (const equipmentId of equipmentIds) {
        const equipmentOEE = calculateOEE(equipmentId, targetDate, statusData, productionData);
        if (equipmentOEE !== null) {
            results.push({
                equipment_id: equipmentId,
                ...equipmentOEE
            });
            
            availabilitySum += equipmentOEE.availability;
            performanceSum += equipmentOEE.performance;
            qualitySum += equipmentOEE.quality;
            validEquipments++;
        } else {
            // Track no-production equipment
            results.push({
                equipment_id: equipmentId,
                availability: null,
                performance: null,
                quality: null,
                oee: null,
                category: 'No Production'
            });
        }
    }
    
    if (validEquipments === 0) {
        return null;
    }
    
    // Calculate averages (only from equipment with production)
    const avgA = availabilitySum / validEquipments;
    const avgP = performanceSum / validEquipments;
    const avgQ = qualitySum / validEquipments;
    const avgOEE = avgA * avgP * avgQ;
    
    return {
        date: targetDate,
        equipment_results: results,
        average: {
            availability: avgA,
            performance: avgP,
            quality: avgQ,
            oee: avgOEE,
            category: categorizeOEE(avgOEE)
        },
        summary: {
            total_equipment: equipmentIds.length,
            production_equipment: validEquipments,
            no_production_equipment: equipmentIds.length - validEquipments
        }
    };
}

/**
 * Calculate OEE for multiple equipment and multiple days
 * Double averaging: first by days, then by equipment
 */
function calculateOEEMultipleEquipmentAndDays(equipmentIds, dateRange, statusData, productionData) {
    const equipmentResults = [];
    let equipmentAvailabilitySum = 0;
    let equipmentPerformanceSum = 0;
    let equipmentQualitySum = 0;
    let validEquipments = 0;
    
    // Step 1: Calculate multi-day OEE for each equipment
    for (const equipmentId of equipmentIds) {
        const equipmentMultiDay = calculateOEEMultipleDays(equipmentId, dateRange, statusData, productionData);
        
        if (equipmentMultiDay !== null) {
            equipmentResults.push(equipmentMultiDay);
            
            // Sum the averaged values from each equipment
            equipmentAvailabilitySum += equipmentMultiDay.average.availability;
            equipmentPerformanceSum += equipmentMultiDay.average.performance;
            equipmentQualitySum += equipmentMultiDay.average.quality;
            validEquipments++;
        } else {
            // Track equipment with no production across all days
            equipmentResults.push({
                equipment_id: equipmentId,
                date_range: `${dateRange[0]} to ${dateRange[dateRange.length - 1]}`,
                daily_results: dateRange.map(date => ({
                    date: date,
                    availability: null,
                    performance: null,
                    quality: null,
                    oee: null,
                    category: 'No Production'
                })),
                average: {
                    availability: null,
                    performance: null,
                    quality: null,
                    oee: null,
                    category: 'No Production'
                },
                summary: {
                    total_days: dateRange.length,
                    production_days: 0,
                    no_production_days: dateRange.length
                }
            });
        }
    }
    
    if (validEquipments === 0) {
        return null;
    }
    
    // Step 2: Average across equipment (double averaging)
    const finalAvgA = equipmentAvailabilitySum / validEquipments;
    const finalAvgP = equipmentPerformanceSum / validEquipments;
    const finalAvgQ = equipmentQualitySum / validEquipments;
    const finalAvgOEE = finalAvgA * finalAvgP * finalAvgQ;
    
    return {
        date_range: `${dateRange[0]} to ${dateRange[dateRange.length - 1]}`,
        equipment_results: equipmentResults,
        overall_average: {
            availability: finalAvgA,
            performance: finalAvgP,
            quality: finalAvgQ,
            oee: finalAvgOEE,
            category: categorizeOEE(finalAvgOEE)
        },
        summary: {
            total_equipment: equipmentIds.length,
            production_equipment: validEquipments,
            no_production_equipment: equipmentIds.length - validEquipments,
            total_days: dateRange.length,
            total_data_points: equipmentIds.length * dateRange.length
        }
    };
}

/**
 * Generate date range array
 */
function generateDateRange(startDate, endDate) {
    const dates = [];
    const current = moment(startDate);
    const end = moment(endDate);
    
    while (current.isSameOrBefore(end)) {
        dates.push(current.format('YYYY-MM-DD'));
        current.add(1, 'day');
    }
    
    return dates;
}

/**
 * Get all unique equipment IDs from data
 */
function getAllEquipmentIds(statusData, productionData) {
    const statusEquipment = [...new Set(statusData.map(s => s.equipment_id))];
    const productionEquipment = [...new Set(productionData.map(p => p.equipment_id))];
    return [...new Set([...statusEquipment, ...productionEquipment])].sort();
}

module.exports = {
    loadData,
    processStatusData,
    getProductionPeriods,
    calculateAvailability,
    calculatePerformance,
    calculateQuality,
    calculateOEE,
    calculateOEEMultipleDays,
    calculateOEEMultipleEquipment,
    calculateOEEMultipleEquipmentAndDays,
    categorizeOEE,
    generateDateRange,
    getAllEquipmentIds
};