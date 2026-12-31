import express from "express";
import path from "path";
import fs from "fs";
import cors from "cors";
import testRoutes from "./routes/tast.route";
import customerRoutes from "./routes/customerRoutes";
import productRoutes from "./routes/productRoutes";
import productSaleRoutes from "./routes/productSaleRoutes";
import employeeRoutes from "./routes/employeeRoutes";
import employeeMonthlyRoutes from "./routes/employeeMonthlyRoutes";
import supplierRoutes from "./routes/supplierRoutes";
import serviceRoutes from "./routes/serviceRoutes";
import wigRoutes from "./routes/wigRoutes";
import appointmentRoutes from "./routes/appointmentRoutes";
import reportRoutes from "./routes/reportRoutes";
import hairdresserRoutes from "./routes/hairdresserRoutes";
import expenseRoutes from "./routes/expenseRoutes";
import attendanceRoutes from "./routes/attendanceRoutes";
import authRoutes from "./routes/authRoutes";
import { authMiddleware, managerOrListOnly, requireRole } from "./middleware/auth";

const app = express();

app.use(cors());
app.use(express.json());

// Auth routes — public (no middleware)
app.use("/api/auth", authRoutes);

// Appointments — any authenticated user (manager or employee)
app.use("/api/appointments", authMiddleware, appointmentRoutes);

// Attendance clock — punching for any authenticated user (with a personal code);
// viewing and fixing is restricted to managers inside attendanceRoutes.
app.use("/api/attendance", authMiddleware, attendanceRoutes);

// All other routes — manager only (products/services/wigs: employees may read a
// reduced list, for the calendar's item picker)
app.use("/api", testRoutes);
app.use("/api/products", authMiddleware, managerOrListOnly, productRoutes);
app.use("/api/product-sales", authMiddleware, requireRole("manager"), productSaleRoutes);
// Customers — read access for any authenticated role (needed for the calendar's
// customer picker); write access is restricted per-route inside customerRoutes.
app.use("/api/customers", authMiddleware, customerRoutes);
app.use("/api/suppliers", authMiddleware, requireRole("manager"), supplierRoutes);
app.use("/api/services", authMiddleware, managerOrListOnly, serviceRoutes);
app.use("/api/wigs", authMiddleware, managerOrListOnly, wigRoutes);
app.use("/api/reports", authMiddleware, requireRole("manager"), reportRoutes);
app.use("/api/hairdressers", authMiddleware, requireRole("manager"), hairdresserRoutes);
app.use("/api/expenses", authMiddleware, requireRole("manager"), expenseRoutes);
app.use("/api/employees", authMiddleware, requireRole("manager"), employeeRoutes);
app.use("/api/employees-monthly", authMiddleware, requireRole("manager"), employeeMonthlyRoutes);

// Production: serve the built frontend (frontend/dist) from the same server,
// and send index.html for any non-API route so React Router works on refresh.
const frontendDist = path.join(__dirname, "../../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

export default app;
