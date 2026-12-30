import React from 'react';
import { Globe, Monitor, Plug, Smartphone } from 'lucide-react';

interface BrandIcon {
  src: string;
  color: string;
}

const BRAND_ICONS: Record<string, BrandIcon> = {
  telegram: { src: '/mcp-icons/telegram.svg', color: '#26A5E4' },
  github: { src: '/mcp-icons/github.svg', color: '#9BA3AF' },
  excalidraw: { src: '/mcp-icons/excalidraw.svg', color: '#6965DB' },
  youtube: { src: '/mcp-icons/youtube.svg', color: '#FF0033' },
  tmux: { src: '/mcp-icons/tmux.svg', color: '#3FB950' },
  playwright: { src: '/mcp-icons/playwright.svg', color: '#2EAD33' },
  fetch: { src: '/mcp-icons/fetch.svg', color: '#8B7CF6' },
};

const FALLBACK_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  desktop: Monitor,
  mobile: Smartphone,
  exa: Globe,
};

const FALLBACK_COLORS: Record<string, string> = {
  desktop: '#5BB8FF',
  mobile: '#6AB7CC',
  exa: '#6C8CFF',
};

export function getMcpPluginAccent(pluginId: string): string | undefined {
  return BRAND_ICONS[pluginId]?.color ?? FALLBACK_COLORS[pluginId];
}

interface McpPluginIconProps {
  pluginId: string;
}

export const McpPluginIcon: React.FC<McpPluginIconProps> = ({ pluginId }) => {
  const brand = BRAND_ICONS[pluginId];
  if (brand) {
    return (
      <span
        className="me2-mcp-brand-icon"
        style={{
          color: brand.color,
          WebkitMaskImage: `url("${brand.src}")`,
          maskImage: `url("${brand.src}")`,
        }}
        aria-hidden="true"
      />
    );
  }
  const Fallback = FALLBACK_ICONS[pluginId] ?? Plug;
  return <Fallback className="me2-mcp-fallback-icon" />;
};
