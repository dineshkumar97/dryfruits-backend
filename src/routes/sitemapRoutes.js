
import express from "express";
import Product from "../models/Product.js";
import Category from "../models/Category.js";

const router = express.Router();

const WEBSITE_URL = "https://www.ratasreenutrix.com";

router.get("/", async (req, res) => {
    try {
        // Get active products
        const products = await Product.find({ active: true })
            .select("_id category updatedAt")
            .lean();

        // Get active categories
        const activeCategories = await Category.find({ active: true })
            .select("name")
            .lean();

        const activeCategoryNames = new Set(
            activeCategories.map(category => category.name.toLowerCase())
        );

        // Include products belonging to active categories only
        const productUrls = products
            .filter(product =>
                activeCategoryNames.has(product.category.toLowerCase())
            )
            .map(product => `
    <url>
        <loc>${WEBSITE_URL}/product-details/${product._id}</loc>
        <lastmod>${new Date(product.updatedAt || Date.now()).toISOString()}</lastmod>
        <changefreq>weekly</changefreq>
        <priority>0.8</priority>
    </url>`);

        const staticUrls = [
            "",
            "/products",
            "/about",
            "/contact",
            "/privacy-policy",
            "/terms-conditions",
            "/refund-policy"
        ].map(path => `
    <url>
        <loc>${WEBSITE_URL}${path}</loc>
        <changefreq>weekly</changefreq>
        <priority>${path === "" ? "1.0" : "0.7"}</priority>
    </url>`);

        const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...staticUrls, ...productUrls].join("")}
</urlset>`;

        res.set("Content-Type", "application/xml; charset=utf-8");
        res.status(200).send(sitemap);

    } catch (error) {
        console.error("Sitemap generation error:", error);
        res.status(500).send("Unable to generate sitemap");
    }
});

export default router;
