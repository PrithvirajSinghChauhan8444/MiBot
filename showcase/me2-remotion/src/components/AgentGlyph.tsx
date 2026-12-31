import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { AgentInfo, AgentShape } from "../data/agents";
import { theme } from "../theme";
import { blinkValue } from "../lib/motion";

const starPoints = (
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  n: number
) => {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * 2 * i) / (n * 2) - Math.PI / 2;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return `M${pts.join(" L")} Z`;
};

const BodyShape: React.FC<{ shape: AgentShape; color: string; dark: string }> = ({
  shape,
  color,
  dark,
}) => {
  const common = { fill: color };
  switch (shape) {
    case "circle":
      return <ellipse cx="100" cy="104" rx="64" ry="61" {...common} />;
    case "rectangle":
      return <rect x="42" y="44" width="116" height="116" rx="40" {...common} />;
    case "pill":
      return <rect x="60" y="30" width="80" height="142" rx="40" {...common} />;
    case "wedge":
      return (
        <path
          d="M100 30 L158 136 Q164 154 144 156 L56 156 Q36 154 42 136 Z"
          fill={color}
          stroke={color}
          strokeWidth="20"
          strokeLinejoin="round"
        />
      );
    case "hex":
      return (
        <path
          d="M100 36 L152 66 L152 136 L100 166 L48 136 L48 66 Z"
          fill={color}
          stroke={color}
          strokeWidth="22"
          strokeLinejoin="round"
        />
      );
    case "pebble":
      return (
        <g transform="rotate(-4 100 108)">
          <rect x="30" y="62" width="140" height="94" rx="47" {...common} />
        </g>
      );
    case "cloud":
      return (
        <g {...common}>
          <circle cx="78" cy="86" r="38" />
          <circle cx="122" cy="88" r="40" />
          <circle cx="100" cy="118" r="44" />
          <circle cx="60" cy="116" r="30" />
          <circle cx="142" cy="118" r="30" />
        </g>
      );
    case "sprout":
      return (
        <g {...common}>
          <ellipse cx="100" cy="118" rx="56" ry="47" />
          <path d="M98 76 C100 56 120 40 148 42 C144 68 124 82 98 76 Z" />
          <path d="M92 78 C82 60 62 54 42 60 C52 80 72 88 92 78 Z" />
        </g>
      );
    case "droplet":
      return (
        <path
          d="M100 34 C112 60 142 86 142 116 C142 142 124 162 100 162 C76 162 58 142 58 116 C58 86 88 60 100 34 Z"
          {...common}
        />
      );
    case "cat":
      return (
        <g {...common}>
          <path d="M52 70 L50 28 L86 52 Z" stroke={color} strokeWidth="16" strokeLinejoin="round" />
          <path d="M148 70 L150 28 L114 52 Z" stroke={color} strokeWidth="16" strokeLinejoin="round" />
          <ellipse cx="100" cy="110" rx="62" ry="57" />
        </g>
      );
    case "star":
      return (
        <path
          d={starPoints(100, 100, 70, 50, 5)}
          fill={color}
          stroke={color}
          strokeWidth="20"
          strokeLinejoin="round"
        />
      );
    case "twin":
      return (
        <g {...common}>
          <ellipse cx="100" cy="80" rx="56" ry="42" />
          <ellipse cx="100" cy="126" rx="62" ry="42" />
        </g>
      );
    default:
      return <circle cx="100" cy="100" r="60" {...common} />;
  }
};

