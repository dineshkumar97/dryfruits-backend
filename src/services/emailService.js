
import nodemailer from 'nodemailer';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================
// COMMON EMAIL CONFIGURATION
// ============================================

const emailUser = process.env.EMAIL_USER;

const emailPassword =
    process.env.EMAIL_APP_PASSWORD ||
    process.env.EMAIL_PASSWORD;

const transporter = nodemailer.createTransport(
    process.env.EMAIL_HOST
        ? {
            host: process.env.EMAIL_HOST,
            port: Number(process.env.EMAIL_PORT || 587),
            secure: process.env.EMAIL_SECURE === 'true',
            auth: {
                user: emailUser,
                pass: emailPassword?.replace(/\s/g, '')
            },
            pool: true,
            maxConnections: 3,
            maxMessages: 100
        }
        : {
            service: 'gmail',
            auth: {
                user: emailUser,
                pass: emailPassword?.replace(/\s/g, '')
            },
            pool: true,
            maxConnections: 3,
            maxMessages: 100
        }
);

// ============================================
// COMMON REUSABLE HELPERS
// ============================================

const readTemplate = async (templatePath) => {
    return fs.readFile(
        path.join(__dirname, templatePath),
        'utf8'
    );
};

const escapeHtml = (value = '') => {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
};

const formatCurrency = (value) => {
    return `₹${Number(value || 0).toFixed(2)}`;
};

const formatDate = (value) => {
    if (!value) return 'Not available';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return 'Not available';
    }

    return date.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Kolkata'
    });
};

const replaceTemplateValues = (html, replacements) => {
    for (const [key, value] of Object.entries(replacements)) {
        html = html.replaceAll(`{{${key}}}`, String(value ?? ''));
    }

    return html;
};

const getOrderItemsHtml = (items = []) => {
    return items.map(item => `
        <tr>
            <td style="padding:10px;border-bottom:1px solid #eee;">
                ${escapeHtml(item.name)}
                <br>
                <small>${escapeHtml(item.weight)}</small>
            </td>
            <td align="center" style="padding:10px;border-bottom:1px solid #eee;">
                ${Number(item.quantity) || 0}
            </td>
            <td align="right" style="padding:10px;border-bottom:1px solid #eee;">
                ${formatCurrency(
        Number(item.price) * Number(item.quantity)
    )}
            </td>
        </tr>
    `).join('');
};

const sendEmail = async ({
    to,
    subject,
    text,
    html,
    from = `"RATASREE NUTRIX" <${emailUser}>`
}) => {
    if (!emailUser || !emailPassword) {
        throw new Error('Email configuration is missing.');
    }

    if (!to) {
        throw new Error('Recipient email is required.');
    }

    return transporter.sendMail({
        from,
        to,
        subject,
        text,
        html
    });
};

// ============================================
// 1. EMPLOYEE CREATED EMAIL
// ============================================

export const sendEmployeeCreatedEmail = async ({
    name,
    employeeId,
    department,
    email,
    createdAt
}) => {
    const html = await readTemplate(
        '../templates/emails/employeeCreated.html'
    );

    const formattedDate = new Date(createdAt)
        .toLocaleDateString('en-GB')
        .replaceAll('/', '-');

    const finalHtml = replaceTemplateValues(html, {
        name: escapeHtml(name),
        employeeId: escapeHtml(employeeId),
        department: escapeHtml(department),
        email: escapeHtml(email),
        joiningDate: escapeHtml(formattedDate)
    });

    try {
        await sendEmail({
            from: `"HR Team" <${emailUser}>`,
            to: email,
            subject: 'Employee Account Created',
            html: finalHtml
        });

        console.log('Employee created email sent successfully');
    } catch (error) {
        console.error('Employee email failed:', error);
    }
};

// ============================================
// 2. FORGOT PASSWORD EMAIL
// ============================================

export const sendForgotPasswordEmail = async (
    employee,
    resetToken
) => {
    const html = await readTemplate(
        '../templates/emails/passwordReset.html'
    );

    const resetLink =
        `${process.env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(resetToken)}`;

    const finalHtml = replaceTemplateValues(html, {
        name: escapeHtml(employee.name),
        resetLink: escapeHtml(resetLink)
    });

    await sendEmail({
        from: `"HR Team" <${emailUser}>`,
        to: employee.email,
        subject: 'Reset Your Password',
        html: finalHtml
    });
};

// ============================================
// 3. SIGNUP CREATED EMAIL
// ============================================

