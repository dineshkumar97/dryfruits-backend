
import Order from '../models/Order.js';
import bcrypt from 'bcryptjs';
import UserDetails from '../models/userDetailsModel.js';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import PackagingBatch from '../models/PackagingBatch.js';
import StoreSettings from '../models/StoreSettings.js';

// =====================================
// CONSTANTS
// =====================================

const ALLOWED_ORDER_STATUSES = [
    'Confirmed',
    'Processing',
    'Shipped',
    'Out for Delivery',
    'Delivered',
    'Cancelled'
];

const LOW_STOCK_THRESHOLD = 5;

// =====================================
// HELPER: EMAIL VALIDATION
// =====================================

const emailIsValid = (email) =>
    typeof email === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

// =====================================
// HELPER: FIFO PACKAGING BATCH ALLOCATION
// =====================================

const allocatePackagingBatches = async ({
    product,
    quantity,
    session
}) => {
    let remainingQuantity = quantity;

    const allocations = [];
    let totalPurchaseCost = 0;

    const batches = await PackagingBatch.find({
        productId: product._id,
        weight: product.weight,
        remainingPacks: { $gt: 0 }
    })
        .sort({
            packagingDate: 1,
            createdAt: 1,
            _id: 1
        })
        .session(session);

    for (const batch of batches) {
        if (remainingQuantity <= 0) break;

        const available = Number(batch.remainingPacks);

        const packsToDeduct = Math.min(
            available,
            remainingQuantity
        );

        const costPerPack = Number(batch.costPerPack);

        if (
            !Number.isFinite(costPerPack) ||
            costPerPack < 0
        ) {
            const error = new Error(
                `Invalid packaging cost for batch ${batch.batchNumber}.`
            );

            error.statusCode = 409;
            throw error;
        }

        const result = await PackagingBatch.updateOne(
            {
                _id: batch._id,
                remainingPacks: { $gte: packsToDeduct }
            },
            {
                $inc: {
                    remainingPacks: -packsToDeduct
                }
            },
            { session }
        );

        if (result.modifiedCount !== 1) {
            const error = new Error(
                'Packaging stock changed. Please try checkout again.'
            );

            error.statusCode = 409;
            throw error;
        }

        const allocationCost = Number(
            (costPerPack * packsToDeduct).toFixed(2)
        );

        totalPurchaseCost += allocationCost;

        allocations.push({
            batchId: batch._id,
            batchNumber: batch.batchNumber,
            quantity: packsToDeduct,
            costPerPack
        });

        remainingQuantity -= packsToDeduct;
    }

    if (remainingQuantity > 0) {
        const error = new Error(
            `Insufficient packaging batch stock for ${product.name} (${product.weight}).`
        );

        error.statusCode = 400;
        throw error;
    }

    return {
        allocations,
        totalPurchaseCost: Number(
            totalPurchaseCost.toFixed(2)
        )
    };
};

// =====================================
// HELPER: RESTORE ORDER STOCK
// =====================================

const restoreOrderStock = async (order, session) => {
    for (const item of order.items) {
        const allocations = item.batchAllocations || [];

        const allocatedQuantity = allocations.reduce(
            (total, allocation) =>
                total + Number(allocation.quantity || 0),
            0
        );

        // Legacy orders cannot be restored automatically
        if (
            allocations.length === 0 ||
            allocatedQuantity !== Number(item.quantity)
        ) {
            const error = new Error(
                `Missing or incomplete packaging batch history for ${item.name}. Manual reconciliation is required.`
            );

            error.statusCode = 409;
            throw error;
        }

        if (!mongoose.isValidObjectId(item.productId)) {
            const error = new Error(
                `Invalid product reference for ${item.name}.`
            );

            error.statusCode = 409;
            throw error;
        }

        // Restore exact batch quantities
        for (const allocation of allocations) {
            const quantity = Number(allocation.quantity);

            if (
                !mongoose.isValidObjectId(allocation.batchId) ||
                !Number.isInteger(quantity) ||
                quantity < 1
            ) {
                const error = new Error(
                    `Invalid batch allocation for ${item.name}.`
                );

                error.statusCode = 409;
                throw error;
            }

            const batch = await PackagingBatch.findOne({
                _id: allocation.batchId,
                productId: item.productId
            }).session(session);

            if (!batch) {
                const error = new Error(
                    `Packaging batch ${allocation.batchNumber} was not found.`
                );

                error.statusCode = 409;
                throw error;
            }

            const maximumRemaining =
                Number(batch.numberOfPacks) -
                Number(batch.returnedPacks || 0);

            const newRemaining =
                Number(batch.remainingPacks) + quantity;

            if (newRemaining > maximumRemaining) {
                const error = new Error(
                    `Cannot restore stock to batch ${batch.batchNumber}. Please check the batch history.`
                );

                error.statusCode = 409;
                throw error;
            }

            const result = await PackagingBatch.updateOne(
                {
                    _id: batch._id,
                    remainingPacks: batch.remainingPacks
                },
                {
                    $inc: {
                        remainingPacks: quantity
                    }
                },
                { session }
            );

            if (result.modifiedCount !== 1) {
                const error = new Error(
                    `Batch ${batch.batchNumber} changed during restoration. Please retry.`
                );

                error.statusCode = 409;
                throw error;
            }
        }

        // Restore finished product stock
        const product = await Product.findByIdAndUpdate(
            item.productId,
            {
                $inc: {
                    stock: Number(item.quantity)
                }
            },
            {
                new: true,
                session
            }
        );

        if (!product) {
            const error = new Error(
                `Product ${item.name} was not found.`
            );

            error.statusCode = 409;
            throw error;
        }
    }
};

