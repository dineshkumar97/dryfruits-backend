import express from "express";

import {
    createBulkPurchase,
    createMultipleBulkPurchases,
    getBulkPurchases,
    updateBulkPurchase,
    deleteBulkPurchase
} from "../controllers/bulkPurchaseController.js";

import verifyToken, {
    authorizeRoles
} from "../middleware/verifyToken.js";

const router = express.Router();

// ADMIN ACCESS
router.use(
    verifyToken,
    authorizeRoles("ADMIN")
);

// SINGLE PRODUCT PURCHASE - EXISTING
router.post("/", createBulkPurchase);

// MULTIPLE PRODUCT PURCHASE - NEW
router.post("/multiple", createMultipleBulkPurchases);

// PURCHASE HISTORY
router.get("/", getBulkPurchases);

// UPDATE PURCHASE
router.put("/:id", updateBulkPurchase);

// DELETE PURCHASE
router.delete("/:id", deleteBulkPurchase);

export default router;