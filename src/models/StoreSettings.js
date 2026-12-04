
import mongoose from "mongoose";

const storeSettingsSchema = new mongoose.Schema(
    {
        // Store Information
        storeName: {
            type: String,
            default: "RATA SREE",
            trim: true
        },

        disclaimer: {
            type: String,
            default: ""
        },

        // Customer Support
        customerCare: {
            email: {
                type: String,
                default: "",
                trim: true
            },
            phone: {
                type: String,
                default: "",
                trim: true
            }
        },

        // Seller / Manufacturer Information
        seller: {
            name: {
                type: String,
                default: "",
                trim: true
            },
            address: {
                type: String,
                default: "",
                trim: true
            },
            licenseNumber: {
                type: String,
                default: "",
                trim: true
            }
        },

        // Common Product Information
        productInformation: {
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
                    default: "MONTHS"
                }
            },

            storageInstructions: {
                type: String,
                default: "",
                trim: true
            }
        },
        // Delivery & Order Charges
        charges: {
            deliveryBaseCharge: {
                type: Number,
                default: 0,
                min: 0
            },

            deliveryDiscount: {
                type: Number,
                default: 0,
                min: 0
            },

            handlingCharge: {
                type: Number,
                default: 0,
                min: 0
            },

            freeDeliveryMinimum: {
                type: Number,
                default: 0,
                min: 0
            }
        },
        isActive: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true
    }
);

const StoreSettings = mongoose.model(
    "StoreSettings",
    storeSettingsSchema
);

export default StoreSettings;