// =====================================
// CREATE CUSTOMER ORDER
// =====================================

export const createOrder = async (req, res) => {
    const session = await mongoose.startSession();

    let customerCreated = false;
    let user;
    let order;

    try {
        await session.withTransaction(async () => {
            const {
                customer,
                items,
                subtotal,
                paymentMethod
            } = req.body;

            // 1. Validate customer details
            const name = customer?.name?.trim();
            const mobile = customer?.mobile?.trim();
            const email =
                customer?.email?.trim().toLowerCase() || '';

            const address = customer?.address?.trim();
            const city = customer?.city?.trim();
            const pincode = customer?.pincode?.trim();

            const deliveryPersonName =
                customer?.deliveryPersonName?.trim();

            const deliveryPersonEmail =
                customer?.deliveryPersonEmail
                    ?.trim()
                    .toLowerCase() || '';

            const deliveryPhone =
                customer?.deliveryPhone?.trim();

            if (
                !name ||
                !mobile ||
                !/^[6-9][0-9]{9}$/.test(mobile) ||
                !address ||
                !city ||
                !/^[0-9]{6}$/.test(pincode) ||
                !deliveryPersonName ||
                deliveryPersonName.length < 3 ||
                (deliveryPersonEmail &&
                    !emailIsValid(deliveryPersonEmail)) ||
                !deliveryPhone ||
                !/^[6-9][0-9]{9}$/.test(deliveryPhone)
            ) {
                const error = new Error(
                    'Please provide valid customer and delivery details.'
                );

                error.statusCode = 400;
                throw error;
            }

            // 2. Validate order items
            if (!Array.isArray(items) || items.length === 0) {
                const error = new Error(
                    'Order must contain at least one product.'
                );

                error.statusCode = 400;
                throw error;
            }

            if (!['COD', 'ONLINE'].includes(paymentMethod)) {
                const error = new Error(
                    'Invalid payment method.'
                );

                error.statusCode = 400;
                throw error;
            }

            const invalidItems = items.some(item =>
                !mongoose.isValidObjectId(item.productId) ||
                !Number.isInteger(Number(item.quantity)) ||
                Number(item.quantity) < 1
            );

            if (invalidItems) {
                const error = new Error(
                    'Invalid product or quantity.'
                );

                error.statusCode = 400;
                throw error;
            }

            // 3. Combine duplicate product quantities
            const productQuantities = new Map();

            for (const item of items) {
                const productId = String(item.productId);

                productQuantities.set(
                    productId,
                    (productQuantities.get(productId) || 0) +
                    Number(item.quantity)
                );
            }

            // 4. Deduct product stock
            const productMap = new Map();

            for (const [productId, quantity] of productQuantities) {
                const product = await Product.findOneAndUpdate(
                    {
                        _id: productId,
                        active: true,
                        stock: { $gte: quantity }
                    },
                    {
                        $inc: {
                            stock: -quantity
                        }
                    },
                    {
                        new: true,
                        session
                    }
                );

                if (!product) {
                    const existingProduct = await Product.findById(
                        productId
                    ).session(session);

                    const error = new Error(
                        !existingProduct
                            ? 'One of the products was not found.'
                            : !existingProduct.active
                                ? `${existingProduct.name} is currently unavailable.`
                                : `Insufficient stock for ${existingProduct.name}. Available stock: ${existingProduct.stock}.`
                    );

                    error.statusCode = 400;
                    throw error;
                }

                productMap.set(productId, product);
            }

            // 5. Allocate packaging batches and calculate purchase cost
            const orderItems = [];

            for (const item of items) {
                const product = productMap.get(
                    String(item.productId)
                );

                if (product.weight !== item.weight) {
                    const error = new Error(
                        `Invalid product weight for ${product.name}.`
                    );

                    error.statusCode = 400;
                    throw error;
                }

                const quantity = Number(item.quantity);

                const batchResult = await allocatePackagingBatches({
                    product,
                    quantity,
                    session
                });

                const totalPurchaseCost =
                    batchResult.totalPurchaseCost;

                const purchaseCost = Number(
                    (
                        totalPurchaseCost / quantity
                    ).toFixed(2)
                );

                orderItems.push({
                    productId: String(product._id),
                    name: product.name,
                    category: product.category || 'Uncategorized',
                    image: product.image || '',
                    weight: product.weight,
                    price: product.price,
                    oldPrice: product.oldPrice,
                    quantity,

                    batchAllocations: batchResult.allocations,

                    purchaseCost,
                    totalPurchaseCost
                });
            }

            // 6. Calculate subtotal from database product prices
            const calculatedSubtotal = Number(
                orderItems.reduce(
                    (total, item) =>
                        total + item.price * item.quantity,
                    0
                ).toFixed(2)
            );

            if (
                !Number.isFinite(Number(subtotal)) ||
                Number(subtotal) !== calculatedSubtotal
            ) {
                const error = new Error(
                    'Product prices have changed. Please refresh your cart.'
                );

                error.statusCode = 400;
                throw error;
            }

            // 7. Get delivery settings from MongoDB
            let storeSettings = await StoreSettings.findOne({
                isActive: true
            }).session(session);

            // Create settings with schema defaults if missing
            if (!storeSettings) {
                storeSettings = new StoreSettings({
                    isActive: true
                });

                await storeSettings.save({ session });
            }

            const charges = storeSettings.charges;

            if (!charges) {
                const error = new Error(
                    'Store delivery settings are missing. Please contact the administrator.'
                );

                error.statusCode = 500;
                throw error;
            }

            const deliveryBaseCharge =
                Number(charges.deliveryBaseCharge);

            const configuredDeliveryDiscount =
                Number(charges.deliveryDiscount);

            const handlingCharge =
                Number(charges.handlingCharge);

            const freeDeliveryMinimum =
                Number(charges.freeDeliveryMinimum);

            // Validate settings
            const chargeValues = [
                deliveryBaseCharge,
                configuredDeliveryDiscount,
                handlingCharge,
                freeDeliveryMinimum
            ];

            if (
                chargeValues.some(value =>
                    !Number.isFinite(value) || value < 0
                )
            ) {
                const error = new Error(
                    'Invalid store delivery settings. Please contact the administrator.'
                );

                error.statusCode = 500;
                throw error;
            }

            // 8. Calculate delivery charge
            const isFreeDelivery =
                calculatedSubtotal >= freeDeliveryMinimum;

            const deliveryCharge = isFreeDelivery
                ? 0
                : Math.max(
                    0,
                    deliveryBaseCharge -
                    Math.min(
                        deliveryBaseCharge,
                        configuredDeliveryDiscount
                    )
                );

            // Actual discount applied to this order
            const deliveryDiscount = Number(
                (
                    deliveryBaseCharge - deliveryCharge
                ).toFixed(2)
            );

            // Handling charge applies to every order
            const calculatedTotalAmount = Number(
                (
                    calculatedSubtotal +
                    deliveryCharge +
                    handlingCharge
                ).toFixed(2)
            );

            // 9. Find existing customer
            user = await UserDetails.findOne({
                phone: mobile
            }).session(session);

            customerCreated = false;

            // Verify logged-in user
            if (req.user) {

                // Only active customers can place orders
                if (
                    req.user.role !== 'CUSTOMER' ||
                    req.user.status !== 'ACTIVE'
                ) {
                    const error = new Error(
                        'Only active customer accounts can place orders.'
                    );

                    error.statusCode = 403;
                    throw error;
                }

                // Logged-in customer must use registered mobile
                if (String(req.user.phone) !== mobile) {
                    const error = new Error(
                        'Please use your registered mobile number to place an order.'
                    );

                    error.statusCode = 409;
                    throw error;
                }

                // Verify that the mobile belongs to the logged-in account
                if (
                    !user ||
                    String(req.user._id) !== String(user._id)
                ) {
                    const error = new Error(
                        'Your customer account could not be verified. Please login again.'
                    );

                    error.statusCode = 403;
                    throw error;
                }
            }

            if (user) {

                // Guest cannot use an already registered mobile
                if (!req.user) {
                    const error = new Error(
                        'This mobile number is already registered. Please login to continue.'
                    );

                    error.statusCode = 409;
                    error.field = 'mobile';

                    throw error;
                }

                if (user.role !== 'CUSTOMER') {
                    const error = new Error(
                        'This mobile number cannot be used for customer checkout.'
                    );

                    error.statusCode = 409;
                    throw error;
                }

                if (user.status !== 'ACTIVE') {
                    const error = new Error(
                        'Your customer account is inactive.'
                    );

                    error.statusCode = 403;
                    throw error;
                }

                user.name = name;

                if (email) {
                    user.email = email;
                }

                await user.save({ session });

            } else {

                // 10. Generate unique customer ID
                const lastUser = await UserDetails.findOne({
                    uniqueUserId: {
                        $regex: /^NNDF\d+$/
                    }
                })
                    .sort({ uniqueUserId: -1 })
                    .session(session);

                let uniqueUserId = 'NNDF000001';

                if (lastUser?.uniqueUserId) {
                    const lastNumber = parseInt(
                        lastUser.uniqueUserId.replace('NNDF', ''),
                        10
                    );

                    uniqueUserId =
                        `NNDF${String(lastNumber + 1).padStart(6, '0')}`;
                }

                const hashedPassword = await bcrypt.hash(
                    '12345',
                    10
                );

                // 11. Create customer
                const createdUsers = await UserDetails.create(
                    [{
                        name,
                        email,
                        phone: mobile,
                        password: hashedPassword,
                        role: 'CUSTOMER',
                        status: 'ACTIVE',
                        uniqueUserId
                    }],
                    { session }
                );

                user = createdUsers[0];
                customerCreated = true;
            }

            // 12. Create order
            const createdOrders = await Order.create(
                [{
                    orderId:
                        `RS${Date.now()}${Math.floor(Math.random() * 1000)}`,

                    userId: user._id,

                    customer: {
                        uniqueUserId: user.uniqueUserId,
                        name,
                        mobile,
                        email,
                        address,
                        deliveryPersonName,
                        deliveryPersonEmail,
                        deliveryPhone,
                        city,
                        pincode
                    },

                    items: orderItems,

                    subtotal: calculatedSubtotal,

                    deliveryBaseCharge,
                    deliveryDiscount,
                    freeDeliveryMinimum,
                    deliveryCharge,
                    handlingCharge,

                    totalAmount: calculatedTotalAmount,

                    paymentMethod,
                    status: 'Confirmed'
                }],
                { session }
            );

            order = createdOrders[0];
        });

        // 13. Success response
        const customerDetails = {
            _id: user._id,
            uniqueUserId: user.uniqueUserId,
            name: user.name,
            mobile: user.phone,
            email: user.email || '',
            role: user.role,
            status: user.status,
            address: order.customer.address,
            city: order.customer.city,
            pincode: order.customer.pincode
        };

        return res.status(201).json({
            success: true,
            message:
                'Order placed successfully. Product and packaging stock updated.',
            customerCreated,
            customer: customerDetails,
            order
        });

    } catch (error) {
        console.error('Create order error:', error);

        if (error.code === 11000) {
            const duplicateField = Object.keys(
                error.keyPattern || {}
            )[0];

            return res.status(409).json({
                success: false,
                message: duplicateField === 'email'
                    ? 'Email duplicate index exists. Please check your database indexes.'
                    : 'Customer mobile number already exists. Please try again.',
                field: duplicateField || 'unknown'
            });
        }

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode
                ? error.message
                : 'Unable to create your order.'
        });

    } finally {
        await session.endSession();
    }
};

