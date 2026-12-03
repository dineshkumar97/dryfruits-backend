
import mongoose from "mongoose";
import BulkPurchase from "../models/BulkPurchase.js";
import BulkStock from "../models/BulkStock.js";
import PackagingBatch from "../models/PackagingBatch.js";

const getProductKey = (category, productName) =>
    `${category.trim().toLowerCase()}::${productName.trim().toLowerCase()}`;

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createHttpError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const roundMoney = (value) =>
    Math.round((value + Number.EPSILON) * 100) / 100;

const roundGrams = (value) =>
    Math.round((value + Number.EPSILON) * 1000) / 1000;

const getPurchasesForProduct = async (
    productName,
    category,
    session
) => {
    return BulkPurchase.find({
        productName: {
            $regex: `^${escapeRegex(productName.trim())}$`,
            $options: "i"
        },
        category: {
            $regex: `^${escapeRegex(category.trim())}$`,
            $options: "i"
        }
    }).session(session);
};

// Recalculate raw stock while preserving historical packaging
// and inventory adjustment records.
const recalculateBulkStock = async (
    bulkStock,
    purchases,
    session
) => {
    const packagingBatches = await PackagingBatch.find({
        bulkStockId: bulkStock._id
    }).session(session);

    const totalPurchasedGrams = purchases.reduce(
        (total, item) =>
            total + Number(item.quantityGrams || 0),
        0
    );

    const totalPurchaseCost = purchases.reduce(
        (total, item) =>
            total + Number(item.totalPurchaseCost || 0),
        0
    );

    const totalPackagedGrams = packagingBatches.reduce(
        (total, batch) =>
            total + Number(batch.totalGramsUsed || 0),
        0
    );

    const totalPackagingCost = packagingBatches.reduce(
        (total, batch) =>
            total + Number(batch.totalPackagingCost || 0),
        0
    );

    const adjustments = Array.isArray(bulkStock.adjustments)
        ? bulkStock.adjustments
        : [];

    const adjustmentGrams = adjustments.reduce(
        (total, item) => {
            const quantity = Number(item.quantityGrams || 0);

            if (item.adjustmentType === "INCREASE") {
                return total + quantity;
            }

            if (item.adjustmentType === "DECREASE") {
                return total - quantity;
            }

            return total;
        },
        0
    );

    const adjustmentValue = adjustments.reduce(
        (total, item) => {
            const value = Number(item.adjustmentValue || 0);

            if (item.adjustmentType === "INCREASE") {
                return total + value;
            }

            if (item.adjustmentType === "DECREASE") {
                return total - value;
            }

            return total;
        },
        0
    );

    const availableGrams = roundGrams(
        totalPurchasedGrams -
        totalPackagedGrams +
        adjustmentGrams
    );

    const totalCostValue = roundMoney(
        totalPurchaseCost -
        totalPackagingCost +
        adjustmentValue
    );

    if (availableGrams < 0) {
        throw createHttpError(
            `Cannot make this purchase change. Packaging and adjustments have consumed more material than the corrected purchases provide. Required quantity: ${roundGrams(
                totalPackagedGrams - adjustmentGrams
            )} grams. Corrected purchase quantity: ${roundGrams(
                totalPurchasedGrams
            )} grams.`,
            409
        );
    }

    if (totalCostValue < -0.01) {
        throw createHttpError(
            "Cannot make this purchase change. The corrected purchase cost is lower than the cost already assigned to packaged or adjusted stock.",
            409
        );
    }

    const finalGrams = Math.max(0, availableGrams);
    const finalCost = Math.max(0, totalCostValue);

    if (
        finalGrams === 0 &&
        purchases.length === 0 &&
        packagingBatches.length === 0 &&
        adjustments.length === 0
    ) {
        await BulkStock.deleteOne({
            _id: bulkStock._id
        }).session(session);

        return null;
    }

    bulkStock.availableGrams = finalGrams;
    bulkStock.totalCostValue = finalCost;

    bulkStock.averageCostPerGram = finalGrams > 0
        ? finalCost / finalGrams
        : 0;

    await bulkStock.save({ session });

    return bulkStock;
};


