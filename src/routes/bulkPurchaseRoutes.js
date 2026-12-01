
import express from "express";

import {
    createBulkPurchase,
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

// BULK PURCHASE ROUTES
router.post("/", createBulkPurchase);

router.get("/", getBulkPurchases);

router.put("/:id", updateBulkPurchase);

router.delete("/:id", deleteBulkPurchase);

export default router;
