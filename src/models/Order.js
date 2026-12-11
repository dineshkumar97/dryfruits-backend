
import mongoose from 'mongoose';

// Packaging batch allocation for each sold product
const batchAllocationSchema = new mongoose.Schema({
    batchId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'PackagingBatch',
        required: true
    },
    batchNumber: {
        type: String,
        required: true
    },
    quantity: {
        type: Number,
        required: true,
        min: 1
    },
    costPerPack: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    }
}, { _id: false });

// Order item schema
const orderItemSchema = new mongoose.Schema({
    category: {
        type: String,
        required: true,
        trim: true,
        default: 'Uncategorized'
    },
    productId: {
        type: String,
        required: true
    },
    name: {
        type: String,
        required: true
    },
    image: {
        type: String,
        default: ''
    },
    weight: {
        type: String,
        required: true
    },
    price: {
        type: Number,
        required: true,
        min: 0
    },
    oldPrice: {
        type: Number,
        default: 0
    },
    quantity: {
        type: Number,
        required: true,
        min: 1
    },
    batchAllocations: {
        type: [batchAllocationSchema],
        default: []
    },
    purchaseCost: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    },
    totalPurchaseCost: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    }
}, { _id: false });

// Order tracking history schema
const trackingHistorySchema = new mongoose.Schema({
    status: {
        type: String,
        enum: [
            'Confirmed',
            'Processing',
            'Shipped',
            'Out for Delivery',
            'Delivered',
            'Cancelled'
        ],
        required: true
    },
    note: {
        type: String,
        trim: true,
        default: ''
    },
    updatedAt: {
        type: Date,
        default: Date.now
    },
    updatedBy: {
        type: String,
        enum: ['SYSTEM', 'ADMIN', 'CUSTOMER'],
        default: 'SYSTEM'
    }
}, { _id: false });

// Customer details schema
const customerSchema = new mongoose.Schema({
    uniqueUserId: {
        type: String
    },
    name: {
        type: String,
        required: true
    },
    mobile: {
        type: String,
        required: true
    },
    email: {
        type: String,
        default: ''
    },
    address: {
        type: String,
        required: true
    },
    city: {
        type: String,
        required: true
    },
    pincode: {
        type: String,
        required: true
    },
    deliveryPhone: {
        type: String,
        required: true,
        match: /^[6-9][0-9]{9}$/
    },
    deliveryPersonName: {
        type: String,
        required: true,
        trim: true,
        minlength: 3
    },
    deliveryPersonEmail: {
        type: String,
        default: '',
        trim: true,
        lowercase: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    }
}, { _id: false });

// Main order schema
const orderSchema = new mongoose.Schema({
    orderId: {
        type: String,
        unique: true
    },

    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },

    customer: {
        type: customerSchema,
        required: true
    },

    items: {
        type: [orderItemSchema],
        required: true
    },

    // Order pricing
    subtotal: {
        type: Number,
        required: true,
        min: 0
    },
    deliveryBaseCharge: {
        type: Number,
        default: 0,
        min: 0
    },
    deliveryDiscount: {
        type: Number,
        default: 0,
        min: 0
    },
    freeDeliveryMinimum: {
        type: Number,
        default: 0,
        min: 0
    },
    deliveryCharge: {
        type: Number,
        default: 0,
        min: 0
    },
    handlingCharge: {
        type: Number,
        default: 0,
        min: 0
    },
    totalAmount: {
        type: Number,
        required: true,
        min: 0
    },

    // Payment information
    paymentMethod: {
        type: String,
        enum: ['COD', 'ONLINE'],
        required: true
    },

    // Current order status
    status: {
        type: String,
        enum: [
            'Confirmed',
            'Processing',
            'Shipped',
            'Out for Delivery',
            'Delivered',
            'Cancelled'
        ],
        default: 'Confirmed'
    },

    // Complete order tracking timeline
    trackingHistory: {
        type: [trackingHistorySchema],
        default: []
    },

    // Estimated delivery date
    estimatedDeliveryDate: {
        type: Date,
        default: null
    },

    // Optional shipment information
    trackingNumber: {
        type: String,
        trim: true,
        default: ''
    },
    courierName: {
        type: String,
        trim: true,
        default: ''
    },
    trackingUrl: {
        type: String,
        trim: true,
        default: ''
    },

    // Cancellation information
    cancellation: {
        reason: {
            type: String,
            default: ''
        },
        additionalComments: {
            type: String,
            default: ''
        },
        cancelledBy: {
            type: String,
            enum: ['CUSTOMER', 'ADMIN'],
            default: null
        },
        cancelledAt: {
            type: Date,
            default: null
        }
    }

}, { timestamps: true });

// Useful indexes for customer order history and admin order listing
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });

const Order = mongoose.model('Order', orderSchema);

export default Order;
