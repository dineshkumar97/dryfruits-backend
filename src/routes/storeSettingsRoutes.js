
import express from "express";

import {
  getStoreSettings,
  updateStoreSettings
} from "../controllers/storeSettingsController.js";

import verifyToken from "../middleware/verifyToken.js";

const router = express.Router();

// Get Store Settings
router.get("/", getStoreSettings);

// Update Store Settings (Protected API)
router.put("/", verifyToken, updateStoreSettings);

export default router;
