import React from "react";
import { theme } from "../theme";
import { Icon } from "./Icons";

const NavIcon: React.FC<{ d: string; disabled?: boolean; size?: number }> = ({ d, disabled, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flex: "none", opacity: disabled ? 0.32 : 0.72 }}>
    <path d={d} stroke="#3C4043" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ChromeFrame: React.FC<{
  width: number;
  height: number;
  title?: string;
  secondTab?: string;
  url?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  radius?: number;
  shadow?: string;
}> = ({
  width,
  height,
  title = "Northwind — New expense claim",
  secondTab = "Inbox (3) — Mail",
  url = "https://northwind-expenses.com/claims/new",
  children,
  style,
  radius = 14,
  shadow,
}) => {
  const tabH = 46;
  const barH = 54;
  return (
    <div
      style={{
        width,
        height,
        borderRadius: radius,
        overflow: "hidden",
        background: "#FFFFFF",
        border: "1px solid rgba(15,23,42,0.14)",
        boxShadow:
          shadow ??
          "0 44px 110px -34px rgba(20,40,90,0.38), 0 18px 44px -22px rgba(20,40,90,0.22), 0 1px 3px rgba(15,23,42,0.1)",
        display: "flex",
        flexDirection: "column",
        fontFamily: theme.fonts.display,
        ...style,
      }}
    >
      {/* tab strip */}
      <div
        style={{
          height: tabH,
          flex: "none",
          background: "#DEE1E6",
          display: "flex",
          alignItems: "flex-end",
          paddingLeft: 16,
          gap: 0,
          position: "relative",
        }}
      >
        {/* traffic lights */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", height: 36, marginRight: 18 }}>
          {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
            <span key={c} style={{ width: 13, height: 13, borderRadius: "50%", background: c }} />
          ))}
        </div>
        {/* inactive tab */}
        <div
          style={{
            height: 36,
            padding: "0 16px",
            display: "flex",
            alignItems: "center",
            gap: 8,
            borderRadius: "10px 10px 0 0",
            color: "#4B5056",
            fontSize: 16,
            fontWeight: 500,
            maxWidth: 250,
            marginRight: 2,
          }}
        >
          <span style={{ width: 16, height: 16, borderRadius: 4, background: "#EA4335", flex: "none" }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{secondTab}</span>
        </div>
        {/* active tab */}
        <div
          style={{
            height: 36,
            padding: "0 14px 0 16px",
            display: "flex",
            alignItems: "center",
            gap: 9,
            borderRadius: "10px 10px 0 0",
            background: "#FFFFFF",
            color: "#202124",
            fontSize: 16,
            fontWeight: 600,
            maxWidth: 340,
            boxShadow: "0 -1px 2px rgba(0,0,0,0.06)",
          }}
        >
          <span style={{ width: 16, height: 16, borderRadius: 4, background: theme.colors.primaryDeep, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
            <span style={{ color: "#fff", fontSize: 11, fontWeight: 800, lineHeight: 1 }}>N</span>
          </span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" style={{ flex: "none", marginLeft: 4 }}>
            <path d="M6 6l12 12M18 6L6 18" stroke="#5F6368" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </div>
        <div style={{ width: 30, height: 34, display: "flex", alignItems: "center", justifyContent: "center", marginLeft: 8 }}>
          <svg width="18" height="18" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="#5F6368" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </div>
      </div>

      {/* toolbar */}
      <div
        style={{
          height: barH,
          flex: "none",
          background: "#FFFFFF",
          borderBottom: "1px solid #E6E9EE",
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "0 14px",
        }}
      >
        <NavIcon d="M19 12H5M11 6l-6 6 6 6" disabled />
        <NavIcon d="M5 12h14M13 6l6 6-6 6" disabled />
        <NavIcon d="M20 12a8 8 0 10-2.3 5.6M20 6v5h-5" />
        <div
          style={{
            flex: 1,
            height: 36,
            borderRadius: 18,
            background: "#F1F3F4",
            display: "flex",
            alignItems: "center",
            gap: 9,
            padding: "0 16px",
            margin: "0 8px",
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <rect x="5" y="10.5" width="14" height="10" rx="2.5" stroke="#5F6368" strokeWidth="2" />
            <path d="M8 10.5V8a4 4 0 018 0v2.5" stroke="#5F6368" strokeWidth="2" />
          </svg>
          <span
            style={{
              flex: 1,
              fontSize: 17,
              fontWeight: 500,
              color: "#202124",
              letterSpacing: "-0.01em",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {url}
          </span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z" stroke="#5F6368" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, paddingRight: 4 }}>
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
            <path d="M9 3.5h6v3h3.5v6h3V15H18.5v3.5h-3v-6H15V9h-3V5.5H9z" stroke="#5F6368" strokeWidth="1.7" strokeLinejoin="round" />
          </svg>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              background: theme.colors.primary,
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            A
          </div>
          <svg width="19" height="19" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8" fill="#5F6368" /><circle cx="12" cy="12" r="1.8" fill="#5F6368" /><circle cx="12" cy="19" r="1.8" fill="#5F6368" /></svg>
        </div>
      </div>

      <div style={{ position: "relative", flex: 1, overflow: "hidden", background: "#F6F8FB" }}>
        {children}
      </div>
    </div>
  );
};
