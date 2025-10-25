const Order = require('../models/Order');
const Product = require('../models/Product');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');
const Email = require('../utils/email');

// @desc    Create new order
// @route   POST /api/v1/orders
// @access  Private
exports.createOrder = catchAsync(async (req, res, next) => {
  const { items, shippingAddress, billingAddress, paymentMethod, shippingMethod } = req.body;
  
  // 1) Validate items and calculate totals
  let subtotal = 0;
  const orderItems = [];
  
  for (const item of items) {
    const product = await Product.findById(item.product);
    
    if (!product) {
      return next(new AppError(`Product with ID ${item.product} not found`, 404));
    }
    
    if (product.inventory.quantity < item.quantity && !product.inventory.allowBackorder) {
      return next(new AppError(`Insufficient inventory for ${product.name}`, 400));
    }
    
    const itemTotal = product.priceDiscount || product.price * item.quantity;
    subtotal += itemTotal;
    
    orderItems.push({
      product: product._id,
      name: product.name,
      price: product.priceDiscount || product.price,
      quantity: item.quantity,
      image: product.images.find(img => img.isPrimary)?.url || product.images[0]?.url,
      sku: product.inventory.sku
    });
  }
  
  // 2) Calculate totals
  const shippingCost = shippingMethod.price || 0;
  const taxAmount = subtotal * 0.1; // 10% tax for example
  const totalAmount = subtotal + shippingCost + taxAmount;
  
  // 3) Create order
  const order = await Order.create({
    user: req.user.id,
    items: orderItems,
    shippingAddress,
    billingAddress: billingAddress || shippingAddress,
    paymentInfo: {
      paymentMethod,
      paymentStatus: 'pending'
    },
    shippingMethod,
    subtotal,
    taxAmount,
    shippingCost,
    totalAmount
  });
  
  // 4) Update product inventory
  for (const item of items) {
    await Product.findByIdAndUpdate(item.product, {
      $inc: { 
        'inventory.quantity': -item.quantity,
        'salesCount': item.quantity
      }
    });
  }
  
  // 5) Send confirmation email
  try {
    await new Email(req.user, order).sendOrderConfirmation();
  } catch (error) {
    console.log('Error sending email:', error);
  }
  
  res.status(201).json({
    status: 'success',
    data: {
      order
    }
  });
});

// @desc    Get user orders
// @route   GET /api/v1/orders/my-orders
// @access  Private
exports.getMyOrders = catchAsync(async (req, res, next) => {
  const orders = await Order.find({ user: req.user.id })
    .sort('-createdAt')
    .populate('items.product', 'name images');
  
  res.status(200).json({
    status: 'success',
    results: orders.length,
    data: {
      orders
    }
  });
});

// @desc    Get single order
// @route   GET /api/v1/orders/:id
// @access  Private
exports.getOrder = catchAsync(async (req, res, next) => {
  let query = Order.findById(req.params.id);
  
  // Users can only see their own orders, admins can see all
  if (req.user.role === 'user') {
    query = query.where('user').equals(req.user.id);
  }
  
  const order = await query.populate('user items.product');
  
  if (!order) {
    return next(new AppError('No order found with that ID', 404));
  }
  
  res.status(200).json({
    status: 'success',
    data: {
      order
    }
  });
});

// @desc    Update order status
// @route   PATCH /api/v1/orders/:id/status
// @access  Private/Admin
exports.updateOrderStatus = catchAsync(async (req, res, next) => {
  const { status, trackingNumber, carrier, note } = req.body;
  
  const order = await Order.findByIdAndUpdate(
    req.params.id,
    {
      status,
      ...(trackingNumber && { trackingNumber }),
      ...(carrier && { carrier })
    },
    {
      new: true,
      runValidators: true
    }
  );
  
  if (!order) {
    return next(new AppError('No order found with that ID', 404));
  }
  
  // Add to status history
  order.statusHistory.push({
    status,
    note: note || 'Status updated by admin'
  });
  
  await order.save();
  
  // Send status update email to user
  try {
    const user = await User.findById(order.user);
    await new Email(user, order).sendOrderStatusUpdate();
  } catch (error) {
    console.log('Error sending status update email:', error);
  }
  
  res.status(200).json({
    status: 'success',
    data: {
      order
    }
  });
});

// @desc    Get all orders (Admin)
// @route   GET /api/v1/orders
// @access  Private/Admin
exports.getAllOrders = catchAsync(async (req, res, next) => {
  const features = new APIFeatures(Order.find(), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();
  
  const orders = await features.query.populate('user', 'name email');
  
  res.status(200).json({
    status: 'success',
    results: orders.length,
    data: {
      orders
    }
  });
});