export const sendSignupCreatedEmail = async ({
    name,
    email,
    uniqueUserId
}) => {
    try {
        const html = await readTemplate(
            '../templates/emails/signup.html'
        );

        const loginLink = `${process.env.FRONTEND_URL}/login`;

        const finalHtml = replaceTemplateValues(html, {
            name: escapeHtml(name),
            email: escapeHtml(email),
            uniqueUserId: escapeHtml(uniqueUserId),
            loginLink: escapeHtml(loginLink)
        });

        await sendEmail({
            from: `"RATASREE Support" <${emailUser}>`,
            to: email,
            subject: 'Welcome to RATASREE - Your Account Details',
            html: finalHtml
        });

        console.log('Welcome email sent successfully');

    } catch (error) {
        console.error('Account email failed:', error);
    }
};

// ============================================
// 4. CRON EMAIL
// ============================================

export const sendEmailJob = async () => {
    try {
        const html = await readTemplate(
            '../templates/emails/cronjob.html'
        );

        const formattedDate = new Date()
            .toLocaleDateString('en-GB')
            .replaceAll('/', '-');

        const finalHtml = replaceTemplateValues(html, {
            name: 'dinesh',
            employeeId: 'BMS00010',
            department: 'CSSE',
            email: 'dinesh@hmail.com',
            joiningDate: formattedDate
        });

        await sendEmail({
            from: `"HR Team" <${emailUser}>`,
            to: 'dineshkumarppn07@gmail.com',
            subject: 'Cron Job Created',
            html: finalHtml
        });

        console.log('Cron email sent successfully');

    } catch (error) {
        console.error('Cron email failed:', error);
        throw error;
    }
};

// ============================================
// 5. OTP EMAIL
// ============================================

export const otpEmailSend = async ({ name, otp }) => {
    const html = await readTemplate(
        '../templates/emails/login-otp.html'
    );

    const finalHtml = replaceTemplateValues(html, {
        name: escapeHtml(name),
        otp: escapeHtml(otp)
    });

    try {
        await sendEmail({
            from: `"HR Team" <${emailUser}>`,
            to: 'dineshkumarppn0@gmail.com',
            subject: 'Welcome! Your Account Has Been Created',
            html: finalHtml
        });

        console.log('OTP email sent successfully');

    } catch (error) {
        console.error('OTP email failed:', error);
    }
};

// ============================================
// 6. CONTACT REPLY EMAIL
// ============================================

export const sendContactReplyEmail = async ({
    name,
    email,
    subject,
    replyMessage
}) => {
    try {
        const html = await readTemplate(
            '../templates/emails/contactReply.html'
        );

        const finalHtml = replaceTemplateValues(html, {
            name: escapeHtml(name),
            subject: escapeHtml(subject),
            replyMessage: escapeHtml(replyMessage),
            year: new Date().getFullYear()
        });

        await sendEmail({
            from: `"RATASREE Support" <${emailUser}>`,
            to: email,
            subject: `Re: ${subject}`,
            html: finalHtml
        });

        console.log('Contact reply email sent successfully');

        return {
            success: true,
            message: 'Contact reply email sent successfully'
        };

    } catch (error) {
        console.error('Contact reply email failed:', error);
        throw error;
    }
};

// ============================================
// 7. CONTACT CONFIRMATION EMAIL
// ============================================

export const sendContactConfirmationEmail = async ({
    name,
    email,
    subject,
    message,
    createdAt
}) => {
    try {
        const html = await readTemplate(
            '../templates/emails/contactConfirmation.html'
        );

        const formattedDate = new Date(createdAt)
            .toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: 'Asia/Kolkata'
            });

        const finalHtml = replaceTemplateValues(html, {
            name: escapeHtml(name),
            subject: escapeHtml(subject),
            message: escapeHtml(message),
            createdAt: escapeHtml(formattedDate),
            year: new Date().getFullYear()
        });

        await sendEmail({
            from: `"RATASREE Support" <${emailUser}>`,
            to: email,
            subject: 'We received your message - RATASREE',
            html: finalHtml
        });

        console.log('Contact confirmation email sent successfully');

        return {
            success: true,
            message: 'Contact confirmation email sent successfully'
        };

    } catch (error) {
        console.error('Contact confirmation email failed:', error);
        throw error;
    }
};

// ============================================
// RATASREE NUTRIX ORDER EMAILS
// ============================================

// ============================================
// 8. CUSTOMER ORDER CONFIRMATION EMAIL
// ============================================

