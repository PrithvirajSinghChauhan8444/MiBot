import React from "react";
import { theme } from "../theme";
import { Icon } from "./Icons";

export const BrowserWindow: React.FC<{
  width: number;
  height: number;
  url?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  contentStyle?: React.CSSProperties;
  chrome?: boolean;
  radius?: number;
}> = ({ width, height, url = "me2.workspace", children, style, contentStyle, chrome = true, radius = 34 }) => (
  <div
    style={{
      width,
      height,
      borderRadius: radius,
      overflow: "hidden",
      background: "#FFFFFF",
      border: "1px solid rgba(255,255,255,0.95)",
      boxShadow: `${theme.shadow.glass}, 0 0 0 1px rgba(15,23,42,0.04)`,
      display: "flex",
      flexDirection: "column",
      ...style,
    }}
  >
    {chrome && (
      <div
        style={{
          height: 52,
          flex: "none",
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "0 22px",
          background: "linear-gradient(180deg, rgba(251,252,254,0.98), rgba(243,246,251,0.94))",
          borderBottom: "1px solid rgba(15,23,42,0.08)",
          position: "relative",
          zIndex: 5,
        }}
      >
        <div style={{ display: "flex", gap: 9 }}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              style={{
                width: 13,
                height: 13,
                borderRadius: "50%",
                background: i === 0 ? "rgba(10,132,255,0.55)" : "rgba(15,23,42,0.16)",
              }}
            />
          ))}
        </div>
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            margin: "0 auto",
            width: "fit-content",
            maxWidth: "52%",
            height: 34,
            padding: "0 22px",
            borderRadius: 17,
            background: "rgba(15,23,42,0.055)",
            display: "flex",
            alignItems: "center",
            gap: 9,
            color: theme.colors.inkDim,
            fontFamily: theme.fonts.display,
            fontSize: 19,
            fontWeight: 600,
            letterSpacing: "-0.01em",
          }}
        >
          <Icon name="lock" size={17} color={theme.colors.inkFaint} />
          {url}
        </div>
      </div>
    )}
    <div
      style={{
        position: "relative",
        flex: 1,
        overflow: "hidden",
        background: "#FFFFFF",
        ...contentStyle,
      }}
    >
      {children}
    </div>
  </div>
);
