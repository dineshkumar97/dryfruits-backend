
import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema({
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
  }
}, { _id: false });

const orderSchema = new mongoose.Schema({

  orderId: {
    type: String,
    unique: true
  },

  // Customer reference
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  customer: {
    name: { type: String, required: true },
    mobile: { type: String, required: true },
    email: { type: String, default: '' },
    address: { type: String, required: true },
    city: { type: String, required: true },
    pincode: { type: String, required: true }
  },

  items: {
    type: [orderItemSchema],
    required: true
  },

  // Product subtotal after product discounts
  subtotal: {
    type: Number,
    required: true,
    min: 0
  },

  // Original delivery fee before discount
  deliveryBaseCharge: {
    type: Number,
    default: 12,
    min: 0
  },

  // Delivery discount
  deliveryDiscount: {
    type: Number,
    default: 12,
    min: 0
  },

  // Actual delivery amount customer pays
  deliveryCharge: {
    type: Number,
    default: 0,
    min: 0
  },

  // Handling charge
  handlingCharge: {
    type: Number,
    default: 2,
    min: 0
  },

  // Final payable amount including all charges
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
  }

}, {
  timestamps: true
});

const Order = mongoose.model('Order', orderSchema);

export default Order;