export const orderEmailSend = async ({ order }) => {
    const customerEmail = order?.customer?.email?.trim();

    if (
        typeof customerEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
    ) {
        console.log('Order email skipped: invalid customer email.');
        return;
    }

    const html = await readTemplate(
        '../templates/order-confirmation.html'
    );

    const replacements = {
        name: escapeHtml(order.customer?.name),
        orderId: escapeHtml(order.orderId || order._id),
        orderDate: escapeHtml(formatDate(order.createdAt)),
        paymentMethod: escapeHtml(order.paymentMethod),
        status: escapeHtml(order.status),
        items: getOrderItemsHtml(order.items),
        subtotal: formatCurrency(order.subtotal),
        deliveryCharge: formatCurrency(order.deliveryCharge),
        handlingCharge: formatCurrency(order.handlingCharge),
        totalAmount: formatCurrency(order.totalAmount)
    };

    const finalHtml = replaceTemplateValues(html, replacements);

    const text = [
        `Hello ${order.customer?.name || 'Customer'},`,
        '',
        'Thank you for placing your order with RATASREE NUTRIX.',
        '',
        `Order ID: ${order.orderId || order._id}`,
        `Order Date: ${replacements.orderDate}`,
        `Payment Method: ${order.paymentMethod}`,
        `Order Status: ${order.status}`,
        '',
        `Subtotal: ${formatCurrency(order.subtotal)}`,
        `Delivery Charge: ${formatCurrency(order.deliveryCharge)}`,
        `Handling Charge: ${formatCurrency(order.handlingCharge)}`,
        `Total Amount: ${formatCurrency(order.totalAmount)}`,
        '',
        'Thank you for choosing RATASREE NUTRIX!'
    ].join('\n');

    await sendEmail({
        to: customerEmail,
        subject: `Order Confirmation - ${order.orderId || order._id}`,
        text,
        html: finalHtml
    });

    console.log(`Order confirmation email sent to ${customerEmail}`);
};

// ============================================
// 9. ADMIN NEW ORDER NOTIFICATION EMAIL
// ============================================

export const adminOrderEmailSend = async ({ order }) => {
    const adminEmail = process.env.ADMIN_EMAIL || emailUser;

    if (!adminEmail) {
        throw new Error('Admin email configuration is missing.');
    }

    const html = await readTemplate(
        '../templates/admin-order-notification.html'
    );

    const replacements = {
        orderId: escapeHtml(order.orderId || order._id),
        name: escapeHtml(order.customer?.name),
        email: escapeHtml(order.customer?.email),
        phone: escapeHtml(order.customer?.mobile),
        paymentMethod: escapeHtml(order.paymentMethod),
        status: escapeHtml(order.status),
        items: getOrderItemsHtml(order.items),
        totalAmount: formatCurrency(order.totalAmount)
    };

    const finalHtml = replaceTemplateValues(html, replacements);

    const text = [
        'A new order has been received.',
        '',
        `Order ID: ${order.orderId || order._id}`,
        `Customer: ${order.customer?.name || ''}`,
        `Email: ${order.customer?.email || ''}`,
        `Phone: ${order.customer?.mobile || ''}`,
        `Payment Method: ${order.paymentMethod || ''}`,
        `Total Amount: ${formatCurrency(order.totalAmount)}`
    ].join('\n');

    await sendEmail({
        to: adminEmail,
        subject: `New Order Received - ${order.orderId || order._id}`,
        text,
        html: finalHtml
    });

    console.log(`Admin order notification sent to ${adminEmail}`);
};

// ============================================
// 10. CUSTOMER DELIVERY CONFIRMATION EMAIL
// ============================================

export const orderStatusEmailSend = async ({ order }) => {
    if (order?.status !== 'Delivered') {
        return;
    }

    const customerEmail = order?.customer?.email?.trim();

    if (
        typeof customerEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
    ) {
        console.log('Delivery email skipped: invalid customer email.');
        return;
    }

    const html = await readTemplate(
        '../templates/order-status-update.html'
    );

    const replacements = {
        name: escapeHtml(order.customer?.name),
        orderId: escapeHtml(order.orderId || order._id),
        status: 'Delivered',
        deliveryDate: escapeHtml(
            formatDate(order.deliveredAt || order.updatedAt)
        ),
        // Existing template already contains table headings.
        items: getOrderItemsHtml(order.items),
        paymentMethod: escapeHtml(order.paymentMethod),
        subtotal: formatCurrency(order.subtotal),
        deliveryCharge: formatCurrency(order.deliveryCharge),
        handlingCharge: formatCurrency(order.handlingCharge),
        totalAmount: formatCurrency(order.totalAmount)

    };

    const finalHtml = replaceTemplateValues(html, replacements);

    const text = [
        `Hello ${order.customer?.name || 'Customer'},`,
        '',
        `Your order ${order.orderId || order._id} has been successfully delivered!`,
        `Delivery Date: ${replacements.deliveryDate}`,
        `Payment Method: ${order.paymentMethod}`,
        `Total Amount: ${formatCurrency(order.totalAmount)}`,
        '',
        'Thank you for shopping with RATASREE NUTRIX!'
    ].join('\n');

    await sendEmail({
        to: customerEmail,
        subject: `Your Order Has Been Delivered - ${order.orderId || order._id}`,
        text,
        html: finalHtml
    });

    console.log(`Delivery confirmation email sent to ${customerEmail}`);
};
