
import express from "express";

import {
    getBulkStock
} from "../controllers/bulkStockController.js";

import verifyToken, {
    authorizeRoles
} from "../middleware/verifyToken.js";

const router = express.Router();

router.use(verifyToken, authorizeRoles("ADMIN"));

router.get("/", getBulkStock);

export default router;
