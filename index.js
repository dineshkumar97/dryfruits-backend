import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import helmet from "helmet";
import cors from "cors";
import { setServers } from "node:dns/promises";
import serverless from "serverless-http";
import { createServer } from "node:http";
import { Server } from "socket.io";

import userDetailsRouter from "./src/routes/userDetailsRouter.js";
import categoryRoutes from "./src/routes/categoryRoutes.js";
import productRoutes from "./src/routes/productRoutes.js";
import inventoryRoutes from "./src/routes/inventoryRoutes.js";
import orderRoutes from "./src/routes/orderRoutes.js";
import contactRoutes from "./src/routes/contactRoutes.js";
import bulkPurchaseRoutes from "./src/routes/bulkPurchaseRoutes.js";
import bulkStockRoutes from "./src/routes/bulkStockRoutes.js";
import storeSettingsRoutes from "./src/routes/storeSettingsRoutes.js";
import whatsappRoutes from "./src/routes/whatsappRoutes.js";
import sitemapRoutes from "./src/routes/sitemapRoutes.js";
import { errorHandler } from "./src/middleware/errorHandler.js";
import { requestLogger } from "./src/middleware/requestLogger.js";
import { initializeSocket } from "./socket-server.js";

setServers(["1.1.1.1", "8.8.8.8"]);

const app = express();
app.use(requestLogger);
app.use(helmet());
// =====================================================
// CORS
// =====================================================

const allowedOrigins = [
  "http://localhost:4200",
  "http://127.0.0.1:4300", 
  "https://main.d278yotn95mf53.amplifyapp.com",
  "https://ratasreenutrix.com",
  "https://www.ratasreenutrix.com"
];
app.use(
  cors({
    origin: allowedOrigins,
    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS"
    ],
    allowedHeaders: [
      "Content-Type",
      "Authorization"
    ],
    credentials: true
  })
);
// =====================================================
// BODY PARSER
// =====================================================

app.use(
  express.json({
    limit: "10mb"
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "10mb"
  })
);

// =====================================================
// ROUTES
// =====================================================

app.use(
  "/dry-fruits-be-nut/user",
  userDetailsRouter
);

app.use(
    "/dry-fruits-be-nut/category",
    categoryRoutes
);

app.use(
    "/dry-fruits-be-nut/product",
    productRoutes
);

app.use(
    "/dry-fruits-be-nut/inventory",
    inventoryRoutes
);
app.use(
  "/dry-fruits-be-nut/order",
  orderRoutes
);
app.use(
  "/dry-fruits-be-nut/contact",
  contactRoutes
);

app.use("/dry-fruits-be-nut/bulk-purchase", bulkPurchaseRoutes);
app.use("/dry-fruits-be-nut/bulk-stock", bulkStockRoutes);
app.use("/dry-fruits-be-nut/store-settings", storeSettingsRoutes);
app.use("/dry-fruits-be-nut/webhook/whatsapp",whatsappRoutes);
app.use("/sitemap.xml", sitemapRoutes);

app.use(errorHandler);
// =====================================================
// HEALTH CHECK
// =====================================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Node.js Express API is working"
  });
});

// =====================================================
// MONGODB
// =====================================================

let dbConnectionPromise;

const connectDatabase = async () => {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!dbConnectionPromise) {
    dbConnectionPromise = mongoose
      .connect(process.env.DATABASE_URL)
      .then(() => {
        console.log(
          "MongoDB connected successfully"
        );
      })
      .catch((error) => {
        dbConnectionPromise = null;

        console.error(
          "MongoDB connection error:",
          error
        );

        throw error;
      });
  }

  await dbConnectionPromise;
};

// =====================================================
// SOCKET.IO
// =====================================================

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true
  }
});

// initializeSocket(io);

// =====================================================
// LAMBDA HANDLER
// =====================================================

const serverlessHandler = serverless(app, {
  binary: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/octet-stream"
  ]
});

export const handler = async (
  event,
  context
) => {
  context.callbackWaitsForEmptyEventLoop = false;

  await connectDatabase();

  return serverlessHandler(
    event,
    context
  );
};

// =====================================================
// LOCAL SERVER
// =====================================================

if (process.env.NODE_ENV !== "production") {
  const PORT = process.env.PORT || 3000;

  connectDatabase()
    .then(() => {
      httpServer.listen(
        PORT,
        () => {
          console.log(
            `Local server running: http://localhost:${PORT}`
          );
        }
      );
    })
    .catch((error) => {
      console.error(
        "Failed to start local server:",
        error
      );
    });
}





/*

db.orders.deleteMany({});
db.bulkpurchases.deleteMany({});
db.bulkstocks.deleteMany({});
db.packagingbatches.deleteMany({});
db.userdetails.deleteMany({ role: "CUSTOMER" });
db.products.updateMany({},{
    $set: {
      stock: 0
    }
  }); 

  */
 