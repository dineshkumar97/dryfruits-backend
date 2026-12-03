
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Category from "../models/Category.js";
import StoreSettings from "../models/StoreSettings.js";

// =====================================
// COMMON HELPERS
// =====================================

const allowedWeights = [
    "50g",
    "100g",
    "200g",
    "500g",
    "1kg"
];

const allowedShelfLifeUnits = [
    "DAYS",
    "MONTHS",
    "YEARS"
];

const escapeRegex = (value) => {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// =====================================
// PRODUCT-SPECIFIC INFORMATION
// =====================================

const normalizeProductInformation = (information = {}) => {

    const shelfLife = information.shelfLife || {};

    return {
        countryOfOrigin:
            information.countryOfOrigin ?? "India",

        ingredients:
            information.ingredients ?? "",

        allergenInformation:
            information.allergenInformation ?? "",

        // Product Form
        form:
            information.form ?? "",

        shelfLife: {
            value: Number(shelfLife.value ?? 0),
            unit: shelfLife.unit ?? "MONTHS"
        },

        storageInstructions:
            information.storageInstructions ?? ""
    };
};
const validateProductInformation = (information) => {

    if (
        information === null ||
        typeof information !== "object" ||
        Array.isArray(information)
    ) {
        return "Invalid product information.";
    }

    const shelfLife = information.shelfLife || {};

    if (
        shelfLife.value !== undefined &&
        (
            !Number.isFinite(Number(shelfLife.value)) ||
            Number(shelfLife.value) < 0
        )
    ) {
        return "Shelf life must be zero or greater.";
    }

    if (
        shelfLife.unit !== undefined &&
        !allowedShelfLifeUnits.includes(shelfLife.unit)
    ) {
        return "Invalid shelf life unit.";
    }

    return null;
};

// =====================================
// COMMON MANUFACTURER INFORMATION
// =====================================

const getCommonManufacturerInformation = async () => {

    const settings = await StoreSettings.findOne({
        isActive: true
    }).lean();

    return {
        manufacturerName: settings?.seller?.name || "",
        manufacturerAddress: settings?.seller?.address || ""
    };
};

// =====================================
// FORMAT PRODUCT RESPONSE
// =====================================

const formatProductResponse = (
    product,
    manufacturerInformation
) => {

    const productData = product.toObject
        ? product.toObject()
        : { ...product };

    // Preserve product-specific information
    const productInformation =
        productData.productInformation || {};

    // Add common manufacturer information
    productData.productInformation = {
        ...productInformation,
        manufacturerName:
            manufacturerInformation.manufacturerName,
        manufacturerAddress:
            manufacturerInformation.manufacturerAddress
    };

    return productData;
};

// =====================================
// DUPLICATE PRODUCT CHECK
// =====================================

const findDuplicateProduct = async ({
    name,
    category,
    weight,
    excludeId = null
}) => {

    const query = {
        name: {
            $regex: `^${escapeRegex(name)}$`,
            $options: "i"
        },
        category: {
            $regex: `^${escapeRegex(category)}$`,
            $options: "i"
        },
        weight
    };

    if (excludeId) {
        query._id = { $ne: excludeId };
    }

    return await Product.findOne(query);
};

// =====================================
// CATEGORY VALIDATION
// =====================================

const validateCategory = async (categoryName) => {

    return await Category.findOne({
        name: {
            $regex: `^${escapeRegex(categoryName)}$`,
            $options: "i"
        },
        active: true
    });
};

// =====================================
// CREATE PRODUCT - ADMIN
// =====================================

export const createProduct = async (req, res, next) => {

    try {

        const {
            name,
            category,
            description,
            image,
            weight,
            price,
            purchaseCost,
            oldPrice,
            stock,
            active,
            productInformation
        } = req.body;

        // Required fields
        if (
            !name ||
            !category ||
            !weight ||
            price === undefined ||
            purchaseCost === undefined ||
            oldPrice === undefined ||
            stock === undefined
        ) {
            return res.status(400).json({
                message: "Please provide all required product information."
            });
        }

        const cleanName = String(name).trim();
        const cleanCategory = String(category).trim();

        if (cleanName.length < 2) {
            return res.status(400).json({
                message: "Product name must contain at least 2 characters."
            });
        }

        // Validate category
        const categoryData = await validateCategory(cleanCategory);

        if (!categoryData) {
            return res.status(400).json({
                message: "Selected category does not exist or is inactive."
            });
        }

        // Validate weight
        if (!allowedWeights.includes(weight)) {
            return res.status(400).json({
                message: "Invalid product weight."
            });
        }

        // Validate product-specific information
        if (productInformation !== undefined) {

            const informationError =
                validateProductInformation(productInformation);

            if (informationError) {
                return res.status(400).json({
                    message: informationError
                });
            }
        }

        // Convert values
        const sellingPrice = Number(price);
        const actualPurchaseCost = Number(purchaseCost);
        const originalPrice = Number(oldPrice);
        const availableStock = Number(stock);

        // Validate selling price
        if (
            !Number.isFinite(sellingPrice) ||
            sellingPrice <= 0
        ) {
            return res.status(400).json({
                message: "Selling price must be greater than zero."
            });
        }

        // Validate purchase cost
        if (
            !Number.isFinite(actualPurchaseCost) ||
            actualPurchaseCost < 0
        ) {
            return res.status(400).json({
                message: "Purchase cost must be zero or greater."
            });
        }

        // Validate original price
        if (
            !Number.isFinite(originalPrice) ||
            originalPrice < sellingPrice
        ) {
            return res.status(400).json({
                message: "Original price must be equal to or greater than selling price."
            });
        }

        // Validate stock
        if (
            !Number.isFinite(availableStock) ||
            availableStock < 0
        ) {
            return res.status(400).json({
                message: "Stock cannot be negative."
            });
        }

        // Duplicate check
        const existingProduct = await findDuplicateProduct({
            name: cleanName,
            category: categoryData.name,
            weight
        });

        if (existingProduct) {
            return res.status(409).json({
                message: `${cleanName} with ${weight} already exists in this category.`
            });
        }

        // Create product
        const newProduct = new Product({

            name: cleanName,
            category: categoryData.name,
            description: description || "",
            image: image || "",

            weight,

            price: sellingPrice,
            purchaseCost: actualPurchaseCost,
            oldPrice: originalPrice,

            stock: availableStock,

            active: active ?? true,

            // Save individual product information
            productInformation:
                normalizeProductInformation(productInformation)

        });

        await newProduct.save();

        const manufacturerInformation =
            await getCommonManufacturerInformation();

        const responseProduct = formatProductResponse(
            newProduct,
            manufacturerInformation
        );

        return res.status(201).json({

            message: "Product created successfully.",

            data: responseProduct

        });

    } catch (error) {

        if (error.code === 11000) {
            return res.status(409).json({
                message: "This product and weight combination already exists."
            });
        }

        next(error);
    }
};

// =====================================
// GET ALL PRODUCTS - CUSTOMER
// =====================================

export const getProducts = async (req, res, next) => {

    try {

        const products = await Product.find({
            active: true
        }).sort({
            createdAt: -1
        });

        const manufacturerInformation =
            await getCommonManufacturerInformation();

        const responseProducts = products.map(product =>
            formatProductResponse(
                product,
                manufacturerInformation
            )
        );

        return res.status(200).json({

            message: "Products fetched successfully.",

            data: responseProducts

        });

    } catch (error) {

        next(error);
    }
};

// =====================================
// GET ALL PRODUCTS - ADMIN
// =====================================

export const getAdminProducts = async (req, res, next) => {

    try {

        const products = await Product.find()
            .sort({
                createdAt: -1
            });

        const manufacturerInformation =
            await getCommonManufacturerInformation();

        const responseProducts = products.map(product =>
            formatProductResponse(
                product,
                manufacturerInformation
            )
        );

        return res.status(200).json({

            message: "Products fetched successfully.",

            data: responseProducts

        });

    } catch (error) {

        next(error);
    }
};

// =====================================
// GET SINGLE PRODUCT
// =====================================

export const getProductById = async (req, res, next) => {

    try {

        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const product = await Product.findOne({
            _id: id,
            active: true
        });

        if (!product) {
            return res.status(404).json({
                message: "Product not found or unavailable."
            });
        }

        // Check category availability
        const category = await validateCategory(product.category);

        if (!category) {
            return res.status(404).json({
                message: "Product category is unavailable."
            });
        }

        const manufacturerInformation =
            await getCommonManufacturerInformation();

        const responseProduct = formatProductResponse(
            product,
            manufacturerInformation
        );

        return res.status(200).json({

            message: "Product fetched successfully.",

            data: responseProduct

        });

    } catch (error) {

        next(error);
    }
};

// =====================================
// UPDATE PRODUCT - ADMIN
// =====================================

export const updateProduct = async (req, res, next) => {

    try {

        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const {
            name,
            category,
            description,
            image,
            weight,
            price,
            purchaseCost,
            oldPrice,
            stock,
            active,
            productInformation
        } = req.body;

        const product = await Product.findById(id);

        if (!product) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        // Validate category
        if (category !== undefined) {

            const cleanCategory = String(category).trim();

            const categoryData = await validateCategory(cleanCategory);

            if (!categoryData) {
                return res.status(400).json({
                    message: "Selected category does not exist or is inactive."
                });
            }

            product.category = categoryData.name;
        }

        // Validate name
        if (name !== undefined) {

            const cleanName = String(name).trim();

            if (cleanName.length < 2) {
                return res.status(400).json({
                    message: "Product name must contain at least 2 characters."
                });
            }

            product.name = cleanName;
        }

        // Validate weight
        if (weight !== undefined) {

            if (!allowedWeights.includes(weight)) {
                return res.status(400).json({
                    message: "Invalid product weight."
                });
            }

            product.weight = weight;
        }

        if (description !== undefined) {
            product.description = description;
        }

        if (image !== undefined) {
            product.image = image;
        }

        if (price !== undefined) {
            product.price = Number(price);
        }

        if (purchaseCost !== undefined) {
            product.purchaseCost = Number(purchaseCost);
        }

        if (oldPrice !== undefined) {
            product.oldPrice = Number(oldPrice);
        }

        if (stock !== undefined) {
            product.stock = Number(stock);
        }

        if (active !== undefined) {
            product.active = active;
        }

        // Update product-specific information
        if (productInformation !== undefined) {

            const informationError =
                validateProductInformation(productInformation);

            if (informationError) {
                return res.status(400).json({
                    message: informationError
                });
            }

            const existingInformation =
                product.productInformation?.toObject?.() || {};

            const existingShelfLife =
                existingInformation.shelfLife || {};

            const updatedInformation =
                normalizeProductInformation({
                    ...existingInformation,
                    ...productInformation,
                    shelfLife: {
                        ...existingShelfLife,
                        ...(productInformation.shelfLife || {})
                    }
                });

            product.productInformation = updatedInformation;
        }

        // Validate prices
        if (
            !Number.isFinite(product.price) ||
            product.price <= 0 ||
            !Number.isFinite(product.purchaseCost) ||
            product.purchaseCost < 0 ||
            !Number.isFinite(product.oldPrice) ||
            product.oldPrice < product.price
        ) {
            return res.status(400).json({
                message: "Invalid purchase cost, selling price or original price."
            });
        }

        // Validate stock
        if (
            !Number.isFinite(product.stock) ||
            product.stock < 0
        ) {
            return res.status(400).json({
                message: "Stock cannot be negative."
            });
        }

        // Duplicate check during update
        const duplicateProduct = await findDuplicateProduct({

            name: product.name,
            category: product.category,
            weight: product.weight,
            excludeId: product._id

        });

        if (duplicateProduct) {
            return res.status(409).json({
                message: `${product.name} with ${product.weight} already exists in this category.`
            });
        }

        await product.save();

        const manufacturerInformation =
            await getCommonManufacturerInformation();

        const responseProduct = formatProductResponse(
            product,
            manufacturerInformation
        );

        return res.status(200).json({

            message: "Product updated successfully.",

            data: responseProduct

        });

    } catch (error) {

        if (error.code === 11000) {
            return res.status(409).json({
                message: "This product and weight combination already exists."
            });
        }

        next(error);
    }
};

// =====================================
// DELETE PRODUCT - ADMIN
// =====================================

export const deleteProduct = async (req, res, next) => {

    try {

        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const product = await Product.findByIdAndDelete(id);

        if (!product) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        return res.status(200).json({

            message: "Product deleted successfully."

        });

    } catch (error) {

        next(error);
    }
};
