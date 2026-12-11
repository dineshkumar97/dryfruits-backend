
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const templatePath = path.join(
    __dirname,
    '../templates/order-status-update.html'
);

const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);

const formatCurrency = (value) =>
    `₹${Number(value || 0).toFixed(2)}`;

const formatDate = (value) => {
    if (!value) return 'Not available';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return 'Not available';
    }

    return date.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
};

export const orderStatusEmailSend = async ({
    order,
    previousStatus
}) => {
    const emailUser = process.env.EMAIL_USER;
    const emailPassword = process.env.EMAIL_PASSWORD;
    const customerEmail = order.customer?.email;

    if (!emailUser || !emailPassword) {
        console.log('Status email skipped: missing email configuration.');
        return;
    }

    if (
        typeof customerEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
    ) {
        console.log('Status email skipped: invalid customer email.');
        return;
    }

    if (!fs.existsSync(templatePath)) {
        throw new Error('Order status email template not found.');
    }

    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: emailUser,
            pass: emailPassword.replace(/\s/g, '')
        }
    });

    let html = fs.readFileSync(templatePath, 'utf8');

    const isDelivered = order.status === 'Delivered';

    const heading = {
        Confirmed: 'Your Order Is Confirmed!',
        Processing: 'Your Order Is Being Prepared!',
        Shipped: 'Your Order Has Been Shipped!',
        'Out for Delivery': 'Your Order Is Out for Delivery!',
        Delivered: 'Your Order Has Been Delivered!',
        Cancelled: 'Your Order Has Been Cancelled!'
    }[order.status] || 'Your Order Has Been Updated!';

    const statusMessage = {
        Confirmed: 'We have received your order and will prepare it with care.',
        Processing: 'We are carefully preparing your order.',
        Shipped: 'Your order is on its way!',
        'Out for Delivery': 'Your order is on its way to your doorstep!',
        Delivered: 'Your order has been successfully delivered. We hope you enjoy your purchase!',
        Cancelled: 'Your order has been cancelled.'
    }[order.status] || 'Your order status has been updated.';

    const itemsHtml = (order.items || []).map(item => `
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

    const itemsTable = `
        <table width="100%" cellpadding="0" cellspacing="0"
            style="border-collapse:collapse;">
            <thead>
                <tr style="background:#f7f5ed;">
                    <th align="left" style="padding:10px;">Product</th>
                    <th align="center" style="padding:10px;">Qty</th>
                    <th align="right" style="padding:10px;">Amount</th>
                </tr>
            </thead>
            <tbody>${itemsHtml}</tbody>
        </table>
    `;

    const deliveryDate = isDelivered
        ? formatDate(
            order.deliveredAt ||
            order.updatedAt ||
            new Date()
        )
        : 'Not applicable';

    const replacements = {
        heading: escapeHtml(heading),
        name: escapeHtml(order.customer?.name),
        statusMessage: escapeHtml(statusMessage),
        orderId: escapeHtml(order.orderId || order._id),
        status: escapeHtml(order.status),
        deliveryDate: escapeHtml(deliveryDate),
        items: itemsTable,
        paymentMethod: escapeHtml(order.paymentMethod),
        totalAmount: formatCurrency(order.totalAmount)
    };

    for (const [key, value] of Object.entries(replacements)) {
        html = html.replaceAll(`{{${key}}}`, value);
    }

    await transporter.sendMail({
        from: `"RATASREE NUTRIX" <${emailUser}>`,
        to: customerEmail,
        subject: `${heading} - ${order.orderId || order._id}`,
        text: [
            `Hello ${order.customer?.name || ''},`,
            '',
            statusMessage,
            `Order ID: ${order.orderId || order._id}`,
            `Status: ${order.status}`,
            `Payment Method: ${order.paymentMethod}`,
            `Total Amount: ${formatCurrency(order.totalAmount)}`,
            `Delivery Date: ${deliveryDate}`,
            '',
            'Thank you for shopping with RATASREE NUTRIX!'
        ].join('\n'),
        html
    });

    console.log(`Order status email sent to ${customerEmail}`);
};
