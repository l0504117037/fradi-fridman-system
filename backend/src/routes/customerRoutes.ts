import { Router } from "express";
import { requireRole } from "../middleware/auth";
import {
  createCustomer,
  getCustomers,
  getCustomer,
  updateCustomer,
  deleteCustomer,
  addPurchase,
  getPurchases,
  addPurchasePayment,
  deletePurchase,
  addService,
  addServicePayment,
  deleteServiceRecord,
  getCustomerHistory,
} from "../controllers/customerController";

const router = Router();
const managerOnly = requireRole("manager");

// הרשימה פתוחה לכל משתמש מחובר (לבורר הלקוחות בלוח השנה); עובדת מקבלת רק שם וטלפון
router.get("/", getCustomers);
router.get("/:id", managerOnly, getCustomer);
router.get("/:customerId/purchases", managerOnly, getPurchases);
router.get("/:customerId/history", managerOnly, getCustomerHistory);

// כתיבה — מנהלת בלבד
router.post("/", managerOnly, createCustomer);
router.put("/:id", managerOnly, updateCustomer);
router.delete("/:id", managerOnly, deleteCustomer);

// רכישות (מוצרים / פאות)
router.post("/:customerId/purchase", managerOnly, addPurchase);
router.post("/:customerId/purchases/:purchaseId/payments", managerOnly, addPurchasePayment);
router.delete("/:customerId/purchases/:purchaseId", managerOnly, deletePurchase);

// שירותים שבוצעו
router.post("/:customerId/services", managerOnly, addService);
router.post("/:customerId/services/:serviceRecordId/payments", managerOnly, addServicePayment);
router.delete("/:customerId/services/:serviceRecordId", managerOnly, deleteServiceRecord);

export default router;