const Eyes: React.FC<{
  style: AgentInfo["eyes"];
  blink: number;
  color: string;
  faceY: number;
}> = ({ style, blink, color, faceY }) => {
  const left = 82;
  const right = 118;
  const y = faceY - 10;
  const eyeTransform = (cx: number) =>
    `translate(${cx} ${y}) scale(1 ${blink}) translate(${-cx} ${-y})`;
  const ink = theme.colors.ink;
  if (style === "pill") {
    return (
      <g>
        {[left, right].map((cx) => (
          <g key={cx} transform={eyeTransform(cx)}>
            <rect x={cx - 5.5} y={y - 14} width="11" height="28" rx="5.5" fill={ink} />
          </g>
        ))}
      </g>
    );
  }
  if (style === "dot") {
    return (
      <g>
        {[left, right].map((cx) => (
          <g key={cx} transform={eyeTransform(cx)}>
            <circle cx={cx} cy={y} r="7.5" fill={ink} />
          </g>
        ))}
      </g>
    );
  }
  if (style === "wide") {
    return (
      <g>
        {[left - 2, right + 2].map((cx) => (
          <g key={cx} transform={eyeTransform(cx)}>
            <ellipse cx={cx} cy={y} rx="9" ry="12" fill={ink} />
            <circle cx={cx - 2.5} cy={y - 4} r="3" fill="#FFFFFF" opacity="0.9" />
          </g>
        ))}
      </g>
    );
  }
  if (style === "squint") {
    return (
      <g stroke={ink} strokeWidth="5" strokeLinecap="round" fill="none">
        <path d={`M${left - 11} ${y + 5} Q${left} ${y - 8} ${left + 11} ${y + 5}`} />
        <path d={`M${right - 11} ${y + 5} Q${right} ${y - 8} ${right + 11} ${y + 5}`} />
      </g>
    );
  }
  if (style === "star") {
    return (
      <g fill={ink}>
        <path d={starPoints(left, y, 11, 4.5, 4)} />
        <path d={starPoints(right, y, 11, 4.5, 4)} />
      </g>
    );
  }
  if (style === "visor") {
    return (
      <g>
        <rect x="64" y={y - 7} width="72" height="14" rx="7" fill={ink} />
        <rect x="72" y={y - 4} width="14" height="4" rx="2" fill="#FFFFFF" opacity="0.65" />
      </g>
    );
  }
  // calm half-lidded
  return (
    <g>
      {[left, right].map((cx) => (
        <g key={cx} transform={eyeTransform(cx)}>
          <path
            d={`M${cx - 10} ${y} Q${cx} ${y + 11} ${cx + 10} ${y}`}
            stroke={ink}
            strokeWidth="5.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d={`M${cx - 10} ${y - 1} Q${cx} ${y - 7} ${cx + 10} ${y - 1}`}
            stroke={ink}
            strokeWidth="4.5"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      ))}
    </g>
  );
};

export const AgentGlyph: React.FC<{
  agent: AgentInfo;
  size?: number;
  seed?: number;
  still?: boolean;
  mouth?: "smile" | "o" | "flat";
}> = ({ agent, size = 180, seed = 0, still = false, mouth = "smile" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const blink = still ? 1 : blinkValue(frame, fps, seed);
  const breath = still ? 1 : 1 + Math.sin(frame / 26 + seed) * 0.015;
  const float = still ? 0 : Math.sin(frame / 31 + seed * 1.4) * 3;
  const faceY = agent.shape === "pill" ? 108 : 102;

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      style={{
        overflow: "visible",
        filter: "drop-shadow(0 14px 18px rgba(20,40,90,0.14))",
        transform: `translateY(${float}px) scale(${breath})`,
        transformOrigin: "50% 60%",
      }}
    >
      <ellipse cx="100" cy="180" rx="48" ry="8" fill="rgba(15,23,42,0.12)" />
      <g>
        {/* hands + feet */}
        <ellipse cx="34" cy="118" rx="8" ry="13" fill={agent.color} />
        <ellipse cx="166" cy="118" rx="8" ry="13" fill={agent.color} />
        <ellipse cx="80" cy="168" rx="14" ry="7" fill={agent.color} />
        <ellipse cx="120" cy="168" rx="14" ry="7" fill={agent.color} />
        <BodyShape shape={agent.shape} color={agent.color} dark={agent.color} />
        <Eyes style={agent.eyes} blink={blink} color={agent.color} faceY={faceY} />
        {mouth === "smile" && (
          <path
            d={`M86 ${faceY + 14} Q100 ${faceY + 24} 114 ${faceY + 14}`}
            stroke={theme.colors.ink}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
        )}
        {mouth === "o" && (
          <ellipse cx="100" cy={faceY + 18} rx="7" ry="6" fill={theme.colors.ink} />
        )}
        {mouth === "flat" && (
          <path
            d={`M88 ${faceY + 18} L112 ${faceY + 18}`}
            stroke={theme.colors.ink}
            strokeWidth="4"
            strokeLinecap="round"
          />
        )}
      </g>
    </svg>
  );
};
