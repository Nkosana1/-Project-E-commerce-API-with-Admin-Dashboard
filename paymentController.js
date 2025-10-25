const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const Order = require('../models/Order');
const User = require('../models/User');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');

// @desc    Create payment intent
// @route   POST /api/v1/payments/create-payment-intent
// @access  Private
exports.createPaymentIntent = catchAsync(async (req, res, next) => {
  const { orderId } = req.body;
  
  const order = await Order.findById(orderId);
  
  if (!order) {
    return next(new AppError('Order not found', 404));
  }
  
  // Verify order belongs to user
  if (order.user.toString() !== req.user.id) {
    return next(new AppError('Not authorized to pay for this order', 403));
  }
  
  // Verify order is still pending payment
  if (order.paymentInfo.paymentStatus !== 'pending') {
    return next(new AppError('Order payment already processed', 400));
  }
  
  // Create payment intent
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(order.totalAmount * 100), // Convert to cents
    currency: 'usd',
    metadata: {
      orderId: order._id.toString(),
      userId: req.user.id
    },
    automatic_payment_methods: {
      enabled: true,
    },
  });
  
  res.status(200).json({
    status: 'success',
    data: {
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id
    }
  });
});

// @desc    Confirm payment and update order
// @route   POST /api/v1/payments/confirm-payment
// @access  Private
exports.confirmPayment = catchAsync(async (req, res, next) => {
  const { paymentIntentId, orderId } = req.body;
  
  // Retrieve payment intent from Stripe
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
  
  if (paymentIntent.status !== 'succeeded') {
    return next(new AppError('Payment not successful', 400));
  }
  
  // Update order payment status
  const order = await Order.findByIdAndUpdate(
    orderId,
    {
      'paymentInfo.paymentStatus': 'paid',
      'paymentInfo.paidAt': Date.now(),
      'paymentInfo.paymentId': paymentIntentId,
      status: 'confirmed'
    },
    { new: true }
  );
  
  if (!order) {
    return next(new AppError('Order not found', 404));
  }
  
  res.status(200).json({
    status: 'success',
    data: {
      order
    }
  });
});

// @desc    Handle Stripe webhooks
// @route   POST /api/v1/payments/webhook
// @access  Public (Stripe calls this)
exports.handleWebhook = catchAsync(async (req, res, next) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.log(`Webhook signature verification failed.`, err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  switch (event.type) {
    case 'payment_intent.succeeded':
      const paymentIntent = event.data.object;
      await handlePaymentSuccess(paymentIntent);
      break;
    case 'payment_intent.payment_failed':
      const failedPayment = event.data.object;
      await handlePaymentFailure(failedPayment);
      break;
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  res.json({ received: true });
});

// Helper functions for webhook handling
const handlePaymentSuccess = async (paymentIntent) => {
  const orderId = paymentIntent.metadata.orderId;
  
  await Order.findByIdAndUpdate(orderId, {
    'paymentInfo.paymentStatus': 'paid',
    'paymentInfo.paidAt': Date.now(),
    status: 'confirmed'
  });
  
  console.log(`Payment successful for order ${orderId}`);
};

const handlePaymentFailure = async (paymentIntent) => {
  const orderId = paymentIntent.metadata.orderId;
  
  await Order.findByIdAndUpdate(orderId, {
    'paymentInfo.paymentStatus': 'failed'
  });
  
  console.log(`Payment failed for order ${orderId}`);
};

// @desc    Create Stripe customer portal session
// @route   POST /api/v1/payments/create-portal-session
// @access  Private
exports.createPortalSession = catchAsync(async (req, res, next) => {
  const { returnUrl } = req.body;
  
  // This is where you'd retrieve the Stripe customer ID from your database
  // For now, we'll create a session without a specific customer
  const session = await stripe.billingPortal.sessions.create({
    return_url: returnUrl,
  });
  
  res.status(200).json({
    status: 'success',
    data: {
      url: session.url
    }
  });
});