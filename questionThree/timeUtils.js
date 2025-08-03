// timeUtils.js (Updated Complete Version)
const moment = require('moment');

/**
 * Parse datetime string dengan format "2024/12/1 00:00:01"
 */
function parseDateTime(dateTimeStr) {
    return moment(dateTimeStr, 'YYYY/M/D HH:mm:ss');
}

/**
 * Split status yang span midnight menjadi 2 periode
 */
function splitMidnightSpan(startTimeStr, endTimeStr, status) {
    const startTime = parseDateTime(startTimeStr);
    const endTime = parseDateTime(endTimeStr);
    
    // Check if span midnight
    if (startTime.format('YYYY-MM-DD') === endTime.format('YYYY-MM-DD')) {
        // Same day, no split needed
        return [{
            start_time: startTimeStr,
            end_time: endTimeStr,
            status: status
        }];
    }
    
    // Split into multiple periods
    const periods = [];
    let currentStart = startTime.clone();
    
    while (currentStart.format('YYYY-MM-DD') !== endTime.format('YYYY-MM-DD')) {
        // Add period until end of current day
        const endOfDay = currentStart.clone().endOf('day');
        periods.push({
            start_time: currentStart.format('YYYY/M/D HH:mm:ss'),
            end_time: endOfDay.format('YYYY/M/D HH:mm:ss'),
            status: status
        });
        
        // Move to start of next day
        currentStart = currentStart.clone().add(1, 'day').startOf('day');
    }
    
    // Add final period
    periods.push({
        start_time: currentStart.format('YYYY/M/D HH:mm:ss'),
        end_time: endTimeStr,
        status: status
    });
    
    return periods;
}

/**
 * Calculate duration between two timestamps in seconds
 */
function calculateDuration(startTimeStr, endTimeStr) {
    const startTime = parseDateTime(startTimeStr);
    const endTime = parseDateTime(endTimeStr);
    return endTime.diff(startTime, 'seconds');
}

module.exports = {
    parseDateTime,
    splitMidnightSpan,
    calculateDuration
};