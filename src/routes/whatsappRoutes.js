
import express from "express";
import {
  verifyWhatsAppWebhook,
  receiveWhatsAppWebhook
} from "../controllers/whatsappController.js";

const router = express.Router();

router.get("/", verifyWhatsAppWebhook);
router.post("/", receiveWhatsAppWebhook);

export default router;
