const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const {
    mergeStatusData,
    aggregateDowntime
} = require('./downtime_functions');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public')); // Untuk serve HTML files
app.use(express.static('./')); 

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        service: 'Downtime Aggregation API',
        version: '1.0.0'
    });
});

// Main downtime aggregation endpoint
app.post('/api/downtime-aggregation', (req, res) => {
    try {
        // Check if files exist
        const statusPath = path.join(__dirname, 'status.json');
        const manualPath = path.join(__dirname, 'manual_status.json');
        
        if (!fs.existsSync(statusPath) || !fs.existsSync(manualPath)) {
            return res.status(400).json({
                status: 'error',
                message: 'Required JSON files not found',
                required_files: ['status.json', 'status_manual.json']
            });
        }
        
        // Read JSON files
        const statusData = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
        const manualData = JSON.parse(fs.readFileSync(manualPath, 'utf8'));
        
        // Process data dengan detailed logging
        const { mergedData, processLog } = mergeStatusData(statusData, manualData);
        const { aggregatedData, downtimeLog } = aggregateDowntime(mergedData);
        
        // Sort results
        const sortedResults = aggregatedData.sort((a, b) => {
            if (a.equipment !== b.equipment) return a.equipment - b.equipment;
            if (a.date !== b.date) return a.date.localeCompare(b.date);
            return a.reason.localeCompare(b.reason);
        });
        
        // Prepare response
        const response = {
            status: 'success',
            message: 'Downtime aggregation completed successfully',
            timestamp: new Date().toISOString(),
            summary: {
                input_summary: {
                    original_status_records: processLog.original_status_count,
                    original_manual_records: processLog.original_manual_count,
                    total_input_records: processLog.original_status_count + processLog.original_manual_count
                },
                processing_summary: {
                    midnight_splits_count: processLog.midnight_splits.length,
                    overlaps_detected_count: processLog.overlaps_detected.length,
                    final_merged_records: processLog.final_merged_count
                },
                downtime_summary: {
                    total_downtime_records: downtimeLog.downtime_records,
                    downtime_from_status: downtimeLog.downtime_by_source.status,
                    downtime_from_manual: downtimeLog.downtime_by_source.manual,
                    unique_aggregations: sortedResults.length,
                    total_downtime_occurrences: sortedResults.reduce((sum, item) => sum + item.count, 0)
                }
            },
            processing_details: {
                midnight_splits: processLog.midnight_splits,
                overlaps_detected: processLog.overlaps_detected,
                downtime_details: downtimeLog.details
            },
            results: sortedResults.map(item => ({
                equipment: item.equipment,
                date: item.date,
                reason: item.reason,
                total_occurrence: item.count,
                periods: item.periods
            }))
        };
        
        // Save results to file with timestamp
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const outputPath = path.join(__dirname, `results/downtime_result_${timestamp}.json`);
        
        // Create results directory if not exists
        if (!fs.existsSync(path.join(__dirname, 'results'))) {
            fs.mkdirSync(path.join(__dirname, 'results'));
        }
        
        fs.writeFileSync(outputPath, JSON.stringify(response, null, 2));
        
        res.json(response);
        
    } catch (error) {
        console.error('Error processing downtime aggregation:', error);
        res.status(500).json({
            status: 'error',
            message: 'Failed to process downtime aggregation',
            error: error.message,
            timestamp: new Date().toISOString()
        });
    }
});

// Endpoint untuk get merge visualization saja
app.get('/api/merge-visualization', (req, res) => {
    try {
        const statusData = JSON.parse(fs.readFileSync('status.json', 'utf8'));
        const manualData = JSON.parse(fs.readFileSync('manual_status.json', 'utf8'));
        
        const { mergedData, processLog } = mergeStatusData(statusData, manualData);
        
        res.json({
            status: 'success',
            message: 'Merge visualization data retrieved',
            data: {
                process_log: processLog,
                sample_merged_data: mergedData.slice(0, 10), // Show first 10 records as sample
                total_merged_records: mergedData.length
            }
        });
        
    } catch (error) {
        res.status(500).json({
            status: 'error',
            message: 'Failed to generate merge visualization',
            error: error.message
        });
    }
});

// Endpoint untuk list available result files
app.get('/api/results', (req, res) => {
    try {
        const resultsDir = path.join(__dirname, 'results');
        
        if (!fs.existsSync(resultsDir)) {
            return res.json({
                status: 'success',
                message: 'No results directory found',
                files: []
            });
        }
        
        const files = fs.readdirSync(resultsDir)
            .filter(file => file.startsWith('downtime_result_') && file.endsWith('.json'))
            .map(file => {
                const stats = fs.statSync(path.join(resultsDir, file));
                return {
                    filename: file,
                    created: stats.birthtime,
                    size: stats.size
                };
            })
            .sort((a, b) => b.created - a.created);
        
        res.json({
            status: 'success',
            message: 'Result files retrieved',
            files: files
        });
        
    } catch (error) {
        res.status(500).json({
            status: 'error',
            message: 'Failed to list result files',
            error: error.message
        });
    }
});

// Start server
app.listen(PORT, () => {
    console.log('Downtime Aggregation API Server Started');
    console.log(`Server running at: http://localhost:${PORT}`);
    console.log('\n Available Endpoints:');
    console.log(`   GET  /api/health                 - Health check`);
    console.log(`   POST /api/downtime-aggregation   - Process downtime aggregation`);
    console.log(`   GET  /api/merge-visualization    - View merge process details`);
    console.log(`   GET  /api/results                - List saved results`);
    console.log('\n Required Files:');
    console.log(`   - status.json`);
    console.log(`   - manual_status.json`);
    console.log('\n Usage Example:');
    console.log(`   curl -X POST http://localhost:${PORT}/api/downtime-aggregation`);
});

module.exports = app;