// =====================================
// GET ALL ORDERS (ADMIN)
// =====================================

export const getOrders = async (req, res) => {
    try {
        const orders = await Order.find()
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            orders
        });

    } catch (error) {
        console.error('Get orders error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch orders.'
        });
    }
};

// =====================================
// GET LOGGED-IN CUSTOMER ORDERS
// =====================================

export const getMyOrders = async (req, res) => {
    try {
        if (!req.user?.id) {
            return res.status(401).json({
                success: false,
                message: 'Please log in to view your orders.'
            });
        }

        const orders = await Order.find({
            userId: req.user.id
        }).sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            orders
        });

    } catch (error) {
        console.error('Get customer orders error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch your orders.'
        });
    }
};

// =====================================
// CUSTOMER: CANCEL ORDER
// =====================================

export const cancelCustomerOrder = async (req, res) => {
    const session = await mongoose.startSession();

    let cancelledOrder;

    try {
        const {
            reason,
            additionalComments = ''
        } = req.body;

        // 1. Validate login
        if (!req.user?.id) {
            return res.status(401).json({
                success: false,
                message: 'Please log in to cancel your order.'
            });
        }

        // 2. Validate cancellation reason
        if (
            typeof reason !== 'string' ||
            !reason.trim() ||
            reason.trim().length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid cancellation reason.'
            });
        }

        if (
            typeof additionalComments !== 'string' ||
            additionalComments.length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message: 'Additional comments cannot exceed 1000 characters.'
            });
        }

        await session.withTransaction(async () => {

            // 3. Find order belonging to logged-in customer
            const order = await Order.findOne({
                orderId: req.params.orderId,
                userId: req.user.id
            }).session(session);

            if (!order) {
                const error = new Error('Order not found.');
                error.statusCode = 404;
                throw error;
            }

            // 4. Check cancellation status
            if (order.status === 'Cancelled') {
                const error = new Error(
                    'This order is already cancelled.'
                );

                error.statusCode = 400;
                throw error;
            }

            if (order.status !== 'Confirmed') {
                const error = new Error(
                    'This order cannot be cancelled because processing has started.'
                );

                error.statusCode = 400;
                throw error;
            }

            // 5. Atomically update order status
            const updatedOrder = await Order.findOneAndUpdate(
                {
                    _id: order._id,
                    userId: req.user.id,
                    status: 'Confirmed'
                },
                {
                    $set: {
                        status: 'Cancelled',
                        'cancellation.reason': reason.trim(),
                        'cancellation.additionalComments':
                            additionalComments.trim(),
                        'cancellation.cancelledBy': 'CUSTOMER',
                        'cancellation.cancelledAt': new Date()
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!updatedOrder) {
                const error = new Error(
                    'Order status changed. Please refresh and try again.'
                );

                error.statusCode = 409;
                throw error;
            }

            // 6. Restore product and packaging batch stock
            await restoreOrderStock(updatedOrder, session);

            cancelledOrder = updatedOrder;
        });

        // 7. Success response
        return res.status(200).json({
            success: true,
            message:
                'Order cancelled successfully. Product and packaging stock restored.',
            order: cancelledOrder
        });

    } catch (error) {
        console.error('Customer cancellation error:', error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode
                ? error.message
                : 'Unable to cancel your order.'
        });

    } finally {
        await session.endSession();
    }
};

