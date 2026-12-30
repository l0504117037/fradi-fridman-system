import { ReactNode } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { RequireAuth, RequireRole } from "./components/RequireAuth";
import Layout from "./components/Layout";
import LoginPage from "./pages/LoginPage";
import CalendarPage from "./pages/CalendarPage";
import CustomersPage from "./pages/CustomersPage";
import CustomerDetailPage from "./pages/CustomerDetailPage";
import SuppliersPage from "./pages/SuppliersPage";
import SupplierDetailPage from "./pages/SupplierDetailPage";
import WigsPage from "./pages/WigsPage";
import ProductsPage from "./pages/ProductsPage";
import ServicesPage from "./pages/ServicesPage";
import SummariesPage from "./pages/SummariesPage";
import EmployeesPage from "./pages/EmployeesPage";
import EmployeeDetailPage from "./pages/EmployeeDetailPage";
import AttendancePage from "./pages/AttendancePage";
import ExpensesPage from "./pages/ExpensesPage";
import UsersPage from "./pages/UsersPage";
import HairdressersPage from "./pages/HairdressersPage";
import HairdresserDetailPage from "./pages/HairdresserDetailPage";

function managerOnly(children: ReactNode) {
  return <RequireRole role="manager">{children}</RequireRole>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<CalendarPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/customers" element={managerOnly(<CustomersPage />)} />
            <Route path="/customers/:id" element={managerOnly(<CustomerDetailPage />)} />
            <Route path="/suppliers" element={managerOnly(<SuppliersPage />)} />
            <Route path="/suppliers/:id" element={managerOnly(<SupplierDetailPage />)} />
            <Route path="/wigs" element={managerOnly(<WigsPage />)} />
            <Route path="/products" element={managerOnly(<ProductsPage />)} />
            <Route path="/expenses" element={managerOnly(<ExpensesPage />)} />
            <Route path="/services" element={managerOnly(<ServicesPage />)} />
            <Route path="/employees" element={managerOnly(<EmployeesPage />)} />
            <Route path="/employees/:id" element={managerOnly(<EmployeeDetailPage />)} />
            <Route path="/hairdressers" element={managerOnly(<HairdressersPage />)} />
            <Route path="/hairdressers/:id" element={managerOnly(<HairdresserDetailPage />)} />
            <Route path="/users" element={managerOnly(<UsersPage />)} />
            <Route path="/summaries" element={managerOnly(<SummariesPage />)} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
