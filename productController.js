const Product = require('../models/Product');
const APIFeatures = require('../utils/apiFeatures');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');

// @desc    Get all products
// @route   GET /api/v1/products
// @access  Public
exports.getAllProducts = catchAsync(async (req, res, next) => {
  const features = new APIFeatures(Product.find(), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();
  
  const products = await features.query;
  
  res.status(200).json({
    status: 'success',
    results: products.length,
    data: {
      products
    }
  });
});

// @desc    Get single product
// @route   GET /api/v1/products/:id
// @access  Public
exports.getProduct = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id).populate('reviews');
  
  if (!product) {
    return next(new AppError('No product found with that ID', 404));
  }
  
  res.status(200).json({
    status: 'success',
    data: {
      product
    }
  });
});

// @desc    Create new product
// @route   POST /api/v1/products
// @access  Private/Vendor
exports.createProduct = catchAsync(async (req, res, next) => {
  // Add vendor to req.body
  req.body.vendor = req.user.id;
  
  const product = await Product.create(req.body);
  
  res.status(201).json({
    status: 'success',
    data: {
      product
    }
  });
});

// @desc    Update product
// @route   PATCH /api/v1/products/:id
// @access  Private/Vendor
exports.updateProduct = catchAsync(async (req, res, next) => {
  let product = await Product.findById(req.params.id);
  
  if (!product) {
    return next(new AppError('No product found with that ID', 404));
  }
  
  // Check if user is vendor or admin
  if (product.vendor.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new AppError('You can only update your own products', 403));
  }
  
  product = await Product.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true
  });
  
  res.status(200).json({
    status: 'success',
    data: {
      product
    }
  });
});

// @desc    Delete product
// @route   DELETE /api/v1/products/:id
// @access  Private/Vendor
exports.deleteProduct = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);
  
  if (!product) {
    return next(new AppError('No product found with that ID', 404));
  }
  
  // Check if user is vendor or admin
  if (product.vendor.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new AppError('You can only delete your own products', 403));
  }
  
  await Product.findByIdAndDelete(req.params.id);
  
  res.status(204).json({
    status: 'success',
    data: null
  });
});

// @desc    Get products by vendor
// @route   GET /api/v1/products/vendor/my-products
// @access  Private/Vendor
exports.getVendorProducts = catchAsync(async (req, res, next) => {
  const features = new APIFeatures(
    Product.find({ vendor: req.user.id }), 
    req.query
  )
    .filter()
    .sort()
    .limitFields()
    .paginate();
  
  const products = await features.query;
  
  res.status(200).json({
    status: 'success',
    results: products.length,
    data: {
      products
    }
  });
});

// @desc    Update product inventory
// @route   PATCH /api/v1/products/:id/inventory
// @access  Private/Vendor
exports.updateInventory = catchAsync(async (req, res, next) => {
  const { quantity, operation } = req.body;
  
  const product = await Product.findById(req.params.id);
  
  if (!product) {
    return next(new AppError('No product found with that ID', 404));
  }
  
  // Check if user is vendor or admin
  if (product.vendor.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new AppError('You can only update your own products', 403));
  }
  
  let newQuantity;
  if (operation === 'add') {
    newQuantity = product.inventory.quantity + quantity;
  } else if (operation === 'subtract') {
    newQuantity = product.inventory.quantity - quantity;
    if (newQuantity < 0 && !product.inventory.allowBackorder) {
      return next(new AppError('Insufficient inventory', 400));
    }
  } else {
    newQuantity = quantity;
  }
  
  product.inventory.quantity = newQuantity;
  
  // Update status if out of stock
  if (newQuantity <= 0 && !product.inventory.allowBackorder) {
    product.status = 'out_of_stock';
  } else if (product.status === 'out_of_stock') {
    product.status = 'active';
  }
  
  await product.save();
  
  res.status(200).json({
    status: 'success',
    data: {
      product
    }
  });
});