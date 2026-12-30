import { useEffect, useState } from "react";
import { Tabs } from "antd";
import { attendanceApi } from "../api/attendance";
import { useAuth } from "../auth/AuthContext";
import ClockPanel from "../components/ClockPanel";
import AttendanceManager from "../components/AttendanceManager";

export default function AttendancePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState("clock");
  const isManager = user?.role === "manager";
  const [requests, setRequests] = useState(0); // שעות שמחכות לאישור

  useEffect(() => {
    if (isManager) attendanceApi.countRequests().then((r) => setRequests(r.count)).catch(() => {});
  }, [isManager, tab]);

  return (
    <div className="page">
      <h1>שעון נוכחות</h1>
      {isManager && (
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: "clock", label: "החתמה" },
            { key: "all", label: requests > 0 ? `כל העובדות (${requests} לאישור)` : "כל העובדות" },
          ]}
        />
      )}
      {isManager && tab === "all" ? <AttendanceManager onRequests={setRequests} /> : <ClockPanel />}
    </div>
  );
}
