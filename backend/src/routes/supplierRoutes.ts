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

export default router;
