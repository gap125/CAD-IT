// Helper function untuk parsing waktu
function parseDateTime(dateTimeStr) {
    const [datePart, timePart] = dateTimeStr.split(' ');
    const [year, month, day] = datePart.split('/');
    return new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')} ${timePart}`);
}

// Helper function untuk format tanggal ke YYYY-MM-DD
function formatDate(date) {
    return date.toISOString().split('T')[0];
}

// Helper function untuk format datetime ke string
function formatDateTime(date) {
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString();
    const day = date.getDate().toString();
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const seconds = date.getSeconds().toString().padStart(2, '0');
    
    return `${year}/${month}/${day} ${hours}:${minutes}:${seconds}`;
}

// Function untuk handle midnight spanning
function handleMidnightSpanning(record) {
    const startTime = parseDateTime(record.start_time);
    const endTime = parseDateTime(record.end_time);
    
    // Jika tidak melewati midnight, return as is
    if (startTime.getDate() === endTime.getDate()) {
        return [record];
    }
    
    // Split menjadi 2 periode
    const results = [];
    
    // Periode 1: start sampai akhir hari (23:59:59)
    const endOfDay = new Date(startTime);
    endOfDay.setHours(23, 59, 59, 0);
    
    results.push({
        ...record,
        start_time: record.start_time,
        end_time: formatDateTime(endOfDay),
        split_info: 'first_part'
    });
    
    // Periode 2: awal hari berikutnya (00:00:00) sampai end
    const startOfNextDay = new Date(endTime);
    startOfNextDay.setHours(0, 0, 0, 0);
    
    results.push({
        ...record,
        start_time: formatDateTime(startOfNextDay),
        end_time: record.end_time,
        split_info: 'second_part'
    });
    
    return results;
}

// Function untuk merge data dengan prioritas manual > status
function mergeStatusData(statusData, manualData) {
    const processLog = {
        original_status_count: statusData.length,
        original_manual_count: manualData.length,
        midnight_splits: [],
        overlaps_detected: [],
        final_merged_count: 0
    };
    
    // Process semua data dan handle midnight spanning
    const processedStatus = [];
    const processedManual = [];
    
    // Handle midnight spanning untuk status data
    statusData.forEach((record, index) => {
        const splitRecords = handleMidnightSpanning(record);
        if (splitRecords.length > 1) {
            processLog.midnight_splits.push({
                type: 'status',
                original_index: index,
                equipment_id: record.equipment_id,
                original_period: `${record.start_time} - ${record.end_time}`,
                split_into: splitRecords.length
            });
        }
        processedStatus.push(...splitRecords);
    });
    
    // Handle midnight spanning untuk manual data
    manualData.forEach((record, index) => {
        const splitRecords = handleMidnightSpanning(record);
        if (splitRecords.length > 1) {
            processLog.midnight_splits.push({
                type: 'manual',
                original_index: index,
                equipment_id: record.equipment_id,
                original_period: `${record.start_time} - ${record.end_time}`,
                split_into: splitRecords.length
            });
        }
        processedManual.push(...splitRecords);
    });
    
    // Merge logic: manual data override status data
    const intervals = [];
    
    // Add manual data first (higher priority)
    processedManual.forEach(record => {
        intervals.push({
            ...record,
            source: 'manual',
            start: parseDateTime(record.start_time),
            end: parseDateTime(record.end_time)
        });
    });
    
    // Add status data, check for overlaps
    processedStatus.forEach((record, index) => {
        const recordStart = parseDateTime(record.start_time);
        const recordEnd = parseDateTime(record.end_time);
        
        let nonOverlappingParts = [{start: recordStart, end: recordEnd}];
        let hasOverlap = false;
        
        intervals.forEach(manualInterval => {
            if (manualInterval.source === 'manual' && 
                manualInterval.equipment_id === record.equipment_id) {
                
                const newNonOverlapping = [];
                
                nonOverlappingParts.forEach(part => {
                    // Check overlap
                    if (part.start < manualInterval.end && part.end > manualInterval.start) {
                        hasOverlap = true;
                        
                        // Record overlap untuk log
                        processLog.overlaps_detected.push({
                            status_record: {
                                equipment_id: record.equipment_id,
                                period: `${record.start_time} - ${record.end_time}`,
                                status: record.status
                            },
                            manual_record: {
                                equipment_id: manualInterval.equipment_id,
                                period: `${manualInterval.start_time} - ${manualInterval.end_time}`,
                                status: manualInterval.status,
                                reason: manualInterval.reason
                            },
                            overlap_period: `${Math.max(part.start, manualInterval.start)} - ${Math.min(part.end, manualInterval.end)}`
                        });
                        
                        // Split the part
                        if (part.start < manualInterval.start) {
                            newNonOverlapping.push({
                                start: part.start,
                                end: manualInterval.start
                            });
                        }
                        if (part.end > manualInterval.end) {
                            newNonOverlapping.push({
                                start: manualInterval.end,
                                end: part.end
                            });
                        }
                    } else {
                        newNonOverlapping.push(part);
                    }
                });
                
                nonOverlappingParts = newNonOverlapping;
            }
        });
        
        // Add non-overlapping parts to intervals
        nonOverlappingParts.forEach(part => {
            if (part.start < part.end) {
                intervals.push({
                    ...record,
                    source: 'status',
                    start: part.start,
                    end: part.end,
                    start_time: formatDateTime(part.start),
                    end_time: formatDateTime(part.end)
                });
            }
        });
    });
    
    processLog.final_merged_count = intervals.length;
    
    return {
        mergedData: intervals,
        processLog: processLog
    };
}

// Function untuk agregasi downtime
function aggregateDowntime(mergedData) {
    const downtimeData = mergedData.filter(record => 
        record.status.toLowerCase() === 'down'
    );
    
    const aggregation = {};
    const downtimeLog = {
        total_records: mergedData.length,
        downtime_records: downtimeData.length,
        downtime_by_source: {
            status: 0,
            manual: 0
        },
        details: []
    };
    
    downtimeData.forEach(record => {
        const equipmentId = record.equipment_id;
        const date = formatDate(record.start);
        
        // Count by source
        downtimeLog.downtime_by_source[record.source]++;
        
        // Determine reason
        let reason;
        if (record.source === 'manual') {
            reason = record.reason;
        } else {
            reason = "Status Down";
        }
        
        const key = `${equipmentId}_${date}_${reason}`;
        
        if (!aggregation[key]) {
            aggregation[key] = {
                equipment: equipmentId,
                date: date,
                reason: reason,
                count: 0,
                periods: []
            };
        }
        
        aggregation[key].count++;
        aggregation[key].periods.push({
            start_time: record.start_time,
            end_time: record.end_time,
            source: record.source
        });
        
        // Add to details log
        downtimeLog.details.push({
            equipment_id: equipmentId,
            date: date,
            reason: reason,
            period: `${record.start_time} - ${record.end_time}`,
            source: record.source
        });
    });
    
    return {
        aggregatedData: Object.values(aggregation),
        downtimeLog: downtimeLog
    };
}

module.exports = {
    parseDateTime,
    formatDate,
    formatDateTime,
    handleMidnightSpanning,
    mergeStatusData,
    aggregateDowntime
};