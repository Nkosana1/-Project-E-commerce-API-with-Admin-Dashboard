const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const Review = require('../models/Review');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');

// @desc    Get dashboard statistics
// @route   GET /api/v1/admin/dashboard/stats
// @access  Private/Admin
exports.getDashboardStats = catchAsync(async (req, res, next) => {
  const today = new Date();
  const startOfToday = new Date(today.setHours(0, 0, 0, 0));
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startOfYear = new Date(today.getFullYear(), 0, 1);
  
  // Get total counts
  const totalUsers = await User.countDocuments();
  const totalProducts = await Product.countDocuments();
  const totalOrders = await Order.countDocuments();
  const totalRevenue = await Order.aggregate([
    { $match: { 'paymentInfo.paymentStatus': 'paid' } },
    { $group: { _id: null, total: { $sum: '$totalAmount' } } }
  ]);
  
  // Get today's stats
  const todayOrders = await Order.countDocuments({
    createdAt: { $gte: startOfToday }
  });
  
  const todayRevenue = await Order.aggregate([
    { 
      $match: { 
        'paymentInfo.paymentStatus': 'paid',
        createdAt: { $gte: startOfToday }
      } 
    },
    { $group: { _id: null, total: { $sum: '$totalAmount' } } }
  ]);
  
  // Get monthly revenue trend
  const monthlyRevenue = await Order.aggregate([
    {
      $match: {
        'paymentInfo.paymentStatus': 'paid',
        createdAt: { $gte: startOfYear }
      }
    },
    {
      $group: {
        _id: { $month: '$createdAt' },
        revenue: { $sum: '$totalAmount' },
        orders: { $sum: 1 }
      }
    },
    { $sort: { '_id': 1 } }
  ]);
  
  // Get top products
  const topProducts = await Order.aggregate([
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.product',
        totalSold: { $sum: '$items.quantity' },
        totalRevenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } }
      }
    },
    { $sort: { totalSold: -1 } },
    { $limit: 10 },
    {
      $lookup: {
        from: 'products',
        localField: '_id',
        foreignField: '_id',
        as: 'product'
      }
    },
    { $unwind: '$product' }
  ]);
  
  // Get recent orders
  const recentOrders = await Order.find()
    .sort('-createdAt')
    .limit(10)
    .populate('user', 'name email')
    .select('orderNumber totalAmount status createdAt');
  
  res.status(200).json({
    status: 'success',
    data: {
      stats: {
        totalUsers,
        totalProducts,
        totalOrders,
        totalRevenue: totalRevenue[0]?.total || 0,
        todayOrders,
        todayRevenue: todayRevenue[0]?.total || 0
      },
      monthlyRevenue,
      topProducts,
      recentOrders
    }
  });
});

// @desc    Get sales report
// @route   GET /api/v1/admin/reports/sales
// @access  Private/Admin
exports.getSalesReport = catchAsync(async (req, res, next) => {
  const { startDate, endDate, groupBy = 'day' } = req.query;
  
  let matchStage = { 'paymentInfo.paymentStatus': 'paid' };
  
  if (startDate && endDate) {
    matchStage.createdAt = {
      $gte: new Date(startDate),
      $lte: new Date(endDate)
    };
  }
  
  let groupStage;
  switch (groupBy) {
    case 'month':
      groupStage = {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' }
        }
      };
      break;
    case 'week':
      groupStage = {
        _id: {
          year: { $year: '$createdAt' },
          week: { $week: '$createdAt' }
        }
      };
      break;
    default: // day
      groupStage = {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' }
        }
      };
  }
  
  const salesReport = await Order.aggregate([
    { $match: matchStage },
    {
      $group: {
        ...groupStage,
        totalRevenue: { $sum: '$totalAmount' },
        totalOrders: { $sum: 1 },
        averageOrderValue: { $avg: '$totalAmount' }
      }
    },
    { $sort: { '_id': 1 } }
  ]);
  
  res.status(200).json({
    status: 'success',
    results: salesReport.length,
    data: {
      salesReport
    }
  });
});

// @desc    Get user analytics
// @route   GET /api/v1/admin/analytics/users
// @access  Private/Admin
exports.getUserAnalytics = catchAsync(async (req, res, next) => {
  const userGrowth = await User.aggregate([
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' }
        },
        newUsers: { $sum: 1 }
      }
    },
    { $sort: { '_id': 1 } },
    { $limit: 12 }
  ]);
  
  const userOrders = await Order.aggregate([
    {
      $group: {
        _id: '$user',
        totalOrders: { $sum: 1 },
        totalSpent: { $sum: '$totalAmount' }
      }
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user'
      }
    },
    { $unwind: '$user' },
    { $sort: { totalSpent: -1 } },
    { $limit: 20 }
  ]);
  
  res.status(200).json({
    status: 'success',
    data: {
      userGrowth,
      topCustomers: userOrders
    }
  });
});

// @desc    Update system settings
// @route   PATCH /api/v1/admin/settings
// @access  Private/Admin
exports.updateSystemSettings = catchAsync(async (req, res, next) => {
  const {
    storeName,
    currency,
    taxRate,
    shippingMethods,
    lowStockAlert
  } = req.body;
  
  // In a real application, you'd save these to a Settings model
  // For now, we'll just return the updated settings
  const updatedSettings = {
    storeName: storeName || 'E-Commerce Store',
    currency: currency || 'USD',
    taxRate: taxRate || 0.1,
    shippingMethods: shippingMethods || [
      { name: 'Standard', price: 4.99, estimatedDays: '5-7' },
      { name: 'Express', price: 9.99, estimatedDays: '2-3' }
    ],
    lowStockAlert: lowStockAlert || 10,
    updatedAt: new Date()
  };
  
  res.status(200).json({
    status: 'success',
    data: {
      settings: updatedSettings
    }
  });
});