
import mongoose from "mongoose";

const bulkPurchaseSchema = new mongoose.Schema({

    purchaseNumber: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },

    // Shared invoice number for multiple products
    invoiceNumber: {
        type: String,
        default: "",
        trim: true
    },

    // Groups products purchased under the same invoice
    purchaseGroupId: {
        type: String,
        default: "",
        trim: true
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

    supplierName: {
        type: String,
        default: "",
        trim: true
    },

    quantityKg: {
        type: Number,
        required: true,
        min: 0.001
    },

    quantityGrams: {
        type: Number,
        required: true,
        min: 0.01
    },

    totalPurchaseCost: {
        type: Number,
        required: true,
        min: 0
    },

    costPerGram: {
        type: Number,
        required: true,
        min: 0
    },

    costPerKg: {
        type: Number,
        required: true,
        min: 0
    },

    purchaseDate: {
        type: Date,
        required: true,
        default: Date.now
    },

    notes: {
        type: String,
        default: "",
        trim: true
    },

    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },

    remainingGrams: {
        type: Number,
        required: true,
        default: 0,
        min: 0
    }

}, {
    timestamps: true
});

bulkPurchaseSchema.index({
    productName: 1,
    category: 1,
    purchaseDate: -1
});

// Find all product entries belonging to one invoice
bulkPurchaseSchema.index({
    purchaseGroupId: 1
});

const BulkPurchase = mongoose.model(
    "BulkPurchase",
    bulkPurchaseSchema
);

export default BulkPurchase;
