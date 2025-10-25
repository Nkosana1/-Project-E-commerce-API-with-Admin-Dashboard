const express = require('express');
const {
  getDashboardStats,
  getSalesReport,
  getUserAnalytics,
  updateSystemSettings
} = require('../controllers/adminController');
const { protect, restrictTo } = require('../middleware/auth');

const router = express.Router();

// All admin routes require authentication and admin role
router.use(protect);
router.use(restrictTo('admin'));

router.get('/dashboard/stats', getDashboardStats);
router.get('/reports/sales', getSalesReport);
router.get('/analytics/users', getUserAnalytics);
router.patch('/settings', updateSystemSettings);

module.exports = router;