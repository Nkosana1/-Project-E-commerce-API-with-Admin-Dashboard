const nodemailer = require('nodemailer');

class Email {
  constructor(user, order = null) {
    this.to = user.email;
    this.firstName = user.name.split(' ')[0];
    this.from = `E-Commerce Store <${process.env.EMAIL_FROM}>`;
    this.order = order;
  }

  newTransport() {
    if (process.env.NODE_ENV === 'production') {
      // Sendgrid
      return nodemailer.createTransport({
        service: 'SendGrid',
        auth: {
          user: process.env.SENDGRID_USERNAME,
          pass: process.env.SENDGRID_PASSWORD
        }
      });
    }

    return nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: process.env.EMAIL_PORT,
      auth: {
        user: process.env.EMAIL_USERNAME,
        pass: process.env.EMAIL_PASSWORD
      }
    });
  }

  // Send the actual email
  async send(template, subject) {
    // 1) Render HTML based on a template
    const html = this.generateHTML(template);

    // 2) Define email options
    const mailOptions = {
      from: this.from,
      to: this.to,
      subject,
      html,
      text: this.generateText(template)
    };

    // 3) Create a transport and send email
    await this.newTransport().sendMail(mailOptions);
  }

  async sendWelcome() {
    await this.send('welcome', 'Welcome to Our E-Commerce Store!');
  }

  async sendOrderConfirmation() {
    await this.send('orderConfirmation', `Order Confirmation - ${this.order.orderNumber}`);
  }

  async sendOrderStatusUpdate() {
    await this.send('orderStatusUpdate', `Order Update - ${this.order.orderNumber}`);
  }

  async sendPasswordReset() {
    await this.send('passwordReset', 'Your password reset token (valid for 10 minutes)');
  }

  generateHTML(template) {
    // In a real app, you'd use a templating engine like Pug or EJS
    switch (template) {
      case 'welcome':
        return `
          <h1>Welcome to Our Store, ${this.firstName}!</h1>
          <p>Thank you for joining our e-commerce platform.</p>
          <p>We're excited to have you as a customer!</p>
        `;
      
      case 'orderConfirmation':
        return `
          <h1>Order Confirmation</h1>
          <p>Dear ${this.firstName},</p>
          <p>Thank you for your order! Here are your order details:</p>
          <p><strong>Order Number:</strong> ${this.order.orderNumber}</p>
          <p><strong>Total Amount:</strong> $${this.order.totalAmount}</p>
          <p>We'll notify you when your order ships.</p>
        `;
      
      case 'orderStatusUpdate':
        return `
          <h1>Order Status Update</h1>
          <p>Dear ${this.firstName},</p>
          <p>Your order ${this.order.orderNumber} status has been updated to: ${this.order.status}</p>
          ${this.order.trackingNumber ? `<p><strong>Tracking Number:</strong> ${this.order.trackingNumber}</p>` : ''}
        `;
      
      default:
        return '<p>Email content</p>';
    }
  }

  generateText(template) {
    // Plain text version of emails
    switch (template) {
      case 'welcome':
        return `Welcome to Our Store, ${this.firstName}!`;
      
      case 'orderConfirmation':
        return `Order ${this.order.orderNumber} confirmed. Total: $${this.order.totalAmount}`;
      
      default:
        return 'Email content';
    }
  }
}

module.exports = Email;