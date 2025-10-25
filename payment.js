const express = require('express');
const {
  createPaymentIntent,
  confirmPayment,
  handleWebhook,
  createPortalSession
} = require('../controllers/paymentController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.post('/create-payment-intent', protect, createPaymentIntent);
router.post('/confirm-payment', protect, confirmPayment);
router.post('/create-portal-session', protect, createPortalSession);

// Webhook route must be without body parsing middleware
router.post('/webhook', express.raw({ type: 'application/json' }), handleWebhook);

module.exports = router;