// CREATE BULK PURCHASE
export const createBulkPurchase = async (req, res, next) => {
    let session;

    try {
        const {
            productName,
            category,
            supplierName,
            quantityKg,
            totalPurchaseCost,
            purchaseDate,
            notes
        } = req.body;

        if (
            typeof productName !== "string" ||
            !productName.trim() ||
            typeof category !== "string" ||
            !category.trim()
        ) {
            return res.status(400).json({
                message: "Product name and category are required."
            });
        }

        const kg = Number(quantityKg);
        const cost = Number(totalPurchaseCost);

        if (!Number.isFinite(kg) || kg <= 0) {
            return res.status(400).json({
                message: "Enter a valid purchase quantity in KG."
            });
        }

        if (!Number.isFinite(cost) || cost <= 0) {
            return res.status(400).json({
                message: "Enter a valid purchase cost."
            });
        }

        const parsedDate = purchaseDate
            ? new Date(purchaseDate)
            : new Date();

        if (Number.isNaN(parsedDate.getTime())) {
            return res.status(400).json({
                message: "Enter a valid purchase date."
            });
        }

        const quantityGrams = roundGrams(kg * 1000);

        if (quantityGrams < 1) {
            return res.status(400).json({
                message: "Purchase quantity is too small."
            });
        }

        const normalizedName = productName.trim();
        const normalizedCategory = category.trim();

        const productKey = getProductKey(
            normalizedCategory,
            normalizedName
        );

        const costPerGram = cost / quantityGrams;
        const costPerKg = cost / kg;

        const purchaseNumber =
            `BP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

        session = await mongoose.startSession();

        let createdPurchase;
        let updatedBulkStock;

        await session.withTransaction(async () => {
            let bulkStock = await BulkStock.findOne({
                productKey
            }).session(session);

            if (bulkStock) {
                const newAvailableGrams =
                    Number(bulkStock.availableGrams) + quantityGrams;

                const newTotalCost = roundMoney(
                    Number(bulkStock.totalCostValue) + cost
                );

                bulkStock.availableGrams = roundGrams(
                    newAvailableGrams
                );

                bulkStock.totalCostValue = newTotalCost;

                bulkStock.averageCostPerGram =
                    newTotalCost / newAvailableGrams;

                await bulkStock.save({ session });
            } else {
                const [newStock] = await BulkStock.create([{
                    productName: normalizedName,
                    category: normalizedCategory,
                    productKey,
                    availableGrams: quantityGrams,
                    totalCostValue: roundMoney(cost),
                    averageCostPerGram: costPerGram,
                    averageCostPerKg: costPerKg,
                }], { session });

                bulkStock = newStock;
            }

            const [purchase] = await BulkPurchase.create([{
                purchaseNumber,
                productName: normalizedName,
                category: normalizedCategory,
                supplierName: supplierName || "",
                quantityKg: kg,
                quantityGrams,
                remainingGrams: quantityGrams,
                totalPurchaseCost: cost,
                costPerGram,
                costPerKg,
                purchaseDate: parsedDate,
                notes: notes || "",
                createdBy: req.user?.id || req.user?._id || null
            }], { session });

            createdPurchase = purchase;
            updatedBulkStock = bulkStock;
        });

        return res.status(201).json({
            message: "Bulk purchase recorded and raw stock updated successfully.",
            data: {
                purchase: createdPurchase,
                bulkStock: updatedBulkStock
            }
        });

    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({
                message: error.message
            });
        }

        next(error);
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};


// GET BULK PURCHASE HISTORY
export const getBulkPurchases = async (req, res, next) => {
    try {
        const purchases = await BulkPurchase.find()
            .sort({
                purchaseDate: -1,
                createdAt: -1
            })
            .lean();

        return res.status(200).json({
            message: "Bulk purchases fetched successfully.",

            summary: {
                totalPurchases: purchases.length,

                totalQuantityKg: purchases.reduce(
                    (total, item) =>
                        total + Number(item.quantityKg || 0),
                    0
                ),

                totalPurchaseCost: purchases.reduce(
                    (total, item) =>
                        total + Number(item.totalPurchaseCost || 0),
                    0
                ),

                totalAvailableGrams: purchases.reduce(
                    (total, item) =>
                        total + Number(item.remainingGrams || 0),
                    0
                )
            },

            data: purchases.map(purchase => ({
                ...purchase,
                availableGrams: Number(purchase.remainingGrams || 0)
            }))
        });

    } catch (error) {
        next(error);
    }
};


// UPDATE BULK PURCHASE

export const updateBulkPurchase = async (req, res, next) => {
    let session;

    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid purchase ID."
            });
        }

        const {
            productName,
            category,
            supplierName,
            quantityKg,
            totalPurchaseCost,
            purchaseDate,
            notes
        } = req.body;

        session = await mongoose.startSession();

        let updatedPurchase;
        let updatedBulkStock;

        await session.withTransaction(async () => {

            // 1. Find existing purchase.
            const purchase = await BulkPurchase.findById(id)
                .session(session);

            if (!purchase) {
                throw createHttpError(
                    "Bulk purchase not found.",
                    404
                );
            }

            // 2. Prevent changing product identity.
            if (
                productName !== undefined &&
                (
                    typeof productName !== "string" ||
                    productName.trim().toLowerCase() !==
                    purchase.productName.trim().toLowerCase()
                )
            ) {
                throw createHttpError(
                    "Product name cannot be changed.",
                    400
                );
            }

            if (
                category !== undefined &&
                (
                    typeof category !== "string" ||
                    category.trim().toLowerCase() !==
                    purchase.category.trim().toLowerCase()
                )
            ) {
                throw createHttpError(
                    "Category cannot be changed.",
                    400
                );
            }

            // 3. Find matching raw stock.
            const productKey = getProductKey(
                purchase.category,
                purchase.productName
            );

            const bulkStock = await BulkStock.findOne({
                productKey
            }).session(session);

            if (!bulkStock) {
                throw createHttpError(
                    "Raw stock record not found.",
                    404
                );
            }

            // 4. Validate quantity and cost.
            const kg = Number(
                quantityKg !== undefined
                    ? quantityKg
                    : purchase.quantityKg
            );

            const cost = Number(
                totalPurchaseCost !== undefined
                    ? totalPurchaseCost
                    : purchase.totalPurchaseCost
            );

            if (!Number.isFinite(kg) || kg <= 0) {
                throw createHttpError(
                    "Enter a valid purchase quantity."
                );
            }

            if (!Number.isFinite(cost) || cost <= 0) {
                throw createHttpError(
                    "Enter a valid purchase cost."
                );
            }

            const grams = roundGrams(kg * 1000);

            if (!Number.isSafeInteger(grams) || grams <= 0) {
                throw createHttpError(
                    "Invalid purchase quantity in grams."
                );
            }

            // 5. Calculate previously consumed quantity.
            const oldQuantityGrams = Number(
                purchase.quantityGrams
            );

            const oldRemainingGrams = Number(
                purchase.remainingGrams
            );

            if (
                !Number.isFinite(oldQuantityGrams) ||
                !Number.isFinite(oldRemainingGrams) ||
                oldRemainingGrams < 0 ||
                oldRemainingGrams > oldQuantityGrams
            ) {
                throw createHttpError(
                    "Existing purchase stock is invalid. Reconcile this purchase before editing.",
                    409
                );
            }

            const consumedGrams = roundGrams(
                oldQuantityGrams - oldRemainingGrams
            );

            // 6. Do not reduce below already-consumed stock.
            if (grams < consumedGrams) {
                throw createHttpError(
                    `Cannot reduce purchase below consumed quantity. Already consumed: ${consumedGrams}g.`,
                    400
                );
            }

            // 7. Update purchase remaining quantity.
            const newRemainingGrams = roundGrams(
                grams - consumedGrams
            );

            purchase.quantityKg = kg;
            purchase.quantityGrams = grams;
            purchase.remainingGrams = newRemainingGrams;

            purchase.totalPurchaseCost = cost;
            purchase.costPerGram = cost / grams;
            purchase.costPerKg = cost / kg;

            if (purchaseDate !== undefined) {
                const parsedDate = new Date(purchaseDate);

                if (Number.isNaN(parsedDate.getTime())) {
                    throw createHttpError(
                        "Enter a valid purchase date."
                    );
                }

                purchase.purchaseDate = parsedDate;
            }

            if (supplierName !== undefined) {
                purchase.supplierName = supplierName;
            }

            if (notes !== undefined) {
                purchase.notes = notes;
            }

            await purchase.save({ session });

            // 8. Get all purchases for this product.
            const purchases = await BulkPurchase.find({
                productName: purchase.productName,
                category: purchase.category
            }).session(session);

            // 9. Recalculate total available raw stock.
            let totalAvailableGrams = 0;
            let totalRemainingValue = 0;

            for (const item of purchases) {

                const remaining = Number(
                    item.remainingGrams
                );

                const itemCostPerGram = Number(
                    item.costPerGram
                );

                if (
                    !Number.isFinite(remaining) ||
                    remaining < 0 ||
                    !Number.isFinite(itemCostPerGram) ||
                    itemCostPerGram < 0
                ) {
                    throw createHttpError(
                        "Invalid purchase stock or cost. Please reconcile inventory.",
                        409
                    );
                }

                totalAvailableGrams += remaining;

                totalRemainingValue +=
                    remaining * itemCostPerGram;
            }

            totalAvailableGrams = roundGrams(
                totalAvailableGrams
            );

            totalRemainingValue = roundMoney(
                totalRemainingValue
            );

            // 10. Synchronize BulkStock.
            bulkStock.availableGrams = totalAvailableGrams;

            bulkStock.totalCostValue = totalRemainingValue;

            bulkStock.averageCostPerGram =
                totalAvailableGrams > 0
                    ? totalRemainingValue / totalAvailableGrams
                    : 0;

            await bulkStock.save({ session });

            updatedPurchase = purchase;
            updatedBulkStock = bulkStock;
        });

        return res.status(200).json({
            message: "Bulk purchase updated successfully.",
            data: {
                purchase: updatedPurchase,
                bulkStock: updatedBulkStock
            }
        });

    } catch (error) {

        console.error("UPDATE BULK PURCHASE ERROR:", error);

        if (error.statusCode) {
            return res.status(error.statusCode).json({
                message: error.message
            });
        }

        return next(error);

    } finally {

        if (session) {
            await session.endSession();
        }
    }
};



// DELETE BULK PURCHASE
export const deleteBulkPurchase = async (req, res, next) => {
    let session;

    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid purchase ID."
            });
        }

        session = await mongoose.startSession();

        let deletedPurchase;
        let updatedBulkStock;

        await session.withTransaction(async () => {
            const purchase = await BulkPurchase.findById(id)
                .session(session);

            if (!purchase) {
                throw createHttpError(
                    "Bulk purchase not found.",
                    404
                );
            }

            const productKey = getProductKey(
                purchase.category,
                purchase.productName
            );

            const bulkStock = await BulkStock.findOne({
                productKey
            }).session(session);

            if (!bulkStock) {
                throw createHttpError(
                    "Raw stock record is missing. Purchase cannot be deleted safely.",
                    409
                );
            }

            const purchases = await getPurchasesForProduct(
                purchase.productName,
                purchase.category,
                session
            );

            const remainingPurchases = purchases.filter(
                item =>
                    item._id.toString() !== purchase._id.toString()
            );

            updatedBulkStock = await recalculateBulkStock(
                bulkStock,
                remainingPurchases,
                session
            );

            await BulkPurchase.deleteOne({
                _id: purchase._id
            }).session(session);

            deletedPurchase = purchase;
        });

        return res.status(200).json({
            message: "Bulk purchase deleted successfully.",
            data: {
                deletedPurchase,
                bulkStock: updatedBulkStock
            }
        });

    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({
                message: error.message
            });
        }

        next(error);
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};


// CREATE RAW STOCK INVENTORY ADJUSTMENT
export const createBulkStockAdjustment = async (req, res, next) => {
    let session;

    try {
        const { id } = req.params;

        const {
            adjustmentType,
            quantityGrams,
            unitCostPerGram,
            reason,
            notes
        } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid raw stock ID."
            });
        }

        if (!["INCREASE", "DECREASE"].includes(adjustmentType)) {
            return res.status(400).json({
                message: "Select a valid adjustment type."
            });
        }

        const quantity = Number(quantityGrams);

        if (!Number.isFinite(quantity) || quantity <= 0) {
            return res.status(400).json({
                message: "Enter a valid adjustment quantity in grams."
            });
        }

        const allowedReasons = [
            "DAMAGED",
            "EXPIRED",
            "WASTAGE",
            "STOCK_CORRECTION",
            "FOUND_STOCK",
            "OTHER"
        ];

        if (!allowedReasons.includes(reason)) {
            return res.status(400).json({
                message: "Select a valid adjustment reason."
            });
        }

        if (notes !== undefined && typeof notes !== "string") {
            return res.status(400).json({
                message: "Notes must be text."
            });
        }

        if (typeof notes === "string" && notes.length > 500) {
            return res.status(400).json({
                message: "Notes cannot exceed 500 characters."
            });
        }

        let additionalCost = 0;

        if (adjustmentType === "INCREASE") {
            additionalCost = Number(unitCostPerGram);

            if (
                unitCostPerGram === undefined ||
                unitCostPerGram === null ||
                unitCostPerGram === "" ||
                !Number.isFinite(additionalCost) ||
                additionalCost < 0
            ) {
                return res.status(400).json({
                    message: "Enter a valid cost per gram for additional stock."
                });
            }
        }

        session = await mongoose.startSession();

        let updatedBulkStock;
        let adjustmentRecord;

        await session.withTransaction(async () => {
            const bulkStock = await BulkStock.findById(id)
                .session(session);

            if (!bulkStock) {
                throw createHttpError(
                    "Raw stock record not found.",
                    404
                );
            }

            const stockBefore = bulkStock.availableGrams;
            const valueBefore = bulkStock.totalCostValue;
            const averageBefore = bulkStock.averageCostPerGram;

            let stockAfter;
            let valueAfter;
            let adjustmentValue;

            if (adjustmentType === "DECREASE") {
                if (quantity > stockBefore) {
                    throw createHttpError(
                        `Insufficient raw stock. Available stock is ${stockBefore} grams.`,
                        400
                    );
                }

                stockAfter = roundGrams(
                    stockBefore - quantity
                );

                if (stockAfter === 0) {
                    adjustmentValue = roundMoney(valueBefore);
                    valueAfter = 0;
                } else {
                    adjustmentValue = roundMoney(
                        quantity * averageBefore
                    );

                    valueAfter = roundMoney(
                        valueBefore - adjustmentValue
                    );
                }

            } else {
                adjustmentValue = roundMoney(
                    quantity * additionalCost
                );

                stockAfter = roundGrams(
                    stockBefore + quantity
                );

                valueAfter = roundMoney(
                    valueBefore + adjustmentValue
                );
            }

            const averageAfter = stockAfter > 0
                ? valueAfter / stockAfter
                : 0;

            bulkStock.availableGrams = stockAfter;
            bulkStock.totalCostValue = valueAfter;
            bulkStock.averageCostPerGram = averageAfter;

            if (!Array.isArray(bulkStock.adjustments)) {
                bulkStock.adjustments = [];
            }

            bulkStock.adjustments.push({
                adjustmentType,
                quantityGrams: quantity,
                adjustmentValue,
                reason,
                notes: (notes || "").trim(),
                stockBeforeGrams: stockBefore,
                stockAfterGrams: stockAfter,
                stockValueBefore: valueBefore,
                stockValueAfter: valueAfter,
                averageCostBefore: averageBefore,
                averageCostAfter: averageAfter,
                createdBy: req.user?.id || req.user?._id || null
            });

            await bulkStock.save({ session });

            adjustmentRecord = bulkStock.adjustments[
                bulkStock.adjustments.length - 1
            ];

            updatedBulkStock = bulkStock;
        });

        return res.status(201).json({
            message: "Raw stock inventory adjusted successfully.",
            data: {
                adjustment: adjustmentRecord,
                bulkStock: updatedBulkStock
            }
        });

    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({
                message: error.message
            });
        }

        next(error);
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};
