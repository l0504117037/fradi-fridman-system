import React from "react";
import ReactDOM from "react-dom/client";
import { ConfigProvider } from "antd";
import heIL from "antd/locale/he_IL";
import App from "./App";
import "./index.css";

const theme = {
  token: {
    colorPrimary: "#8B3A5A",
    colorLink: "#8B3A5A",
    colorInfo: "#8B3A5A",
    borderRadius: 8,
    fontFamily: '"Segoe UI", Tahoma, Arial, sans-serif',
  },
  components: {
    Layout: {
      headerBg: "#4A1228",
      siderBg: "#4A1228",
      bodyBg: "#FAF6F0",
    },
    Menu: {
      darkItemBg: "#4A1228",
      darkItemSelectedBg: "#C4955A",
      darkItemHoverBg: "#6B1C3A",
      darkItemColor: "#E8C8D0",
      darkItemSelectedColor: "#fff",
    },
    Button: {
      colorPrimary: "#8B3A5A",
      colorPrimaryHover: "#6B1C3A",
    },
  },
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ConfigProvider direction="rtl" locale={heIL} theme={theme}>
      <App />
    </ConfigProvider>
  </React.StrictMode>
);
