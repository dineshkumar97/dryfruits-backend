
import mongoose from "mongoose";
import Product from "../models/Product.js";
import BulkStock from "../models/BulkStock.js";
import PackagingBatch from "../models/PackagingBatch.js";

const WEIGHT_IN_GRAMS = {
    "50g": 50,
    "100g": 100,
    "250g": 250,
    "500g": 500,
    "1kg": 1000
};

const createHttpError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const roundMoney = (value) =>
    Math.round((value + Number.EPSILON) * 100) / 100;

const roundGrams = (value) =>
    Math.round((value + Number.EPSILON) * 1000) / 1000;


// =====================================
// GET PACKAGED PRODUCT INVENTORY
// Reuse PackagingBatch collection
// Show ONLY packaged products
// =====================================


export const getInventory = async (req, res, next) => {
    try {
        const inventory = await PackagingBatch.aggregate([
            // Group packaging batches by product
            {
                $group: {
                    _id: "$productId",

                    productName: {
                        $first: "$productName"
                    },

                    category: {
                        $first: "$category"
                    },

                    weight: {
                        $first: "$weight"
                    },

                    totalPacks: {
                        $sum: "$numberOfPacks"
                    },

                    availablePacks: {
                        $sum: "$remainingPacks"
                    },

                    // Calculate total available weight from all batches
                    totalAvailableGrams: {
                        $sum: {
                            $multiply: [
                                "$remainingPacks",
                                "$gramsPerPack"
                            ]
                        }
                    },

                    totalPackagingCost: {
                        $sum: "$totalPackagingCost"
                    },

                    batchCount: {
                        $sum: 1
                    },

                    latestPackagingDate: {
                        $max: "$packagingDate"
                    },

                    // Preserve all packaging batch details
                    productInventoryDetails: {
                        $push: {
                            _id: "$_id",
                            batchNumber: "$batchNumber",
                            productId: "$productId",
                            bulkStockId: "$bulkStockId",
                            productName: "$productName",
                            category: "$category",
                            weight: "$weight",
                            gramsPerPack: "$gramsPerPack",
                            numberOfPacks: "$numberOfPacks",
                            remainingPacks: "$remainingPacks",
                            totalGramsUsed: "$totalGramsUsed",
                            averageCostPerGram: "$averageCostPerGram",
                            costPerPack: "$costPerPack",
                            totalPackagingCost: "$totalPackagingCost",
                            packagingDate: "$packagingDate",
                            createdAt: "$createdAt",
                            updatedAt: "$updatedAt"
                        }
                    }
                }
            },

            // Match product details
            {
                $lookup: {
                    from: Product.collection.name,
                    localField: "_id",
                    foreignField: "_id",
                    as: "product"
                }
            },

            {
                $unwind: {
                    path: "$product",
                    preserveNullAndEmptyArrays: true
                }
            },

            // Prepare final inventory response
            {
                $project: {
                    _id: 1,
                    productName: 1,
                    category: 1,
                    weight: 1,

                    totalPacks: 1,
                    availablePacks: 1,
                    totalAvailableGrams: 1,
                    totalPackagingCost: 1,
                    batchCount: 1,
                    latestPackagingDate: 1,

                    productInventoryDetails: 1,

                    sellingPrice: {
                        $ifNull: ["$product.price", 0]
                    },

                    purchaseCost: {
                        $ifNull: ["$product.purchaseCost", 0]
                    },

                    status: {
                        $cond: [
                            {
                                $gt: ["$availablePacks", 0]
                            },
                            "IN_STOCK",
                            "OUT_OF_STOCK"
                        ]
                    }
                }
            },

            {
                $sort: {
                    latestPackagingDate: -1
                }
            }
        ]);

        // Inventory summary
        return res.status(200).json({
            message: "Packaged inventory fetched successfully.",

            summary: {
                totalProducts: inventory.length,

                totalPacks: inventory.reduce(
                    (total, item) =>
                        total + Number(item.totalPacks || 0),
                    0
                ),

                totalAvailablePacks: inventory.reduce(
                    (total, item) =>
                        total + Number(item.availablePacks || 0),
                    0
                ),

                totalAvailableGrams: inventory.reduce(
                    (total, item) =>
                        total + Number(item.totalAvailableGrams || 0),
                    0
                ),

                totalBatches: inventory.reduce(
                    (total, item) =>
                        total + Number(item.batchCount || 0),
                    0
                )
            },

            data: inventory
        });

    } catch (error) {
        next(error);
    }
};


