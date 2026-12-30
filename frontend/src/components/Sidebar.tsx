import { useLocation, useNavigate } from "react-router-dom";
import { Menu } from "antd";
import {
  CalendarOutlined,
  UserOutlined,
  ShopOutlined,
  CrownOutlined,
  AppstoreOutlined,
  StarOutlined,
  TeamOutlined,
  IdcardOutlined,
  BarChartOutlined,
  ClockCircleOutlined,
  KeyOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import { useAuth } from "../auth/AuthContext";

const links = [
  { to: "/", label: "לוח שנה", end: true, icon: <CalendarOutlined />, managerOnly: false },
  { to: "/customers", label: "לקוחות", end: false, icon: <UserOutlined />, managerOnly: true },
  { to: "/suppliers", label: "ספקים", end: false, icon: <ShopOutlined />, managerOnly: true },
  { to: "/wigs", label: "פאות", end: false, icon: <CrownOutlined />, managerOnly: true },
  { to: "/products", label: "מוצרים", end: false, icon: <AppstoreOutlined />, managerOnly: true },
  { to: "/services", label: "שירותים", end: false, icon: <StarOutlined />, managerOnly: true },
  { to: "/hairdressers", label: "פאניות", end: false, icon: <TeamOutlined />, managerOnly: true },
  { to: "/employees", label: "עובדות", end: false, icon: <IdcardOutlined />, managerOnly: true },
  { to: "/attendance", label: "שעון נוכחות", end: false, icon: <ClockCircleOutlined />, managerOnly: false },
  { to: "/expenses", label: "הוצאות שוטפות", end: false, icon: <WalletOutlined />, managerOnly: true },
  { to: "/summaries", label: "סיכומים", end: false, icon: <BarChartOutlined />, managerOnly: true },
  { to: "/users", label: "משתמשים", end: false, icon: <KeyOutlined />, managerOnly: true },
];

// בטלפון התפריט מוצג בתוך מגירה, ו-onNavigate סוגר אותה אחרי בחירה
export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const visibleLinks = links.filter((link) => !link.managerOnly || user?.role === "manager");

  const selectedKey =
    visibleLinks.find((link) => (link.end ? location.pathname === link.to : location.pathname.startsWith(link.to)))?.to ??
    "/";

  return (
    <nav className="sidebar">
      <Menu
        theme="dark"
        mode="inline"
        selectedKeys={[selectedKey]}
        onClick={({ key }) => {
          navigate(key);
          onNavigate?.();
        }}
        items={visibleLinks.map((link) => ({ key: link.to, label: link.label, icon: link.icon }))}
        style={{ background: "transparent", border: "none" }}
      />
    </nav>
  );
}
