
import mongoose from "mongoose";

const productSchema = new mongoose.Schema({

    // Product Information
    name: {
        type: String,
        required: true,
        trim: true
    },

    category: {
        type: String,
        required: true,
        trim: true
    },

    description: {
        type: String,
        default: "",
        trim: true
    },

    image: {
        type: String,
        default: ""
    },

    // Product Weight
    weight: {
        type: String,
        required: true,
        enum: [
            "50g",
            "100g",
            "250g",
            "500g",
            "1kg"
        ],
        default: "250g"
    },

    // Pricing
    price: {
        type: Number,
        required: true,
        min: 1
    },
    purchaseCost: {
        type: Number,
        min: 0,
        default: 0
    },
    oldPrice: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator: function (value) {
                return value >= this.price;
            },
            message: "Original price must be greater than or equal to selling price."
        }
    },

    // Inventory
    stock: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    },

    // Product Availability
    active: {
        type: Boolean,
        default: true
    },
    // Additional Product Information
    // Additional Product Information
    productInformation: {
        manufacturerName: {
            type: String,
            default: "",
            trim: true
        },

        manufacturerAddress: {
            type: String,
            default: "",
            trim: true
        },

        countryOfOrigin: {
            type: String,
            default: "India",
            trim: true
        },

        ingredients: {
            type: String,
            default: "",
            trim: true
        },

        allergenInformation: {
            type: String,
            default: "",
            trim: true
        },

        shelfLife: {
            value: {
                type: Number,
                default: 0,
                min: 0
            },
            unit: {
                type: String,
                enum: ["DAYS", "MONTHS", "YEARS"],
                default: "DAYS"
            }
        },

        storageInstructions: {
            type: String,
            default: "",
            trim: true
        }
    },
}, {
    timestamps: true
});


// Product Indexes
productSchema.index({
    category: 1,
    active: 1
});

productSchema.index({
    name: 1
});


// Export Product Model
const Product = mongoose.model(
    "Product",
    productSchema
);

export default Product;