// =====================================
// UPDATE PRODUCT SALEABLE STOCK
// =====================================
export const updateStock = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { stock } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const quantity = Number(stock);

        if (
            stock === undefined ||
            stock === null ||
            !Number.isSafeInteger(quantity) ||
            quantity < 0
        ) {
            return res.status(400).json({
                message: "Enter a valid whole-number stock quantity."
            });
        }

        const product = await Product.findByIdAndUpdate(
            id,
            {
                $set: {
                    stock: quantity
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!product) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        return res.status(200).json({
            message: "Product stock corrected successfully.",
            data: product
        });

    } catch (error) {
        next(error);
    }
};


// =====================================
// ADJUST PRODUCT SALEABLE STOCK
// =====================================
export const adjustStock = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { quantity, operation } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const adjustmentQuantity = Number(quantity);

        if (
            quantity === undefined ||
            !Number.isSafeInteger(adjustmentQuantity) ||
            adjustmentQuantity <= 0
        ) {
            return res.status(400).json({
                message: "Enter a valid whole-number adjustment quantity."
            });
        }

        if (!["INCREASE", "DECREASE"].includes(operation)) {
            return res.status(400).json({
                message: "Operation must be INCREASE or DECREASE."
            });
        }

        const filter = {
            _id: id
        };

        if (operation === "DECREASE") {
            filter.stock = {
                $gte: adjustmentQuantity
            };
        }

        const product = await Product.findOneAndUpdate(
            filter,
            {
                $inc: {
                    stock: operation === "INCREASE"
                        ? adjustmentQuantity
                        : -adjustmentQuantity
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!product) {
            const exists = await Product.exists({
                _id: id
            });

            return res.status(exists ? 400 : 404).json({
                message: exists
                    ? "Insufficient stock available."
                    : "Product not found."
            });
        }

        return res.status(200).json({
            message: "Saleable stock adjusted successfully.",
            data: product
        });

    } catch (error) {
        next(error);
    }
};




// =====================================
// GET PACKAGING HISTORY
// =====================================
export const getPackagingHistory = async (req, res, next) => {
    try {
        const batches = await PackagingBatch.find()
            .populate(
                "productId",
                "name category weight price purchaseCost"
            )
            .populate(
                "bulkStockId",
                "productName category"
            )
            .sort({
                packagingDate: -1,
                createdAt: -1
            });

        return res.status(200).json({
            message: "Packaging history fetched successfully.",

            summary: {
                totalBatches: batches.length,

                totalPacks: batches.reduce(
                    (total, batch) =>
                        total + Number(batch.numberOfPacks || 0),
                    0
                ),

                totalGramsUsed: batches.reduce(
                    (total, batch) =>
                        total + Number(batch.totalGramsUsed || 0),
                    0
                ),

                totalPackagingCost: batches.reduce(
                    (total, batch) =>
                        total + Number(batch.totalPackagingCost || 0),
                    0
                )
            },

            data: batches
        });

    } catch (error) {
        next(error);
    }
};

