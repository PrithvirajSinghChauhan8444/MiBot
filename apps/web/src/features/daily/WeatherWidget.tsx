import React from 'react';
import { CloudSun, Droplets, MapPin, Sun, Wind, type LucideIcon } from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { Card } from '../../components/ui/Card';
import { WeatherIllustration } from './WeatherIllustration';

const WEATHER = {
  location: 'San Francisco',
  temperature: 18,
  condition: 'Partly cloudy',
  high: 21,
  low: 13,
  humidity: '58',
  wind: '12',
  uv: '3',
} as const;

interface WeatherStatProps {
  icon: LucideIcon;
  value: string;
  label: string;
  unit?: string;
}

const WeatherStat: React.FC<WeatherStatProps> = ({
  icon: Icon,
  value,
  label,
  unit,
}) => {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-0.5 text-[var(--route-accent)]">
        <Icon className="h-2.5 w-2.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        <span className="truncate text-[13px] font-semibold tabular-nums text-[#F5F5F5]">
 {value}
        </span>
 {unit && (
          <span className="text-[13px] font-medium text-[#A2A2A2]">{unit}</span>
        )}
      </div>
      <div className="mt-0.5 truncate text-[13px] font-medium text-[#A2A2A2]">
 {label}
      </div>
    </div>
  );
};

interface WeatherWidgetProps {
  variant?: 'card' | 'pill';
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({
  variant = 'card',
}) => {
  if (variant === 'pill') {
    if (!USE_MOCKS) {
      return (
        <div className="inline-flex items-center gap-2 rounded-full border border-[#333333] bg-[#181818] px-3 py-1.5 text-xs text-[#C4C4C4] shadow-[0_1px_4px_rgba(20,23,31,0.03)]">
          <CloudSun className="h-3.5 w-3.5 text-[var(--route-accent)]" aria-hidden="true" />
          <span className="font-medium">Local weather</span>
        </div>
      );
    }

    return (
      <div
        title={`${WEATHER.location} · ${WEATHER.condition} · H ${WEATHER.high}° / L ${WEATHER.low}°`}
        className="inline-flex items-center gap-2 rounded-full border border-[#333333] bg-[#181818] px-3 py-1.5 text-xs shadow-[0_1px_4px_rgba(20,23,31,0.03)]"
      >
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#2A2212] text-[#E9B95A]">
          <CloudSun className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="font-semibold tabular-nums text-[#F5F5F5]">
 {WEATHER.temperature}°C
        </span>
        <span className="hidden text-[#A2A2A2] sm:inline">
          · {WEATHER.location}
        </span>
      </div>
    );
  }

  if (!USE_MOCKS) {
    return (
      <Card padding="none" className="relative overflow-hidden">
        <div className="relative h-[78px] overflow-hidden">
          <WeatherIllustration className="absolute inset-0 h-full w-full" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#1D1D1D] px-2.5 py-1 text-[13px] font-semibold text-[#F5F5F5]">
              <MapPin className="h-2.5 w-2.5 text-[var(--route-accent)]" aria-hidden="true" />
              Local Weather
            </span>
          </div>
        </div>
        <div className="px-3.5 py-3">
          <p className="text-xs font-semibold text-[#F5F5F5]">
            Weather not configured
          </p>
          <p className="mt-0.5 text-[14px] text-[#A2A2A2]">
            Ask Me2 in chat for a live local forecast.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <Card padding="none" className="relative overflow-hidden">
      <div className="relative h-[92px] overflow-hidden">
        <WeatherIllustration className="absolute inset-0 h-full w-full" />

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#1D1D1D] px-2 py-1 text-[13px] font-semibold text-[#F5F5F5] shadow-[0_1px_2px_rgba(20,23,31,0.06)]">
            <MapPin
              className="h-2.5 w-2.5 shrink-0 text-[var(--route-accent)]"
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">{WEATHER.location}</span>
          </span>

          <span className="rounded-full bg-[#1D1D1D] px-2 py-1 text-[13px] font-medium text-[#C4C4C4]">
            Now
          </span>
        </div>
      </div>

      <div className="px-3.5 pb-2.5 pt-2">
        <div className="flex items-end justify-between gap-2">
          <div className="flex items-baseline gap-0.5">
            <span className="text-[34px] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[#F5F5F5]">
 {WEATHER.temperature}
            </span>
            <span className="text-sm font-medium text-[#C4C4C4]">°C</span>
          </div>

          <div className="mb-0.5 flex items-center gap-1 text-[13px] tabular-nums text-[#C4C4C4]">
            <span className="font-semibold text-[#F5F5F5]">H</span>
            <span>{WEATHER.high}°</span>
            <span className="text-[#414141]">·</span>
            <span className="font-semibold text-[#F5F5F5]">L</span>
            <span>{WEATHER.low}°</span>
          </div>
        </div>

        <p className="mt-0.5 text-[14px] font-medium text-[#C4C4C4]">
 {WEATHER.condition}
        </p>

        <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-[12px] bg-[#121212] px-2 py-1">
          <WeatherStat
            icon={Droplets}
            value={WEATHER.humidity}
            unit="%"
            label="Humidity"
          />
          <WeatherStat
            icon={Wind}
            value={WEATHER.wind}
            unit="km/h"
            label="Wind"
          />
          <WeatherStat icon={Sun} value={WEATHER.uv} label="UV index" />
        </div>
      </div>
    </Card>
  );
};
