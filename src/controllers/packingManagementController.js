
import {
    getAdminProducts
} from "./productController.js";

import {
    getBulkStock
} from "./bulkStockController.js";

import {
    getInventory,
    getPackagingHistory
} from "./inventoryController.js";

// =====================================
// REUSE EXISTING CONTROLLER
// =====================================

const executeController = (controller, req) => {

    return new Promise((resolve, reject) => {

        let statusCode = 200;

        const mockResponse = {

            status(code) {
                statusCode = code;
                return this;
            },

            json(data) {

                if (statusCode >= 400) {

                    const error = new Error(
                        data?.message || "Request failed."
                    );

                    error.status = statusCode;

                    return reject(error);
                }

                resolve(data);

                return this;
            }

        };

        const mockNext = (error) => {

            if (error) {
                reject(error);
            }

        };

        Promise.resolve(
            controller(req, mockResponse, mockNext)
        ).catch(reject);

    });

};

// =====================================
// PACKING MANAGEMENT - SINGLE API
// =====================================

export const getPackingManagementData = async (
    req,
    res,
    next
) => {

    try {

        // Execute existing controllers in parallel.
        // Existing database queries and calculations are reused.

        const [
            productsResponse,
            inventoryResponse,
            bulkStockResponse,
            packagingResponse
        ] = await Promise.all([

            executeController(getAdminProducts, req),

            executeController(getInventory, req),

            executeController(getBulkStock, req),

            executeController(getPackagingHistory, req)

        ]);

        // Get packing history for the selected date.
        const packingHistory = packagingResponse.data || [];

        // If no packing records exist for the selected date,
        // return empty data for every section.
        if (packingHistory.length === 0) {

            return res.status(200).json({

                message: "No packing records found for the selected date.",

                products: [],

                rawStock: [],

                rawStockSummary: {
                    totalProducts: 0,
                    totalAvailableGrams: 0,
                    totalAvailableKg: 0,
                    totalStockValue: 0
                },

                packedInventory: [],

                inventorySummary: {
                    totalProducts: 0,
                    totalPacks: 0,
                    totalAvailablePacks: 0,
                    totalReturnedPacks: 0,
                    totalSoldOrRemovedPacks: 0,
                    totalAvailableGrams: 0,
                    totalBatches: 0
                },

                packingHistory: [],

                reportSummary: {
                    totalBatches: 0,
                    totalPacks: 0,
                    totalGramsUsed: 0,
                    totalPackagingCost: 0
                }

            });

        }

        // Packing records exist: return the original controller data.
        return res.status(200).json({

            message: "Packing management data fetched successfully.",

            products: productsResponse.data || [],

            rawStock: bulkStockResponse.data || [],

            rawStockSummary: bulkStockResponse.summary || {},

            packedInventory: inventoryResponse.data || [],

            inventorySummary: inventoryResponse.summary || {},

            packingHistory,

            reportSummary: packagingResponse.summary || {}

        });

    } catch (error) {

        next(error);

    }

};