// =====================================
// GET SINGLE ORDER
// =====================================

export const getOrderById = async (req, res) => {
    try {
        if (!req.user?.id) {
            return res.status(401).json({
                success: false,
                message: 'Please log in to view this order.'
            });
        }

        const filter = {
            orderId: req.params.orderId
        };

        if (req.user.role !== 'ADMIN') {
            filter.userId = req.user.id;
        }

        const order = await Order.findOne(filter);

        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found.'
            });
        }

        return res.status(200).json({
            success: true,
            order
        });

    } catch (error) {
        console.error('Get order error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch order.'
        });
    }
};

// =====================================
// UPDATE ORDER STATUS (ADMIN)
// =====================================

export const updateOrderStatus = async (req, res) => {
    const session = await mongoose.startSession();

    let updatedOrder;
    let alreadyCancelled = false;

    try {
        const { status } = req.body;

        if (!ALLOWED_ORDER_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order status.'
            });
        }

        await session.withTransaction(async () => {
            const order = await Order.findOne({
                orderId: req.params.orderId
            }).session(session);

            if (!order) {
                const error = new Error('Order not found.');
                error.statusCode = 404;
                throw error;
            }

            if (order.status === 'Cancelled') {
                if (status === 'Cancelled') {
                    alreadyCancelled = true;
                    updatedOrder = order;
                    return;
                }

                const error = new Error(
                    'A cancelled order cannot be reopened automatically.'
                );

                error.statusCode = 409;
                throw error;
            }

            if (status === 'Cancelled') {
                // Atomically claim the cancellation
                const claimedOrder = await Order.findOneAndUpdate(
                    {
                        _id: order._id,
                        status: { $ne: 'Cancelled' }
                    },
                    {
                        $set: {
                            status: 'Cancelled'
                        }
                    },
                    {
                        new: true,
                        session
                    }
                );

                if (!claimedOrder) {
                    const error = new Error(
                        'Order status changed. Please refresh and try again.'
                    );

                    error.statusCode = 409;
                    throw error;
                }

                await restoreOrderStock(claimedOrder, session);

                updatedOrder = claimedOrder;

            } else {
                order.status = status;

                await order.save({ session });

                updatedOrder = order;
            }
        });

        return res.status(200).json({
            success: true,
            message: alreadyCancelled
                ? 'Order already cancelled. Stock was not restored again.'
                : status === 'Cancelled'
                    ? 'Order cancelled successfully. Product and packaging stock restored.'
                    : 'Order status updated successfully.',
            alreadyCancelled,
            order: updatedOrder
        });

    } catch (error) {
        console.error('Update order status error:', error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode
                ? error.message
                : 'Unable to update order status.'
        });

    } finally {
        await session.endSession();
    }
};

