
import StoreSettings from "../models/StoreSettings.js";

// Get Store Settings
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
      message: "Failed to fetch store settings"
    });
  }
};


// Update Store Settings
export const updateStoreSettings = async (req, res) => {
  try {
    const {
      storeName,
      disclaimer,
      customerCare,
      seller
    } = req.body;

    let settings = await StoreSettings.findOne({ isActive: true });

    if (!settings) {
      settings = new StoreSettings({});
    }

    if (storeName !== undefined) {
      settings.storeName = storeName;
    }

    if (disclaimer !== undefined) {
      settings.disclaimer = disclaimer;
    }

    if (customerCare !== undefined) {
      settings.customerCare = {
        ...settings.customerCare?.toObject?.(),
        ...customerCare
      };
    }

    if (seller !== undefined) {
      settings.seller = {
        ...settings.seller?.toObject?.(),
        ...seller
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
      message: "Failed to update store settings"
    });
  }
};
