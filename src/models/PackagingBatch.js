
import mongoose from "mongoose";

const packagingBatchSchema = new mongoose.Schema({

    batchNumber: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },

    productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true
    },

    bulkStockId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "BulkStock",
        required: true
    },

    productName: {
        type: String,
        required: true,
        trim: true
    },

    category: {
        type: String,
        required: true,
        trim: true
    },

    weight: {
        type: String,
        required: true,
        enum: ["50g", "100g", "200g", "500g", "1kg"]
    },

    gramsPerPack: {
        type: Number,
        required: true,
        min: 1
    },

    numberOfPacks: {
        type: Number,
        required: true,
        min: 1
    },
    remainingPacks: {
        type: Number,
        required: true,
        min: 0
    },
returnedPacks: {
    type: Number,
    default: 0,
    min: 0
},
    totalGramsUsed: {
        type: Number,
        required: true,
        min: 1
    },

    averageCostPerGram: {
        type: Number,
        required: true,
        min: 0
    },

    costPerPack: {
        type: Number,
        required: true,
        min: 0
    },

    totalPackagingCost: {
        type: Number,
        required: true,
        min: 0
    },

    packagingDate: {
        type: Date,
        default: Date.now
    },
    purchaseDeductions: [{
        purchaseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "BulkPurchase",
            required: true
        },
        purchaseNumber: {
            type: String,
            default: ""
        },
        gramsConsumed: {
            type: Number,
            required: true,
            min: 0
        },
        gramsReturned: {
            type: Number,
            default: 0,
            min: 0
        }
    }]

}, {
    timestamps: true
});

const PackagingBatch = mongoose.model(
    "PackagingBatch",
    packagingBatchSchema
);

export default PackagingBatch;
