
import express from "express";

import {
    createProduct,
    getProducts,
    getAdminProducts,
    getProductById,
    updateProduct,
    deleteProduct
} from "../controllers/productController.js";

import verifyToken, {
    authorizeRoles
} from "../middleware/verifyToken.js";

const router = express.Router();

// =====================================
// CUSTOMER ROUTES
// =====================================

router.get("/", getProducts);

// =====================================
// ADMIN ROUTES
// =====================================

router.get(
    "/admin",
    verifyToken,
    authorizeRoles("ADMIN"),
    getAdminProducts
);

router.post(
    "/",
    verifyToken,
    authorizeRoles("ADMIN"),
    createProduct
);

router.put(
    "/:id",
    verifyToken,
    authorizeRoles("ADMIN"),
    updateProduct
);

router.delete(
    "/:id",
    verifyToken,
    authorizeRoles("ADMIN"),
    deleteProduct
);

// =====================================
// CUSTOMER - SINGLE PRODUCT
// Keep this route LAST
// =====================================

router.get("/:id", getProductById);

export default router;
