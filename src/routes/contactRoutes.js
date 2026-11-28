
import express from "express";

import {
  createContact,
  getMyContacts,
  getMyContactById,
  customerContactReply,
  getAllContacts,
  getContactById,
  updateContactStatus,
  sendContactReply
} from "../controllers/contactController.js";

import verifyToken, {
  authorizeRoles
} from "../middleware/verifyToken.js";

const router = express.Router();

// CUSTOMER ROUTES
router.post(
  "/",
  verifyToken,
  authorizeRoles("CUSTOMER"),
  createContact
);

router.get(
  "/my-enquiries",
  verifyToken,
  authorizeRoles("CUSTOMER"),
  getMyContacts
);

router.get(
  "/my-enquiries/:id",
  verifyToken,
  authorizeRoles("CUSTOMER"),
  getMyContactById
);

router.post(
  "/:id/customer-reply",
  verifyToken,
  authorizeRoles("CUSTOMER"),
  customerContactReply
);

// ADMIN ROUTES
router.get(
  "/",
  verifyToken,
  authorizeRoles("ADMIN"),
  getAllContacts
);

router.get(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN"),
  getContactById
);

router.patch(
  "/:id/status",
  verifyToken,
  authorizeRoles("ADMIN"),
  updateContactStatus
);

router.post(
  "/:id/reply",
  verifyToken,
  authorizeRoles("ADMIN"),
  sendContactReply
);

export default router;
