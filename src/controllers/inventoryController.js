
import mongoose from "mongoose";
import Product from "../models/Product.js";
import BulkStock from "../models/BulkStock.js";
import BulkPurchase from "../models/BulkPurchase.js";
import PackagingBatch from "../models/PackagingBatch.js";

const WEIGHT_IN_GRAMS = {
    "50g": 50,
    "100g": 100,
    "200g": 200,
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
            {
                $group: {
                    _id: "$productId",

                    productName: { $first: "$productName" },
                    category: { $first: "$category" },
                    weight: { $first: "$weight" },
                    createdAt: { $min: "$createdAt" },
                    updatedAt: { $max: "$updatedAt" },
                    // Original packaged quantity
                    totalPacks: {
                        $sum: { $ifNull: ["$numberOfPacks", 0] }
                    },

                    // Currently available quantity
                    availablePacks: {
                        $sum: { $ifNull: ["$remainingPacks", 0] }
                    },

                    // Returned to raw material
                    returnedPacks: {
                        $sum: { $ifNull: ["$returnedPacks", 0] }
                    },

                    // Sold or otherwise removed
                    soldOrRemovedPacks: {
                        $sum: {
                            $max: [
                                0,
                                {
                                    $subtract: [
                                        {
                                            $subtract: [
                                                { $ifNull: ["$numberOfPacks", 0] },
                                                { $ifNull: ["$remainingPacks", 0] }
                                            ]
                                        },
                                        { $ifNull: ["$returnedPacks", 0] }
                                    ]
                                }
                            ]
                        }
                    },

                    totalAvailableGrams: {
                        $sum: {
                            $multiply: [
                                { $ifNull: ["$remainingPacks", 0] },
                                { $ifNull: ["$gramsPerPack", 0] }
                            ]
                        }
                    },

                    totalPackagingCost: {
                        $sum: { $ifNull: ["$totalPackagingCost", 0] }
                    },

                    batchCount: { $sum: 1 },

                    latestPackagingDate: {
                        $max: "$packagingDate"
                    },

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
                            returnedPacks: {
                                $ifNull: ["$returnedPacks", 0]
                            },
                            soldOrRemovedPacks: {
                                $max: [
                                    0,
                                    {
                                        $subtract: [
                                            {
                                                $subtract: [
                                                    { $ifNull: ["$numberOfPacks", 0] },
                                                    { $ifNull: ["$remainingPacks", 0] }
                                                ]
                                            },
                                            { $ifNull: ["$returnedPacks", 0] }
                                        ]
                                    }
                                ]
                            },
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

            {
                $project: {
                    _id: 1,
                    productName: 1,
                    category: 1,
                    weight: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    totalPacks: 1,
                    availablePacks: 1,
                    returnedPacks: 1,
                    soldOrRemovedPacks: 1,

                    totalAvailableGrams: 1,
                    totalPackagingCost: 1,
                    batchCount: 1,
                    latestPackagingDate: 1,
                    productInventoryDetails: 1,

                    sellingPrice: {
                        $ifNull: ["$product.price", 0]
                    },

                    oldPrice: {
                        $ifNull: ["$product.oldPrice", 0]
                    },

                    purchaseCost: {
                        $ifNull: ["$product.purchaseCost", 0]
                    },

                    status: {
                        $cond: [
                            { $gt: ["$availablePacks", 0] },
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

        const summary = inventory.reduce(
            (total, item) => {
                total.totalProducts += 1;
                total.totalPacks += Number(item.totalPacks || 0);
                total.totalAvailablePacks += Number(item.availablePacks || 0);
                total.totalReturnedPacks += Number(item.returnedPacks || 0);
                total.totalSoldOrRemovedPacks += Number(
                    item.soldOrRemovedPacks || 0
                );
                total.totalAvailableGrams += Number(
                    item.totalAvailableGrams || 0
                );
                total.totalBatches += Number(item.batchCount || 0);

                return total;
            },
            {
                totalProducts: 0,
                totalPacks: 0,
                totalAvailablePacks: 0,
                totalReturnedPacks: 0,
                totalSoldOrRemovedPacks: 0,
                totalAvailableGrams: 0,
                totalBatches: 0
            }
        );

        return res.status(200).json({
            message: "Packaged inventory fetched successfully.",
            summary,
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
// CREATE PACKAGING
// =====================================

export const createPackaging = async (req, res, next) => {
    let session;

    try {
        const { productId, numberOfPacks } = req.body;

        // 1. Validate product ID.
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

            // 2. Find selected product.
            const product = await Product.findById(productId)
                .session(session);

            if (!product) {
                throw createHttpError("Product not found.", 404);
            }

            if (!product.active) {
                throw createHttpError(
                    "Cannot package an inactive product."
                );
            }

            const gramsPerPack = WEIGHT_IN_GRAMS[product.weight];

            if (!gramsPerPack) {
                throw createHttpError("Invalid product weight.");
            }

            const totalGramsUsed = gramsPerPack * packs;

            if (!Number.isSafeInteger(totalGramsUsed)) {
                throw createHttpError(
                    "Packaging quantity is too large."
                );
            }

            const productKey =
                `${product.category.trim().toLowerCase()}::${product.name.trim().toLowerCase()}`;

            // 3. Find raw bulk stock.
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

            // 4. FIFO - Find purchase-wise raw stock.
            // IMPORTANT: BulkPurchase does not store productKey.
            // Therefore, match using productName and category.

            const bulkPurchases = await BulkPurchase.find({
                productName: bulkStock.productName,
                category: bulkStock.category,
                remainingGrams: { $gt: 0 }
            })
                .sort({
                    purchaseDate: 1,
                    createdAt: 1,
                    _id: 1
                })
                .session(session);

            const totalPurchaseAvailable = bulkPurchases.reduce(
                (total, purchase) =>
                    total + Number(purchase.remainingGrams || 0),
                0
            );

            console.log("FIFO PRODUCT:", bulkStock.productName);
            console.log("FIFO CATEGORY:", bulkStock.category);
            console.log("FIFO PURCHASE COUNT:", bulkPurchases.length);
            console.log("FIFO TOTAL:", totalPurchaseAvailable);

            // 5. Verify purchase-wise stock.
            if (
                roundGrams(totalPurchaseAvailable) !==
                roundGrams(availableGrams)
            ) {
                throw createHttpError(
                    `Purchase-wise stock mismatch. Bulk stock: ${availableGrams}g, purchase stock: ${totalPurchaseAvailable}g. Please reconcile inventory before packaging.`,
                    409
                );
            }

            // 6. Deduct purchase-wise stock using FIFO.
            let gramsToConsume = totalGramsUsed;

            const purchaseDeductions = [];

            for (const purchase of bulkPurchases) {

                if (gramsToConsume <= 0) {
                    break;
                }

                const purchaseAvailableGrams = Number(
                    purchase.remainingGrams || 0
                );

                const gramsConsumed = Math.min(
                    purchaseAvailableGrams,
                    gramsToConsume
                );

                purchase.remainingGrams = roundGrams(
                    purchaseAvailableGrams - gramsConsumed
                );

                gramsToConsume = roundGrams(
                    gramsToConsume - gramsConsumed
                );

                await purchase.save({ session });

                purchaseDeductions.push({
                    purchaseId: purchase._id,
                    purchaseNumber: purchase.purchaseNumber,
                    gramsConsumed,
                    remainingGrams: purchase.remainingGrams
                });
            }

            if (gramsToConsume > 0) {
                throw createHttpError(
                    "Insufficient purchase-wise raw stock.",
                    409
                );
            }

            // 7. Weighted average cost calculation.
            const costPerPack = roundMoney(
                averageCostPerGram * gramsPerPack
            );

            const totalPackagingCost = roundMoney(
                averageCostPerGram * totalGramsUsed
            );

            // 8. Calculate remaining raw stock.
            const remainingGrams = roundGrams(
                availableGrams - totalGramsUsed
            );

            const remainingValue = roundMoney(
                Math.max(
                    0,
                    totalCostValue - totalPackagingCost
                )
            );

            // 9. Update raw stock.
            bulkStock.availableGrams = remainingGrams;

            bulkStock.totalCostValue = remainingGrams === 0
                ? 0
                : remainingValue;

            bulkStock.averageCostPerGram = remainingGrams === 0
                ? 0
                : bulkStock.totalCostValue / remainingGrams;

            await bulkStock.save({ session });

            // 10. Update existing saleable product stock.
            product.stock = Number(product.stock || 0) + packs;

            if (!Number.isSafeInteger(product.stock)) {
                throw createHttpError(
                    "Saleable stock quantity is too large."
                );
            }

            await product.save({ session });

            // 11. Create packaging history.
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
                packagingDate: new Date(),
                purchaseDeductions
            }], { session });

            result = {
                batch,
                product,
                bulkStock,
                purchaseDeductions
            };
        });

        return res.status(201).json({
            message: "Packaging completed successfully.",
            data: result
        });

    } catch (error) {

        console.error("CREATE PACKAGING ERROR:", error);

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

// ================================
// UPDATE PACKAGED STOCK AND RETURN
// REDUCED QUANTITY TO RAW MATERIAL
// =====================================


export const updatePackagedStock = async (req, res, next) => {
    let session;

    try {
        const { id } = req.params;
        const { stock } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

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

            // 1. Find product.
            const product = await Product.findById(id)
                .session(session);

            if (!product) {
                throw createHttpError("Product not found.", 404);
            }

            if (!product.active) {
                throw createHttpError(
                    "Cannot adjust stock for an inactive product."
                );
            }

            const batches = await PackagingBatch.find({
                productId: product._id,
                remainingPacks: { $gt: 0 }
            })
                .sort({
                    packagingDate: 1,
                    createdAt: 1,
                    _id: 1
                })
                .session(session);

            const currentStock = batches.reduce(
                (total, batch) =>
                    total + Number(batch.remainingPacks || 0),
                0
            );

            if (newStock === currentStock) {
                product.stock = currentStock;
                await product.save({ session });

                result = {
                    action: "NO_CHANGE",
                    previousStock: currentStock,
                    newStock,
                    product,
                    rawMaterialUpdates: []
                };

                return;
            }

            const gramsPerPack = WEIGHT_IN_GRAMS[product.weight];

            if (!gramsPerPack) {
                throw createHttpError("Invalid product weight.");
            }

            const productKey =
                `${product.category.trim().toLowerCase()}::${product.name.trim().toLowerCase()}`;

            // 2. INCREASE PACKAGED STOCK.
            if (newStock > currentStock) {

                const packsToAdd = newStock - currentStock;
                const totalGramsUsed = packsToAdd * gramsPerPack;

                if (!Number.isSafeInteger(totalGramsUsed)) {
                    throw createHttpError(
                        "Packaging quantity is too large."
                    );
                }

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
                    bulkStock.availableGrams || 0
                );

                const averageCostPerGram = Number(
                    bulkStock.averageCostPerGram || 0
                );

                const totalCostValue = Number(
                    bulkStock.totalCostValue || 0
                );

                if (availableGrams < totalGramsUsed) {
                    throw createHttpError(
                        `Insufficient raw stock. Available: ${availableGrams}g. Required: ${totalGramsUsed}g.`
                    );
                }

                // 3. Get purchase records in FIFO order.
                const bulkPurchases = await BulkPurchase.find({
                    productName: bulkStock.productName,
                    category: bulkStock.category,
                    remainingGrams: { $gt: 0 }
                })
                    .sort({
                        purchaseDate: 1,
                        createdAt: 1,
                        _id: 1
                    })
                    .session(session);

                const totalPurchaseAvailable = bulkPurchases.reduce(
                    (total, purchase) =>
                        total + Number(purchase.remainingGrams || 0),
                    0
                );

                if (
                    roundGrams(totalPurchaseAvailable) !==
                    roundGrams(availableGrams)
                ) {
                    throw createHttpError(
                        `Purchase-wise stock mismatch. Bulk stock: ${availableGrams}g, purchase stock: ${totalPurchaseAvailable}g.`,
                        409
                    );
                }

                // 4. Deduct FIFO purchase quantities.
                let gramsToConsume = totalGramsUsed;

                const purchaseDeductions = [];

                for (const purchase of bulkPurchases) {

                    if (gramsToConsume <= 0) break;

                    const purchaseAvailable = Number(
                        purchase.remainingGrams || 0
                    );

                    const consumed = Math.min(
                        purchaseAvailable,
                        gramsToConsume
                    );

                    purchase.remainingGrams = roundGrams(
                        purchaseAvailable - consumed
                    );

                    gramsToConsume = roundGrams(
                        gramsToConsume - consumed
                    );

                    await purchase.save({ session });

                    purchaseDeductions.push({
                        purchaseId: purchase._id,
                        purchaseNumber: purchase.purchaseNumber,
                        gramsConsumed: consumed,
                        gramsReturned: 0
                    });
                }

                if (gramsToConsume > 0) {
                    throw createHttpError(
                        "Insufficient purchase-wise raw stock.",
                        409
                    );
                }

                // 5. Calculate cost.
                const costPerPack = roundMoney(
                    averageCostPerGram * gramsPerPack
                );

                const totalPackagingCost = roundMoney(
                    averageCostPerGram * totalGramsUsed
                );

                const remainingGrams = roundGrams(
                    availableGrams - totalGramsUsed
                );

                const remainingValue = roundMoney(
                    Math.max(0, totalCostValue - totalPackagingCost)
                );

                bulkStock.availableGrams = remainingGrams;

                bulkStock.totalCostValue = remainingGrams === 0
                    ? 0
                    : remainingValue;

                bulkStock.averageCostPerGram = remainingGrams === 0
                    ? 0
                    : remainingValue / remainingGrams;

                bulkStock.adjustments.push({
                    adjustmentType: "DECREASE",
                    quantityGrams: totalGramsUsed,
                    adjustmentValue: totalPackagingCost,
                    reason: "STOCK_CORRECTION",
                    notes: `Manual packaged stock increase. Product: ${product.name}.`,
                    stockBeforeGrams: availableGrams,
                    stockAfterGrams: remainingGrams,
                    stockValueBefore: totalCostValue,
                    stockValueAfter: remainingValue,
                    averageCostBefore: averageCostPerGram,
                    averageCostAfter: bulkStock.averageCostPerGram
                });

                await bulkStock.save({ session });

                // 6. Update product stock.
                product.stock = newStock;
                await product.save({ session });

                // 7. Create packaging batch with purchase allocation.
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
                    packagingDate: new Date(),
                    purchaseDeductions
                }], { session });

                result = {
                    action: "INCREASE",
                    product,
                    previousStock: currentStock,
                    newStock,
                    adjustedGrams: totalGramsUsed,
                    adjustedValue: totalPackagingCost,
                    purchaseDeductions,
                    batch,
                    bulkStock
                };

                return;
            }

            // 8. DECREASE PACKAGED STOCK.
            let packsToReturn = currentStock - newStock;

            const rawStockUpdates = new Map();
            const rawMaterialUpdates = [];

            for (const batch of batches) {

                if (packsToReturn <= 0) break;

                const availablePacks = Number(batch.remainingPacks);
                const batchGramsPerPack = Number(batch.gramsPerPack);
                const costPerPack = Number(batch.costPerPack);

                if (
                    !Number.isSafeInteger(availablePacks) ||
                    availablePacks <= 0 ||
                    !Number.isFinite(batchGramsPerPack) ||
                    batchGramsPerPack <= 0 ||
                    !Number.isFinite(costPerPack) ||
                    costPerPack < 0
                ) {
                    throw createHttpError(
                        `Invalid packaging batch: ${batch.batchNumber}.`,
                        409
                    );
                }

                if (!batch.purchaseDeductions?.length) {
                    throw createHttpError(
                        `Packaging batch ${batch.batchNumber} has no purchase allocation history. Reconcile this batch before returning stock.`,
                        409
                    );
                }

                const packsFromBatch = Math.min(
                    availablePacks,
                    packsToReturn
                );

                const returnedGrams = roundGrams(
                    packsFromBatch * batchGramsPerPack
                );

                const returnedValue = roundMoney(
                    packsFromBatch * costPerPack
                );

                // 9. Return grams to original purchases.
                // Reverse order restores the latest FIFO deduction first.
                let gramsLeftToReturn = returnedGrams;

                for (
                    let i = batch.purchaseDeductions.length - 1;
                    i >= 0 && gramsLeftToReturn > 0;
                    i--
                ) {
                    const deduction = batch.purchaseDeductions[i];

                    const consumed = Number(
                        deduction.gramsConsumed || 0
                    );

                    const alreadyReturned = Number(
                        deduction.gramsReturned || 0
                    );

                    const outstanding = roundGrams(
                        consumed - alreadyReturned
                    );

                    if (outstanding <= 0) continue;

                    const gramsToReturn = Math.min(
                        outstanding,
                        gramsLeftToReturn
                    );

                    const purchase = await BulkPurchase.findById(
                        deduction.purchaseId
                    ).session(session);

                    if (!purchase) {
                        throw createHttpError(
                            `Original purchase ${deduction.purchaseNumber} not found.`,
                            404
                        );
                    }

                    purchase.remainingGrams = roundGrams(
                        Number(purchase.remainingGrams || 0) +
                        gramsToReturn
                    );

                    if (
                        purchase.remainingGrams >
                        Number(purchase.quantityGrams)
                    ) {
                        throw createHttpError(
                            `Returning stock exceeds original purchase quantity for ${purchase.purchaseNumber}.`,
                            409
                        );
                    }

                    deduction.gramsReturned = roundGrams(
                        alreadyReturned + gramsToReturn
                    );

                    await purchase.save({ session });

                    gramsLeftToReturn = roundGrams(
                        gramsLeftToReturn - gramsToReturn
                    );
                }

                if (gramsLeftToReturn > 0) {
                    throw createHttpError(
                        `Purchase allocation is insufficient to return ${returnedGrams}g for batch ${batch.batchNumber}.`,
                        409
                    );
                }

                // 10. Update packaging batch.
                batch.remainingPacks = availablePacks - packsFromBatch;

                batch.returnedPacks = Number(batch.returnedPacks || 0)
                    + packsFromBatch;

                await batch.save({ session });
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

            // 11. Update original raw stock records.
            for (const update of rawStockUpdates.values()) {

                const bulkStock = await BulkStock.findById(
                    update.bulkStockId
                ).session(session);

                if (!bulkStock) {
                    throw createHttpError(
                        "Original raw material stock not found.",
                        404
                    );
                }

                const stockBeforeGrams = Number(
                    bulkStock.availableGrams || 0
                );

                const stockValueBefore = Number(
                    bulkStock.totalCostValue || 0
                );

                const averageCostBefore = Number(
                    bulkStock.averageCostPerGram || 0
                );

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

                bulkStock.adjustments.push({
                    adjustmentType: "INCREASE",
                    quantityGrams: update.quantityGrams,
                    adjustmentValue: update.adjustmentValue,
                    reason: "STOCK_CORRECTION",
                    notes: `Returned packaged stock to raw material. Product: ${product.name}.`,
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

            // 12. Update product stock.
            product.stock = newStock;
            await product.save({ session });

            result = {
                action: "DECREASE",
                product,
                previousStock: currentStock,
                newStock,
                rawMaterialUpdates
            };
        });

        return res.status(200).json({
            message:
                result.action === "INCREASE"
                    ? "Packaged stock increased and purchase-wise raw stock deducted successfully."
                    : result.action === "DECREASE"
                        ? "Packaged stock decreased and original purchase stock restored successfully."
                        : "Packaged stock is already up to date.",
            data: result
        });

    } catch (error) {

        console.error("UPDATE PACKAGED STOCK ERROR:", error);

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
// GET PACKAGING HISTORY
// =====================================
export const getPackagingHistory = async (req, res, next) => {
  try {
    const { fromDate, toDate, timezoneOffset = "0" } = req.query;

    const filter = {};

    if (fromDate || toDate) {
      const isValidDate = (value) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

        const date = new Date(`${value}T00:00:00.000Z`);

        return (
          !Number.isNaN(date.getTime()) &&
          date.toISOString().slice(0, 10) === value
        );
      };

      if (!fromDate || !toDate || !isValidDate(fromDate) || !isValidDate(toDate)) {
        return res.status(400).json({
          message: "Please provide valid fromDate and toDate in YYYY-MM-DD format."
        });
      }

      if (fromDate > toDate) {
        return res.status(400).json({
          message: "fromDate cannot be greater than toDate."
        });
      }

      const offset = Number(timezoneOffset);

      if (!Number.isInteger(offset) || offset < -840 || offset > 840) {
        return res.status(400).json({
          message: "Invalid timezoneOffset."
        });
      }

      const startDate = new Date(`${fromDate}T00:00:00.000Z`);
      startDate.setUTCMinutes(startDate.getUTCMinutes() + offset);

      const endDate = new Date(`${toDate}T00:00:00.000Z`);
      endDate.setUTCDate(endDate.getUTCDate() + 1);
      endDate.setUTCMinutes(endDate.getUTCMinutes() + offset);

      filter.packagingDate = {
        $gte: startDate,
        $lt: endDate
      };
    }

    const batches = await PackagingBatch.find(filter)
      .populate("productId", "name category weight price purchaseCost")
      .populate("bulkStockId", "productName category")
      .sort({ packagingDate: -1, createdAt: -1 });

    return res.status(200).json({
      message: "Packaging history fetched successfully.",
      summary: {
        totalBatches: batches.length,
        totalPacks: batches.reduce(
          (sum, batch) => sum + (batch.numberOfPacks || 0), 0
        ),
        totalGramsUsed: batches.reduce(
          (sum, batch) => sum + (batch.totalGramsUsed || 0), 0
        ),
        totalPackagingCost: batches.reduce(
          (sum, batch) => sum + (batch.totalPackagingCost || 0), 0
        )
      },
      data: batches
    });

  } catch (error) {
    next(error);
  }
};