// =====================================
// GET REGISTERED CUSTOMERS
// =====================================



export const getRegisteredCustomers = async (req, res) => {
    try {
        // 1. Fetch registered customers
        const customers = await UserDetails.find({
            role: 'CUSTOMER'
        })
            .select(
                'uniqueUserId name phone email status createdAt'
            )
            .sort({ createdAt: -1 })
            .lean();

        // 2. Fetch customer order details and calculate totals
        const customerDetails = await Promise.all(
            customers.map(async (user) => {

                const [latestOrder, orderSummary] = await Promise.all([
                    // Get latest order customer details
                    Order.findOne({
                        userId: user._id
                    })
                        .sort({ createdAt: -1 })
                        .select('customer')
                        .lean(),

                    // Calculate order count and amount by status
                    Order.aggregate([
                        {
                            $match: {
                                userId: user._id
                            }
                        },
                        {
                            $group: {
                                _id: '$status',
                                totalOrders: {
                                    $sum: 1
                                },
                                totalAmount: {
                                    $sum: {
                                        $ifNull: ['$totalAmount', 0]
                                    }
                                }
                            }
                        }
                    ])
                ]);

                // 3. Initialize status summary
                const statusSummary = {
                    pending: {
                        orders: 0,
                        amount: 0
                    },
                    confirmed: {
                        orders: 0,
                        amount: 0
                    },
                    processing: {
                        orders: 0,
                        amount: 0
                    },
                    shipped: {
                        orders: 0,
                        amount: 0
                    },
                    outForDelivery: {
                        orders: 0,
                        amount: 0
                    },
                    delivered: {
                        orders: 0,
                        amount: 0
                    },
                    cancelled: {
                        orders: 0,
                        amount: 0
                    },
                    rejected: {
                        orders: 0,
                        amount: 0
                    }
                };

                // 4. Map database status values
                const statusMap = {
                    Pending: 'pending',
                    Confirmed: 'confirmed',
                    Processing: 'processing',
                    Shipped: 'shipped',
                    'Out for Delivery': 'outForDelivery',
                    Delivered: 'delivered',
                    Cancelled: 'cancelled',
                    Rejected: 'rejected'
                };

                let totalOrders = 0;
                let totalAmount = 0;

                // 5. Fill status-wise order details
                for (const item of orderSummary) {

                    const key = statusMap[item._id];

                    if (key) {
                        statusSummary[key] = {
                            orders: item.totalOrders,
                            amount: item.totalAmount
                        };
                    }

                    totalOrders += item.totalOrders;
                    totalAmount += item.totalAmount;
                }

                // 6. Return customer details
                return {
                    _id: user._id,
                    uniqueUserId: user.uniqueUserId,
                    name: user.name,
                    mobile: user.phone,
                    email: user.email,
                    status: user.status,
                    createdAt: user.createdAt,

                    deliveryPersonName:
                        latestOrder?.customer?.deliveryPersonName || '',

                    deliveryPhone:
                        latestOrder?.customer?.deliveryPhone || '',

                    deliveryPersonEmail:
                        latestOrder?.customer?.deliveryPersonEmail || '',

                    address:
                        latestOrder?.customer?.address || '',

                    city:
                        latestOrder?.customer?.city || '',

                    pincode:
                        latestOrder?.customer?.pincode || '',

                    totalOrders,
                    totalAmount,
                    statusSummary
                };
            })
        );

        // 7. Calculate overall delivered revenue
        const revenueResult = await Order.aggregate([
            {
                $match: {
                    status: 'Delivered'
                }
            },
            {
                $group: {
                    _id: null,
                    totalRevenue: {
                        $sum: {
                            $ifNull: ['$totalAmount', 0]
                        }
                    },
                    totalDeliveredOrders: {
                        $sum: 1
                    }
                }
            }
        ]);

        const totalRevenue =
            revenueResult[0]?.totalRevenue || 0;

        const totalDeliveredOrders =
            revenueResult[0]?.totalDeliveredOrders || 0;

        // 8. Send response
        return res.status(200).json({
            success: true,
            totalRevenue,
            totalDeliveredOrders,
            customers: customerDetails
        });

    } catch (error) {
        console.error(
            'Get registered customers error:',
            error
        );

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch registered customers.'
        });
    }
};



