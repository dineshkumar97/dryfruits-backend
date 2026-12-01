import express from "express";

import {
    getInventory,
    updateStock,
    adjustStock,
    createPackaging,
    getPackagingHistory,
    updatePackagedStock
} from "../controllers/inventoryController.js";

import verifyToken, {
    authorizeRoles
} from "../middleware/verifyToken.js";

const router = express.Router();

// All inventory APIs require authentication
router.use(verifyToken);

// Product inventory
// ADMIN and CUSTOMER can view inventory
router.get(
    "/",
    authorizeRoles("ADMIN", "CUSTOMER"),
    getInventory
);

// ADMIN only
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

// Packaging - ADMIN only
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

// Packaged stock correction - ADMIN only
router.patch(
    "/:id/packaged-stock",
    authorizeRoles("ADMIN"),
    updatePackagedStock
);

export default router;