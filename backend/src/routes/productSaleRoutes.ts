import { Router } from "express";
import {
  addProductSalePayment,
  createProductSale,
  deleteProductSale,
  getProductSales,
  updateProductSalePayment,
} from "../controllers/productSaleController";

const router = Router();

router.get("/", getProductSales);
router.post("/", createProductSale);
router.post("/:id/payments", addProductSalePayment);
router.patch("/:id/payments/:index", updateProductSalePayment);
router.delete("/:id", deleteProductSale);

export default router;