// =====================================
// ADMIN REPORTS
// =====================================


export const getAdminReports = async (req, res) => {
  try {
    const { from, to } = req.query;

    // Date filter - India Standard Time (IST)
    const getISTDateString = (date = new Date()) => {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(date);
    };

    const parseISTDate = (dateString) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) {
        return null;
      }

      const [year, month, day] = dateString.split('-').map(Number);
      const checkDate = new Date(Date.UTC(year, month - 1, day));

      if (
        checkDate.getUTCFullYear() !== year ||
        checkDate.getUTCMonth() !== month - 1 ||
        checkDate.getUTCDate() !== day
      ) {
        return null;
      }

      return new Date(
        Date.UTC(year, month - 1, day) - (330 * 60 * 1000)
      );
    };

    const todayIST = getISTDateString();
    const endDateString = to || todayIST;

    const startDateString = from || (() => {
      const [year, month, day] = endDateString.split('-').map(Number);
      const previousDate = new Date(
        Date.UTC(year, month - 1, day - 29)
      );

      return [
        previousDate.getUTCFullYear(),
        String(previousDate.getUTCMonth() + 1).padStart(2, '0'),
        String(previousDate.getUTCDate()).padStart(2, '0')
      ].join('-');
    })();

    const startDate = parseISTDate(startDateString);
    const endDate = parseISTDate(endDateString);

    if (!startDate || !endDate || startDate > endDate) {
      return res.status(400).json({
        success: false,
        message: 'Invalid report date range.'
      });
    }

    const exclusiveEndDate = new Date(
      endDate.getTime() + 24 * 60 * 60 * 1000
    );

    const dateFilter = {
      createdAt: {
        $gte: startDate,
        $lt: exclusiveEndDate
      }
    };

    const cancelledFilter = {
      ...dateFilter,
      status: { $ne: 'Cancelled' }
    };

    const LOW_STOCK_THRESHOLD = 5;

    const [
      orderSummary,
      statusSummary,
      dailySales,
      productSales,
      paymentSummary,
      customerOrders,
      newCustomers,
      inventoryProducts,
      financialSummary
    ] = await Promise.all([

      // 1. Order summary
      Order.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },

            totalRevenue: {
              $sum: {
                $cond: [
                  { $ne: ['$status', 'Cancelled'] },
                  '$totalAmount',
                  0
                ]
              }
            },

            deliveredRevenue: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'Delivered'] },
                  '$totalAmount',
                  0
                ]
              }
            },

            cancelledOrders: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'Cancelled'] },
                  1,
                  0
                ]
              }
            },

            averageOrderValue: {
              $avg: {
                $cond: [
                  { $ne: ['$status', 'Cancelled'] },
                  '$totalAmount',
                  null
                ]
              }
            }
          }
        }
      ]),

      // 2. Order status
      Order.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } }
      ]),

      // 3. Daily sales - IST
      Order.aggregate([
        { $match: cancelledFilter },
        {
          $group: {
            _id: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
                timezone: 'Asia/Kolkata'
              }
            },
            revenue: { $sum: '$totalAmount' },
            orders: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ]),

      // 4. Product sales
      Order.aggregate([
        { $match: cancelledFilter },
        { $unwind: '$items' },
        {
          $group: {
            _id: {
              productId: '$items.productId',
              name: '$items.name',
              weight: '$items.weight'
            },
            quantitySold: {
              $sum: '$items.quantity'
            },
            revenue: {
              $sum: {
                $multiply: [
                  '$items.price',
                  '$items.quantity'
                ]
              }
            },
            originalRevenue: {
              $sum: {
                $multiply: [
                  '$items.oldPrice',
                  '$items.quantity'
                ]
              }
            }
          }
        },
        {
          $project: {
            _id: 0,
            productId: '$_id.productId',
            name: '$_id.name',
            weight: '$_id.weight',
            quantitySold: 1,
            revenue: 1,
            originalRevenue: 1,
            discount: {
              $subtract: [
                '$originalRevenue',
                '$revenue'
              ]
            }
          }
        },
        { $sort: { quantitySold: -1 } }
      ]),

      // 5. Payment summary
      Order.aggregate([
        { $match: cancelledFilter },
        {
          $group: {
            _id: '$paymentMethod',
            orders: { $sum: 1 },
            revenue: { $sum: '$totalAmount' }
          }
        }
      ]),

      // 6. Customer order analytics
      Order.aggregate([
        { $match: cancelledFilter },
        {
          $group: {
            _id: '$userId',
            customerName: {
              $first: '$customer.name'
            },
            mobile: {
              $first: '$customer.mobile'
            },
            uniqueUserId: {
              $first: '$customer.uniqueUserId'
            },
            totalOrders: { $sum: 1 },
            totalSpent: { $sum: '$totalAmount' }
          }
        },
        { $sort: { totalSpent: -1 } }
      ]),

      // 7. New customers
      UserDetails.countDocuments({
        role: 'CUSTOMER',
        createdAt: dateFilter.createdAt
      }),

      // 8. Inventory products
      Product.find()
        .select('name category weight price oldPrice stock active createdAt')
        .lean(),

      // 9. Financial summary
      Order.aggregate([
        { $match: cancelledFilter },
        {
          $group: {
            _id: null,

            productSales: {
              $sum: '$subtotal'
            },

            deliveryBaseCharges: {
              $sum: '$deliveryBaseCharge'
            },

            deliveryDiscounts: {
              $sum: '$deliveryDiscount'
            },

            deliveryCharges: {
              $sum: '$deliveryCharge'
            },

            handlingCharges: {
              $sum: '$handlingCharge'
            },

            totalRevenue: {
              $sum: '$totalAmount'
            },

            totalOrders: {
              $sum: 1
            }
          }
        }
      ])
    ]);

    // Summary
    const summary = orderSummary[0] || {
      totalOrders: 0,
      totalRevenue: 0,
      deliveredRevenue: 0,
      cancelledOrders: 0,
      averageOrderValue: 0
    };

    // Product analytics
    const topProducts = productSales.slice(0, 5);

    const validProductIds = productSales
      .map(item => item.productId)
      .filter(id => mongoose.isValidObjectId(id))
      .map(id => new mongoose.Types.ObjectId(id));

    const soldProducts = validProductIds.length
      ? await Product.find({
        _id: { $in: validProductIds }
      })
        .select('name category weight')
        .lean()
      : [];

    const productCategoryMap = new Map(
      soldProducts.map(product => [
        String(product._id),
        product.category
      ])
    );

    // Category sales
    const categoryMap = new Map();

    for (const product of productSales) {
      const category =
        productCategoryMap.get(String(product.productId)) ||
        'Uncategorized';

      const existing = categoryMap.get(category) || {
        category,
        quantitySold: 0,
        revenue: 0,
        products: 0
      };

      existing.quantitySold += product.quantitySold;
      existing.revenue += product.revenue;
      existing.products += 1;

      categoryMap.set(category, existing);
    }

    const categorySales = Array.from(
      categoryMap.values()
    ).sort((a, b) => b.revenue - a.revenue);

    // Slow-moving products
    const soldQuantityMap = new Map(
      productSales.map(item => [
        `${item.productId}-${item.weight}`,
        item.quantitySold
      ])
    );

    const slowMovingProducts = inventoryProducts
      .filter(product => product.active)
      .map(product => ({
        productId: String(product._id),
        name: product.name,
        category: product.category,
        weight: product.weight,
        stock: product.stock,
        quantitySold:
          soldQuantityMap.get(
            `${product._id}-${product.weight}`
          ) || 0
      }))
      .sort((a, b) => a.quantitySold - b.quantitySold)
      .slice(0, 5);

    // Customer analytics
    const totalCustomers = customerOrders.length;

    const repeatCustomers = customerOrders.filter(
      customer => customer.totalOrders > 1
    ).length;

    const singleOrderCustomers = customerOrders.filter(
      customer => customer.totalOrders === 1
    ).length;

    const topCustomers = customerOrders
      .slice(0, 5)
      .map(customer => ({
        uniqueUserId: customer.uniqueUserId || '',
        name: customer.customerName || '',
        mobile: customer.mobile || '',
        totalOrders: customer.totalOrders,
        totalSpent: customer.totalSpent
      }));

    // Inventory analytics
    const activeProducts = inventoryProducts.filter(
      product => product.active
    );

    const totalStockUnits = activeProducts.reduce(
      (total, product) => total + product.stock,
      0
    );

    const lowStockProducts = activeProducts.filter(
      product =>
        product.stock > 0 &&
        product.stock <= LOW_STOCK_THRESHOLD
    );

    const outOfStockProducts = activeProducts.filter(
      product => product.stock === 0
    );

    const stockValuation = activeProducts.reduce(
      (total, product) =>
        total + product.stock * product.price,
      0
    );

    const inventorySummary = {
      totalProducts: inventoryProducts.length,
      activeProducts: activeProducts.length,
      inactiveProducts:
        inventoryProducts.length - activeProducts.length,
      totalStockUnits,
      lowStockCount: lowStockProducts.length,
      outOfStockCount: outOfStockProducts.length,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      stockValuation
    };

    const lowStockItems = lowStockProducts.map(product => ({
      productId: String(product._id),
      name: product.name,
      category: product.category,
      weight: product.weight,
      stock: product.stock
    }));

    const outOfStockItems = outOfStockProducts.map(product => ({
      productId: String(product._id),
      name: product.name,
      category: product.category,
      weight: product.weight
    }));

    // Financial analytics
    const financial = financialSummary[0] || {
      productSales: 0,
      deliveryBaseCharges: 0,
      deliveryDiscounts: 0,
      deliveryCharges: 0,
      handlingCharges: 0,
      totalRevenue: 0,
      totalOrders: 0
    };

    // Final response
    return res.status(200).json({
      success: true,
      message: 'Reports fetched successfully.',

      filters: {
        from: startDateString,
        to: endDateString,
        timezone: 'Asia/Kolkata'
      },

      summary: {
        totalOrders: summary.totalOrders || 0,
        totalRevenue: summary.totalRevenue || 0,
        deliveredRevenue: summary.deliveredRevenue || 0,
        cancelledOrders: summary.cancelledOrders || 0,
        averageOrderValue: Math.round(
          summary.averageOrderValue || 0
        ),
        totalCustomers
      },

      statusSummary,
      dailySales,
      topProducts,
      paymentSummary,

      salesAnalytics: {
        categorySales,
        totalCategoryRevenue: categorySales.reduce(
          (total, item) => total + item.revenue,
          0
        )
      },

      productAnalytics: {
        totalProductsSold: productSales.length,
        totalQuantitySold: productSales.reduce(
          (total, item) => total + item.quantitySold,
          0
        ),
        topProducts,
        slowMovingProducts
      },

      customerAnalytics: {
        totalCustomers,
        newCustomers,
        repeatCustomers,
        singleOrderCustomers,
        topCustomers
      },

      inventoryAnalytics: {
        ...inventorySummary,
        lowStockProducts: lowStockItems,
        outOfStockProducts: outOfStockItems
      },

      financialAnalytics: {
        productSales: financial.productSales,
        deliveryBaseCharges: financial.deliveryBaseCharges,
        deliveryDiscounts: financial.deliveryDiscounts,
        deliveryCharges: financial.deliveryCharges,
        handlingCharges: financial.handlingCharges,
        totalRevenue: financial.totalRevenue,
        totalOrders: financial.totalOrders,
        estimatedProfit: null,
        profitMessage:
          'Profit calculation requires product purchase cost.'
      }
    });

  } catch (error) {
    console.error('Admin reports error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to generate reports.'
    });
  }
};


