
import mongoose from "mongoose";

const stockAdjustmentSchema = new mongoose.Schema({
    adjustmentType: {
        type: String,
        enum: ["INCREASE", "DECREASE"],
        required: true
    },

    quantityGrams: {
        type: Number,
        required: true,
        min: 0.001
    },

    adjustmentValue: {
        type: Number,
        required: true,
        min: 0
    },

    reason: {
        type: String,
        enum: [
            "DAMAGED",
            "EXPIRED",
            "WASTAGE",
            "STOCK_CORRECTION",
            "FOUND_STOCK",
            "OTHER"
        ],
        required: true
    },

    notes: {
        type: String,
        default: "",
        trim: true,
        maxlength: 500
    },

    stockBeforeGrams: {
        type: Number,
        required: true,
        min: 0
    },

    stockAfterGrams: {
        type: Number,
        required: true,
        min: 0
    },

    stockValueBefore: {
        type: Number,
        required: true,
        min: 0
    },

    stockValueAfter: {
        type: Number,
        required: true,
        min: 0
    },

    averageCostBefore: {
        type: Number,
        required: true,
        min: 0
    },

    averageCostAfter: {
        type: Number,
        required: true,
        min: 0
    },

    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    }

}, {
    timestamps: true
});


const bulkStockSchema = new mongoose.Schema({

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

    productKey: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },

    availableGrams: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    },

    totalCostValue: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    },

    averageCostPerGram: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    },

    adjustments: {
        type: [stockAdjustmentSchema],
        default: []
    },
    
    averageCostPerKg: {
    type: Number,
    required: true,
    min: 0,
    default: 0
},

}, {
    timestamps: true
});


bulkStockSchema.index({
    category: 1,
    productName: 1
});


const BulkStock = mongoose.model(
    "BulkStock",
    bulkStockSchema
);

export default BulkStock;
