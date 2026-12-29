import { useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { Button, Drawer } from "antd";
import { CrownOutlined, LogoutOutlined, MenuOutlined } from "@ant-design/icons";
import Sidebar from "./Sidebar";
import { useAuth } from "../auth/AuthContext";

export default function Layout() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <>
      <header className="top-navbar">
        <button className="menu-toggle" aria-label="פתיחת התפריט" onClick={() => setMenuOpen(true)}>
          <MenuOutlined />
        </button>
        <div className="top-navbar-logo">
          <CrownOutlined />
          <span>לוגו</span>
        </div>
        <div className="top-navbar-actions">
          {user && (
            <span className="top-navbar-user">
              {user.username} ({user.role === "manager" ? "מנהלת" : "עובדת"})
            </span>
          )}
          <Button type="link" className="top-navbar-back" onClick={() => navigate(-1)}>
            &#8594; חזרה<span className="desktop-only"> לדף הקודם</span>
          </Button>
          <Button type="link" className="top-navbar-back" onClick={handleLogout}>
            <LogoutOutlined /> התנתקות
          </Button>
        </div>
      </header>
      <Drawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        placement="right"
        size={250}
        title="תפריט"
        rootClassName="menu-drawer"
      >
        <Sidebar onNavigate={() => setMenuOpen(false)} />
      </Drawer>
      <div className="app-layout">
        <Sidebar />
        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </>
  );
}
