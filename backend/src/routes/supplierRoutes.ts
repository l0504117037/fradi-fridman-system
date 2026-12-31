import { Router } from "express";
import {
  createSupplier,
  getSuppliers,
  getSupplier,
  updateSupplier,
  deleteSupplier,
  addTransaction,
  addPurchasePayment,
  updateTransactionPayment,
  deletePurchase,
} from "../controllers/supplierController";
import {
  addConsignments,
  deleteConsignment,
  getConsignments,
  reopenConsignment,
  settleConsignments,
} from "../controllers/consignmentController";

const router = Router();

router.post("/", createSupplier);
router.get("/", getSuppliers);
router.get("/:id", getSupplier);
router.put("/:id", updateSupplier);
router.delete("/:id", deleteSupplier);

// תנועות מול הספק (קנייה / החזרה / תשלום)
router.post("/:id/transactions", addTransaction);
router.post("/:id/transactions/:transactionId/payments", addPurchasePayment);
router.patch("/:id/transactions/:transactionId/payments/:index", updateTransactionPayment);
router.delete("/:id/transactions/:transactionId", deletePurchase);

// שיער בקומיסיון
router.get("/:id/consignments", getConsignments);
router.post("/:id/consignments", addConsignments);
router.post("/:id/consignments/settle", settleConsignments);
router.post("/:id/consignments/:consignmentId/reopen", reopenConsignment);
router.delete("/:id/consignments/:consignmentId", deleteConsignment);

export default router;
