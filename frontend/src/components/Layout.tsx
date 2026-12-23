import { Outlet, useNavigate } from "react-router-dom";
import { Button } from "antd";
import { CrownOutlined, LogoutOutlined } from "@ant-design/icons";
import Sidebar from "./Sidebar";
import { useAuth } from "../auth/AuthContext";

export default function Layout() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <>
      <header className="top-navbar">
        <div className="top-navbar-logo">
          <CrownOutlined />
          <span>לוגו</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          {user && (
            <span style={{ color: "#E8C8D0", fontSize: "0.9rem" }}>
              {user.username} ({user.role === "manager" ? "מנהלת" : "עובדת"})
            </span>
          )}
          <Button type="link" className="top-navbar-back" onClick={() => navigate(-1)}>
            &#8594; חזרה לדף הקודם
          </Button>
          <Button type="link" className="top-navbar-back" onClick={handleLogout}>
            <LogoutOutlined /> התנתקות
          </Button>
        </div>
      </header>
      <div className="app-layout">
        <Sidebar />
        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </>
  );
}
