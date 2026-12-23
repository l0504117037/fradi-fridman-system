import { Router } from "express";
import { authMiddleware, requireRole } from "../middleware/auth";
import {
  login,
  forgotPassword,
  resetPassword,
  getUsers,
  createUser,
  updateUser,
  deleteUser,
} from "../controllers/authController";

const router = Router();

// Public routes
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

// Manager-only user management
router.use(authMiddleware, requireRole("manager"));
router.get("/users", getUsers);
router.post("/users", createUser);
router.put("/users/:id", updateUser);
router.delete("/users/:id", deleteUser);

export default router;