// Admin: Get all-time product inventory stock summary
export const getAdminStockSummary = async (req, res) => {
    try {
        // Get active products directly from inventory
        const products = await Product.find({
            active: true
        })
            .select('_id name category weight stock')
            .sort({ name: 1, weight: 1 })
            .lean();

        // Get all non-cancelled orders
        const orders = await Order.find({
            status: { $ne: 'Cancelled' }
        })
            .select(
                'items.productId items.name items.weight items.quantity'
            )
            .lean();

        // Calculate sold quantity
        const soldMap = new Map();

        for (const order of orders) {
            for (const item of order.items || []) {
                const productId = String(
                    item.productId || ''
                ).trim();

                const weight = String(
                    item.weight || ''
                ).trim();

                if (!productId || !weight) continue;

                const key = `${productId}::${weight}`;

                const currentSold = soldMap.get(key) || 0;

                soldMap.set(
                    key,
                    currentSold + Number(item.quantity || 0)
                );
            }
        }

        // Build summary from inventory products
        const summary = products.map(product => {
            const productId = String(product._id);

            const key = `${productId}::${product.weight}`;

            return {
                productId,
                productName: product.name,
                category: product.category,
                weight: product.weight,
                sold: soldMap.get(key) || 0,
                available: Number(product.stock || 0)
            };
        });

        return res.status(200).json({
            success: true,
            totalProducts: summary.length,
            summary
        });

    } catch (error) {
        console.error('Admin stock summary error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch stock summary.'
        });
    }
};
