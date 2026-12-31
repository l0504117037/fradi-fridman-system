import { Router } from "express";
import {
  createProduct,
  getProducts,
  getProduct,
  updateProduct,
  deleteProduct,
  addStock,
  getProductStats,
} from "../controllers/productController";

const router = Router();

router.post("/", createProduct);
router.get("/", getProducts);
router.get("/stats", getProductStats);
router.get("/:id", getProduct);
router.put("/:id", updateProduct);
router.post("/:id/stock", addStock);
router.delete("/:id", deleteProduct);

export default router;
