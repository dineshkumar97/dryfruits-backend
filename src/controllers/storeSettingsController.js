
import StoreSettings from "../models/StoreSettings.js";

// GET STORE SETTINGS
export const getStoreSettings = async (req, res) => {
  try {
    let settings = await StoreSettings.findOne({ isActive: true });

    if (!settings) {
      settings = await StoreSettings.create({});
    }

    return res.status(200).json({
      success: true,
      message: "Store settings fetched successfully",
      data: settings
    });

  } catch (error) {
    console.error("Get Store Settings Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch store settings",
      error: error.message
    });
  }
};


// UPDATE STORE SETTINGS

export const updateStoreSettings = async (req, res) => {
  try {
    const {
      storeName,
      disclaimer,
      customerCare,
      seller,
      charges,
      productInformation
    } = req.body;

    let settings = await StoreSettings.findOne({ isActive: true });

    if (!settings) {
      settings = new StoreSettings({});
    }

    // STORE INFORMATION
    if (storeName !== undefined) {
      settings.storeName = storeName;
    }

    // DISCLAIMER
    if (disclaimer !== undefined) {
      settings.disclaimer = disclaimer;
    }

    // CUSTOMER CARE
    if (customerCare !== undefined) {
      settings.customerCare = {
        ...settings.customerCare?.toObject?.(),
        ...customerCare
      };
    }

    // SELLER INFORMATION
    if (seller !== undefined) {
      settings.seller = {
        ...settings.seller?.toObject?.(),
        ...seller
      };
    }

    // DELIVERY & ORDER CHARGES
    if (charges !== undefined) {
      const existingCharges =
        settings.charges?.toObject?.() || {};

      settings.charges = {
        ...existingCharges,
        ...charges
      };
    }

    // COMMON PRODUCT INFORMATION
    if (productInformation !== undefined) {
      const existingProductInfo =
        settings.productInformation?.toObject?.() || {};

      const existingShelfLife =
        settings.productInformation?.shelfLife?.toObject?.() || {};

      settings.productInformation = {
        ...existingProductInfo,
        ...productInformation,

        shelfLife: {
          ...existingShelfLife,
          ...(productInformation.shelfLife || {})
        }
      };
    }

    await settings.save();

    return res.status(200).json({
      success: true,
      message: "Store settings updated successfully",
      data: settings
    });

  } catch (error) {
    console.error("Update Store Settings Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update store settings",
      error: error.message
    });
  }
};

  