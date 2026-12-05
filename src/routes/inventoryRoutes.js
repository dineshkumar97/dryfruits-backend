import express from "express";

import {
    getInventory,
    updateStock,
    adjustStock,
    createPackaging,
    getPackagingHistory,
    updatePackagedStock
} from "../controllers/inventoryController.js";

import {
    getPackingManagementData
} from "../controllers/packingManagementController.js";

import verifyToken, {
    authorizeRoles
} from "../middleware/verifyToken.js";

const router = express.Router();

router.use(verifyToken);

// GET ALL PACKING MANAGEMENT DATA (ONE API)
router.get(
    "/packing-management",
    authorizeRoles("ADMIN"),
    getPackingManagementData
);

// EXISTING INVENTORY APIs
router.get(
    "/",
    authorizeRoles("ADMIN", "CUSTOMER"),
    getInventory
);

router.put(
    "/:id",
    authorizeRoles("ADMIN"),
    updateStock
);

router.patch(
    "/:id/adjust",
    authorizeRoles("ADMIN"),
    adjustStock
);

router.post(
    "/package",
    authorizeRoles("ADMIN"),
    createPackaging
);

router.get(
    "/packaging",
    authorizeRoles("ADMIN"),
    getPackagingHistory
);

router.patch(
    "/:id/packaged-stock",
    authorizeRoles("ADMIN"),
    updatePackagedStock
);

export default router;