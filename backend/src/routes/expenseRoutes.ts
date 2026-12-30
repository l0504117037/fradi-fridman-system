import { Router } from "express";
import {
  createExpense, createRecurring, deleteExpense, deleteRecurring, getExpenses,
  skipExpense, stopRecurring, updateExpense, updateRecurring,
} from "../controllers/expenseController";

const router = Router();

router.get("/", getExpenses);
router.post("/", createExpense);

router.post("/recurring", createRecurring);
router.put("/recurring/:id", updateRecurring);
router.post("/recurring/:id/stop", stopRecurring);
router.delete("/recurring/:id", deleteRecurring);

router.put("/:id", updateExpense);
router.patch("/:id/skip", skipExpense);
router.delete("/:id", deleteExpense);

export default router;
