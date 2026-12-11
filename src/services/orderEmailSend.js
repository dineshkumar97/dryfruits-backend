
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const templatePath = path.join(
    __dirname,
    '../templates//order-confirmation.html'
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

export const orderEmailSend = async ({ order }) => {
    const emailUser = process.env.EMAIL_USER;
    const emailPassword = process.env.EMAIL_PASSWORD;

    const customerEmail = order?.customer?.email?.trim();
console.log('Order email diagnostics:', {
    customerEmailPresent: Boolean(customerEmail),
    customerEmailValid:
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail || ''),
    emailUserPresent: Boolean(emailUser),
    emailPasswordPresent: Boolean(emailPassword)
});
    // Validate email configuration and customer email.
    if (
        !customerEmail ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) ||
        !emailUser ||
        !emailPassword
    ) {
        console.log(
            'Order email skipped: missing or invalid email configuration/customer email.'
        );
        return;
    }

    if (!fs.existsSync(templatePath)) {
        throw new Error(
            `Order email template not found: ${templatePath}`
        );
    }

    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: emailUser,
            pass: emailPassword.replace(/\s/g, '')
        }
    });

    let html = fs.readFileSync(templatePath, 'utf8');

    // Generate order item rows.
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
                ${formatCurrency(
                    Number(item.price) * Number(item.quantity)
                )}
            </td>
        </tr>
    `).join('');

    const replacements = {
        name: escapeHtml(order.customer?.name),
        orderId: escapeHtml(order.orderId || order._id),
        orderDate: escapeHtml(
            new Intl.DateTimeFormat('en-IN', {
                dateStyle: 'medium',
                timeZone: 'Asia/Kolkata'
            }).format(order.createdAt || new Date())
        ),
        paymentMethod: escapeHtml(order.paymentMethod),
        status: escapeHtml(order.status),
        items: itemsHtml,
        subtotal: formatCurrency(order.subtotal),
        deliveryCharge: formatCurrency(order.deliveryCharge),
        handlingCharge: formatCurrency(order.handlingCharge),
        totalAmount: formatCurrency(order.totalAmount)
    };

    // Replace template placeholders.
    for (const [key, value] of Object.entries(replacements)) {
        html = html.replaceAll(`{{${key}}}`, value);
    }

    // Plain-text fallback.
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

    await transporter.sendMail({
        from: `"RATASREE NUTRIX" <${emailUser}>`,
        to: customerEmail,
        subject: `Order Confirmation - ${order.orderId || order._id}`,
        text,
        html
    });

    console.log(
        `Order confirmation email sent to ${customerEmail}`
    );
};