// =====================================
// CREATE PACKAGING
// =====================================
export const createPackaging = async (req, res, next) => {
    let session;

    try {
        const { productId, numberOfPacks } = req.body;

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({
                message: "Please select a valid product."
            });
        }

        const packs = Number(numberOfPacks);

        if (!Number.isSafeInteger(packs) || packs <= 0) {
            return res.status(400).json({
                message: "Enter a valid whole number of packs."
            });
        }

        session = await mongoose.startSession();

        let result;

        await session.withTransaction(async () => {

            // Find selected product variant.
            const product = await Product.findById(productId)
                .session(session);

            if (!product) {
                throw createHttpError(
                    "Product not found.",
                    404
                );
            }

            if (!product.active) {
                throw createHttpError(
                    "Cannot package an inactive product."
                );
            }

            const gramsPerPack = WEIGHT_IN_GRAMS[product.weight];

            if (!gramsPerPack) {
                throw createHttpError(
                    "Invalid product weight."
                );
            }

            const totalGramsUsed = gramsPerPack * packs;

            if (!Number.isSafeInteger(totalGramsUsed)) {
                throw createHttpError(
                    "Packaging quantity is too large."
                );
            }

            const productKey =
                `${product.category.trim().toLowerCase()}::${product.name.trim().toLowerCase()}`;

            // Find raw stock.
            const bulkStock = await BulkStock.findOne({
                productKey
            }).session(session);

            if (!bulkStock) {
                throw createHttpError(
                    "Matching raw bulk stock not found.",
                    404
                );
            }

            const availableGrams = Number(
                bulkStock.availableGrams
            );

            const averageCostPerGram = Number(
                bulkStock.averageCostPerGram
            );

            const totalCostValue = Number(
                bulkStock.totalCostValue
            );

            if (
                !Number.isFinite(availableGrams) ||
                !Number.isFinite(averageCostPerGram) ||
                !Number.isFinite(totalCostValue) ||
                availableGrams < 0 ||
                averageCostPerGram < 0 ||
                totalCostValue < 0
            ) {
                throw createHttpError(
                    "Raw stock contains invalid inventory values.",
                    409
                );
            }

            if (availableGrams < totalGramsUsed) {
                throw createHttpError(
                    `Insufficient raw stock. Available: ${availableGrams}g. Required: ${totalGramsUsed}g.`,
                    400
                );
            }

            // Weighted average cost calculation.
            const costPerPack = roundMoney(
                averageCostPerGram * gramsPerPack
            );

            const totalPackagingCost = roundMoney(
                averageCostPerGram * totalGramsUsed
            );

            // Calculate remaining raw stock.
            const remainingGrams = roundGrams(
                availableGrams - totalGramsUsed
            );

            const remainingValue = roundMoney(
                Math.max(0, totalCostValue - totalPackagingCost)
            );

            // Update raw stock.
            bulkStock.availableGrams = remainingGrams;

            bulkStock.totalCostValue = remainingGrams === 0
                ? 0
                : remainingValue;

            bulkStock.averageCostPerGram = remainingGrams === 0
                ? 0
                : bulkStock.totalCostValue / remainingGrams;

            await bulkStock.save({
                session
            });

            // Increase existing saleable product stock.
            product.stock = Number(product.stock || 0) + packs;

            if (!Number.isSafeInteger(product.stock)) {
                throw createHttpError(
                    "Saleable stock quantity is too large."
                );
            }

            await product.save({
                session
            });

            // Create packaging history.
            const batchNumber =
                `PK-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

            const [batch] = await PackagingBatch.create([{
                batchNumber,
                productId: product._id,
                bulkStockId: bulkStock._id,
                productName: product.name,
                category: product.category,
                weight: product.weight,
                gramsPerPack,
                numberOfPacks: packs,
                remainingPacks: packs,
                totalGramsUsed,
                averageCostPerGram,
                costPerPack,
                totalPackagingCost,
                packagingDate: new Date()
            }], {
                session
            });

            result = {
                batch,
                product,
                bulkStock
            };
        });

        return res.status(201).json({
            message: "Packaging completed successfully.",
            data: result
        });

    } catch (error) {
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

// =====================================
// UPDATE PACKAGED STOCK AND RETURN
// REDUCED QUANTITY TO RAW MATERIAL
// =====================================

export const updatePackagedStock = async (req, res, next) => {
    let session;

    try {
        const { id } = req.params;
        const { stock } = req.body;

        // 1. Validate product ID
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        // 2. Validate stock quantity
        const newStock = Number(stock);

        if (
            stock === undefined ||
            stock === null ||
            String(stock).trim() === "" ||
            !Number.isSafeInteger(newStock) ||
            newStock < 0
        ) {
            return res.status(400).json({
                message: "Enter a valid whole-number stock quantity."
            });
        }

        session = await mongoose.startSession();

        let result;

        await session.withTransaction(async () => {

            // 3. Find product
            const product = await Product.findById(id).session(session);

            if (!product) {
                throw createHttpError("Product not found.", 404);
            }

            if (!product.active) {
                throw createHttpError(
                    "Cannot adjust stock for an inactive product."
                );
            }

            // 4. Find existing packaging batches (FIFO)
            const batches = await PackagingBatch.find({
                productId: product._id,
                remainingPacks: { $gt: 0 }
            })
                .sort({
                    packagingDate: 1,
                    createdAt: 1
                })
                .session(session);

            // Packaging batches are the source of truth
            const currentStock = batches.reduce(
                (total, batch) =>
                    total + Number(batch.remainingPacks || 0),
                0
            );

            // No change
            if (newStock === currentStock) {
                product.stock = currentStock;
                await product.save({ session });

                result = {
                    action: "NO_CHANGE",
                    product,
                    previousStock: currentStock,
                    newStock,
                    adjustedGrams: 0,
                    adjustedValue: 0,
                    rawMaterialUpdates: [],
                    batch: null
                };

                return;
            }

            // =================================================
            // 5. INCREASE PACKAGED STOCK
            // =================================================
            if (newStock > currentStock) {

                const packsToAdd = newStock - currentStock;

                const gramsPerPack = WEIGHT_IN_GRAMS[product.weight];

                if (!gramsPerPack) {
                    throw createHttpError(
                        "Invalid product weight."
                    );
                }

                const totalGramsUsed = gramsPerPack * packsToAdd;

                if (!Number.isSafeInteger(totalGramsUsed)) {
                    throw createHttpError(
                        "Packaging quantity is too large."
                    );
                }

                // Find matching raw material
                const productKey =
                    `${product.category.trim().toLowerCase()}::${product.name.trim().toLowerCase()}`;

                const bulkStock = await BulkStock.findOne({
                    productKey
                }).session(session);

                if (!bulkStock) {
                    throw createHttpError(
                        "Matching raw bulk stock not found.",
                        404
                    );
                }

                const availableGrams = Number(
                    bulkStock.availableGrams
                );

                const averageCostPerGram = Number(
                    bulkStock.averageCostPerGram
                );

                const totalCostValue = Number(
                    bulkStock.totalCostValue
                );

                if (
                    !Number.isFinite(availableGrams) ||
                    !Number.isFinite(averageCostPerGram) ||
                    !Number.isFinite(totalCostValue) ||
                    availableGrams < 0 ||
                    averageCostPerGram < 0 ||
                    totalCostValue < 0
                ) {
                    throw createHttpError(
                        "Raw stock contains invalid inventory values.",
                        409
                    );
                }

                // Check raw material availability
                if (availableGrams < totalGramsUsed) {
                    throw createHttpError(
                        `Insufficient raw stock. Available: ${availableGrams}g. Required: ${totalGramsUsed}g.`
                    );
                }

                // Use the same cost calculation as createPackaging
                const costPerPack = roundMoney(
                    averageCostPerGram * gramsPerPack
                );

                const totalPackagingCost = roundMoney(
                    averageCostPerGram * totalGramsUsed
                );

                // Calculate remaining raw material
                const remainingGrams = roundGrams(
                    availableGrams - totalGramsUsed
                );

                const remainingValue = roundMoney(
                    Math.max(0, totalCostValue - totalPackagingCost)
                );

                const remainingStockValue = remainingGrams === 0
                    ? 0
                    : remainingValue;

                const averageCostAfter = remainingGrams > 0
                    ? remainingStockValue / remainingGrams
                    : 0;

                // Update raw material stock
                bulkStock.availableGrams = remainingGrams;
                bulkStock.totalCostValue = remainingStockValue;
                bulkStock.averageCostPerGram = averageCostAfter;

                // Record raw material deduction
                bulkStock.adjustments.push({
                    adjustmentType: "DECREASE",
                    quantityGrams: totalGramsUsed,
                    adjustmentValue: totalPackagingCost,
                    reason: "STOCK_CORRECTION",
                    notes: `Used for manual packaged stock increase. Product: ${product.name}, added packs: ${packsToAdd}.`,
                    stockBeforeGrams: availableGrams,
                    stockAfterGrams: remainingGrams,
                    stockValueBefore: totalCostValue,
                    stockValueAfter: remainingStockValue,
                    averageCostBefore: averageCostPerGram,
                    averageCostAfter
                });

                await bulkStock.save({ session });

                // Update packaged product stock
                product.stock = newStock;

                await product.save({ session });

                // Create a new packaging batch
                const batchNumber =
                    `PK-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

                const [batch] = await PackagingBatch.create([{
                    batchNumber,
                    productId: product._id,
                    bulkStockId: bulkStock._id,
                    productName: product.name,
                    category: product.category,
                    weight: product.weight,
                    gramsPerPack,
                    numberOfPacks: packsToAdd,
                    remainingPacks: packsToAdd,
                    totalGramsUsed,
                    averageCostPerGram,
                    costPerPack,
                    totalPackagingCost,
                    packagingDate: new Date()
                }], { session });

                result = {
                    action: "INCREASE",
                    product,
                    previousStock: currentStock,
                    newStock,
                    adjustedGrams: totalGramsUsed,
                    adjustedValue: totalPackagingCost,
                    rawMaterialUpdates: [{
                        productName: bulkStock.productName,
                        quantityGrams: totalGramsUsed,
                        adjustmentValue: totalPackagingCost,
                        availableGrams: remainingGrams
                    }],
                    batch
                };

                return;
            }

            // =================================================
            // 6. DECREASE PACKAGED STOCK (FIFO)
            // =================================================

            let packsToReturn = currentStock - newStock;

            const rawStockUpdates = new Map();

            for (const batch of batches) {

                if (packsToReturn <= 0) {
                    break;
                }

                const availablePacks = Number(batch.remainingPacks);
                const gramsPerPack = Number(batch.gramsPerPack);
                const costPerPack = Number(batch.costPerPack);

                if (
                    !batch.bulkStockId ||
                    !Number.isSafeInteger(availablePacks) ||
                    availablePacks <= 0 ||
                    !Number.isFinite(gramsPerPack) ||
                    gramsPerPack <= 0 ||
                    !Number.isFinite(costPerPack) ||
                    costPerPack < 0
                ) {
                    throw createHttpError(
                        `Invalid packaging batch data for ${batch.batchNumber}.`,
                        409
                    );
                }

                const packsFromBatch = Math.min(
                    availablePacks,
                    packsToReturn
                );

                const returnedGrams =
                    packsFromBatch * gramsPerPack;

                const returnedValue = roundMoney(
                    packsFromBatch * costPerPack
                );

                // Reduce remaining packaged stock
                batch.remainingPacks =
                    availablePacks - packsFromBatch;

                await batch.save({ session });

                // Group by original BulkStock
                const bulkStockId = batch.bulkStockId.toString();

                if (!rawStockUpdates.has(bulkStockId)) {
                    rawStockUpdates.set(bulkStockId, {
                        bulkStockId: batch.bulkStockId,
                        quantityGrams: 0,
                        adjustmentValue: 0
                    });
                }

                const update = rawStockUpdates.get(bulkStockId);

                update.quantityGrams = roundGrams(
                    update.quantityGrams + returnedGrams
                );

                update.adjustmentValue = roundMoney(
                    update.adjustmentValue + returnedValue
                );

                packsToReturn -= packsFromBatch;
            }

            if (packsToReturn > 0) {
                throw createHttpError(
                    "Unable to find enough packaged stock for this adjustment.",
                    409
                );
            }

            // Return raw material to original BulkStock records
            const rawMaterialUpdates = [];

            for (const update of rawStockUpdates.values()) {

                const bulkStock = await BulkStock.findById(
                    update.bulkStockId
                ).session(session);

                if (!bulkStock) {
                    throw createHttpError(
                        "Original raw material stock record not found.",
                        404
                    );
                }

                const stockBeforeGrams = Number(
                    bulkStock.availableGrams
                );

                const stockValueBefore = Number(
                    bulkStock.totalCostValue
                );

                const averageCostBefore = Number(
                    bulkStock.averageCostPerGram
                );

                if (
                    !Number.isFinite(stockBeforeGrams) ||
                    !Number.isFinite(stockValueBefore) ||
                    !Number.isFinite(averageCostBefore) ||
                    stockBeforeGrams < 0 ||
                    stockValueBefore < 0 ||
                    averageCostBefore < 0
                ) {
                    throw createHttpError(
                        "Invalid raw material stock values.",
                        409
                    );
                }

                const stockAfterGrams = roundGrams(
                    stockBeforeGrams + update.quantityGrams
                );

                const stockValueAfter = roundMoney(
                    stockValueBefore + update.adjustmentValue
                );

                const averageCostAfter = stockAfterGrams > 0
                    ? stockValueAfter / stockAfterGrams
                    : 0;

                bulkStock.availableGrams = stockAfterGrams;
                bulkStock.totalCostValue = stockValueAfter;
                bulkStock.averageCostPerGram = averageCostAfter;

                // Record raw material return
                bulkStock.adjustments.push({
                    adjustmentType: "INCREASE",
                    quantityGrams: update.quantityGrams,
                    adjustmentValue: update.adjustmentValue,
                    reason: "STOCK_CORRECTION",
                    notes: `Returned from packaged inventory. Product: ${product.name}, new packaged stock: ${newStock}.`,
                    stockBeforeGrams,
                    stockAfterGrams,
                    stockValueBefore,
                    stockValueAfter,
                    averageCostBefore,
                    averageCostAfter
                });

                await bulkStock.save({ session });

                rawMaterialUpdates.push({
                    productName: bulkStock.productName,
                    quantityGrams: update.quantityGrams,
                    adjustmentValue: update.adjustmentValue,
                    availableGrams: stockAfterGrams
                });
            }

            // Synchronize Product stock
            product.stock = newStock;

            await product.save({ session });

            const totalReturnedGrams = rawMaterialUpdates.reduce(
                (total, item) =>
                    total + Number(item.quantityGrams),
                0
            );

            const totalReturnedValue = rawMaterialUpdates.reduce(
                (total, item) =>
                    total + Number(item.adjustmentValue),
                0
            );

            result = {
                action: "DECREASE",
                product,
                previousStock: currentStock,
                newStock,
                adjustedGrams: roundGrams(totalReturnedGrams),
                adjustedValue: roundMoney(totalReturnedValue),
                rawMaterialUpdates,
                batch: null
            };
        });

        return res.status(200).json({
            message:
                result.action === "INCREASE"
                    ? "Packaged stock increased and raw material deducted successfully."
                    : result.action === "DECREASE"
                        ? "Packaged stock decreased and raw material returned successfully."
                        : "Packaged stock is already up to date.",
            data: result
        });

    } catch (error) {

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