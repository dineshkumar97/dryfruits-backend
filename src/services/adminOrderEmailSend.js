
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const templatePath = path.join(
    __dirname,
    '../templates/admin-order-notification.html'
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

export const adminOrderEmailSend = async ({ order }) => {
    const emailUser = process.env.EMAIL_USER;
    const emailPassword = process.env.EMAIL_APP_PASSWORD;
    const adminEmail = process.env.ADMIN_EMAIL;

    if (!emailUser || !emailPassword || !adminEmail) {
        console.log('Admin order email skipped: missing email configuration.');
        return;
    }

    if (!fs.existsSync(templatePath)) {
        throw new Error('Admin order email template not found.');
    }

    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: emailUser,
            pass: emailPassword.replace(/\s/g, '')
        }
    });

    let html = fs.readFileSync(templatePath, 'utf8');

    const itemsHtml = (order.items || []).map(item => `
        <tr>
            <td style="padding:12px;border-bottom:1px solid #eee;">
                ${escapeHtml(item.name)}
                <br>
                <small>${escapeHtml(item.weight)}</small>
            </td>
            <td style="padding:12px;text-align:center;border-bottom:1px solid #eee;">
                ${Number(item.quantity) || 0}
            </td>
            <td style="padding:12px;text-align:right;border-bottom:1px solid #eee;">
                ${formatCurrency(Number(item.price) * Number(item.quantity))}
            </td>
        </tr>
    `).join('');

    const replacements = {
        orderId: escapeHtml(order.orderId || order._id),
        name: escapeHtml(order.customer?.name),
        email: escapeHtml(order.customer?.email),
        phone: escapeHtml(order.customer?.phone),
        paymentMethod: escapeHtml(order.paymentMethod),
        status: escapeHtml(order.status),
        items: `
            <table style="width:100%;border-collapse:collapse;">
                <thead>
                    <tr>
                        <th align="left">Product</th>
                        <th align="center">Qty</th>
                        <th align="right">Amount</th>
                    </tr>
                </thead>
                <tbody>${itemsHtml}</tbody>
            </table>
        `,
        totalAmount: formatCurrency(order.totalAmount)
    };

    for (const [key, value] of Object.entries(replacements)) {
        html = html.replaceAll(`{{${key}}}`, value);
    }

    await transporter.sendMail({
        from: `"RATASREE NUTRIX" <${emailUser}>`,
        to: adminEmail,
        subject: `New Order Received - ${order.orderId || order._id}`,
        text: [
            'A new order has been received.',
            `Order ID: ${order.orderId || order._id}`,
            `Customer: ${order.customer?.name || ''}`,
            `Email: ${order.customer?.email || ''}`,
            `Phone: ${order.customer?.phone || ''}`,
            `Total: ${formatCurrency(order.totalAmount)}`
        ].join('\n'),
        html
    });

    console.log(`Admin order notification sent to ${adminEmail}`);
};
