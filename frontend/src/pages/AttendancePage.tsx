import { useState } from "react";
import { Tabs } from "antd";
import { useAuth } from "../auth/AuthContext";
import ClockPanel from "../components/ClockPanel";
import AttendanceManager from "../components/AttendanceManager";

export default function AttendancePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState("clock");
  const isManager = user?.role === "manager";

  return (
    <div className="page">
      <h1>שעון נוכחות</h1>
      {isManager && (
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: "clock", label: "החתמה" },
            { key: "all", label: "כל העובדות" },
          ]}
        />
      )}
      {isManager && tab === "all" ? <AttendanceManager /> : <ClockPanel />}
    </div>
  );
}
