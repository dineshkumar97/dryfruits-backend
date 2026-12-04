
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

    // Historical packaging cost per packet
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

    // Exact packaging batches used for this order item
    batchAllocations: {
        type: [batchAllocationSchema],
        default: []
    },

    // Historical purchase cost snapshot
    purchaseCost: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    },

    // Total purchase cost for this order item
    totalPurchaseCost: {
        type: Number,
        required: true,
        min: 0,
        default: 0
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
    },

    // Products included in the order
    items: {
        type: [orderItemSchema],
        required: true
    },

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

    paymentMethod: {
        type: String,
        enum: ['COD', 'ONLINE'],
        required: true
    },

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

}, {
    timestamps: true
});

// Create Order model
const Order = mongoose.model('Order', orderSchema);

export default Order;
