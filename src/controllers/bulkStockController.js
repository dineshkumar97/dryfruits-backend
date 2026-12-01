
import BulkStock from "../models/BulkStock.js";

// GET ALL BULK STOCK
export const getBulkStock = async (req, res, next) => {
    try {
        const stocks = await BulkStock.find()
            .sort({ updatedAt: -1 });

        const totalProducts = stocks.length;

        const totalAvailableGrams = stocks.reduce(
            (total, item) => total + item.availableGrams,
            0
        );

        const totalStockValue = stocks.reduce(
            (total, item) => total + item.totalCostValue,
            0
        );

        return res.status(200).json({
            message: "Bulk stock fetched successfully.",

            summary: {
                totalProducts,
                totalAvailableGrams,
                totalAvailableKg: totalAvailableGrams / 1000,
                totalStockValue
            },

            data: stocks
        });

    } catch (error) {
        next(error);
    }
};
