
import mongoose from "mongoose";

const storeSettingsSchema = new mongoose.Schema(
  {
    storeName: {
      type: String,
      default: "RATA SREE",
      trim: true
    },

    disclaimer: {
      type: String,
      default: ""
    },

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
