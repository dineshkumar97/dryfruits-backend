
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

export const orderStatusEmailSend = async ({ order }) => {
    // Send status email only when order is delivered.
    if (order.status !== 'Delivered') {
        return;
    }

    const emailUser = process.env.EMAIL_USER;
    const emailPassword = process.env.EMAIL_PASSWORD;
    const customerEmail = order.customer?.email;

    if (!emailUser || !emailPassword) {
        throw new Error('Email configuration is missing.');
    }

    if (
        typeof customerEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
    ) {
        console.log('Delivery email skipped: invalid customer email.');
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
        },
        pool: true,
        maxConnections: 3,
        maxMessages: 100
    });

    let html = fs.readFileSync(templatePath, 'utf8');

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

    const deliveryDate = formatDate(
        order.deliveredAt || order.updatedAt
    );

    const replacements = {
        name: escapeHtml(order.customer?.name),
        orderId: escapeHtml(order.orderId || order._id),
        status: 'Delivered',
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
        subject: `Your Order Has Been Delivered - ${order.orderId || order._id}`,
        text: [
            `Hello ${order.customer?.name || ''},`,
            '',
            `Your order ${order.orderId || order._id} has been successfully delivered!`,
            `Delivery Date: ${deliveryDate}`,
            `Payment Method: ${order.paymentMethod}`,
            `Total Amount: ${formatCurrency(order.totalAmount)}`,
            '',
            'Thank you for shopping with RATASREE NUTRIX!'
        ].join('\n'),
        html
    });

    console.log(`Delivery confirmation email sent to ${customerEmail}`);
};
