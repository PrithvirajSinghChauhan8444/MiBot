import type { CalendarColorName } from '../types/memory';

export interface CalendarColorToken {
  label: string;
  dot: string;
  surface: string;
  border: string;
  ink: string;
  hex: string;
}

/**
 * Desaturated, organic pastel-earth palette harmonizing across dark charcoal
 * and warm daylight surfaces without harsh neon contrast.
 */
export const CALENDAR_COLORS: Record<CalendarColorName, CalendarColorToken> = {
  green: {
    label: 'Sage',
    dot: 'bg-[#4E7E4E] light:bg-[#3B6B3B]',
    surface:
      'bg-[#1A241B] hover:bg-[#212E22] light:bg-[#E1ECDD] light:hover:bg-[#D4E4CF]',
    border: 'border-[#2D3E2E] light:border-[#C2D6BC]',
    ink: 'text-[#A5CCA4] light:text-[#274A27]',
    hex: '#3B6B3B',
  },
  teal: {
    label: 'Eucalyptus',
    dot: 'bg-[#5B8E85] light:bg-[#3F736B]',
    surface:
      'bg-[#182322] hover:bg-[#1E2C2B] light:bg-[#DFECE9] light:hover:bg-[#D1E3DF]',
    border: 'border-[#2B3D3B] light:border-[#BED4CF]',
    ink: 'text-[#A3CCC5] light:text-[#264D47]',
    hex: '#3F736B',
  },
  blue: {
    label: 'Slate Blue',
    dot: 'bg-[#6F87AD] light:bg-[#4B648E]',
    surface:
      'bg-[#1A1F28] hover:bg-[#212834] light:bg-[#E4E9F2] light:hover:bg-[#D6DFEC]',
    border: 'border-[#2D3646] light:border-[#C5D0E3]',
    ink: 'text-[#AFC2DE] light:text-[#2D4266]',
    hex: '#4B648E',
  },
  purple: {
    label: 'Dusty Plum',
    dot: 'bg-[#9A7190] light:bg-[#84577A]',
    surface:
      'bg-[#231B22] hover:bg-[#2C222B] light:bg-[#EDE2EC] light:hover:bg-[#E3D3E2]',
    border: 'border-[#3A2C39] light:border-[#D9C6D7]',
    ink: 'text-[#CFAEC8] light:text-[#5B3854]',
    hex: '#84577A',
  },
  pink: {
    label: 'Mauve',
    dot: 'bg-[#A67483] light:bg-[#8E5768]',
    surface:
      'bg-[#251B1F] hover:bg-[#2E2227] light:bg-[#F1E2E7] light:hover:bg-[#E7D2D9]',
    border: 'border-[#3E2D33] light:border-[#DEC2CC]',
    ink: 'text-[#D6B0BC] light:text-[#633645]',
    hex: '#8E5768',
  },
  orange: {
    label: 'Warm Sand',
    dot: 'bg-[#B0835A] light:bg-[#96653B]',
    surface:
      'bg-[#251E18] hover:bg-[#2E251D] light:bg-[#F5E8DC] light:hover:bg-[#ECD9C7]',
    border: 'border-[#3E3227] light:border-[#E2CCB8]',
    ink: 'text-[#DBBC9E] light:text-[#694323]',
    hex: '#96653B',
  },
  red: {
    label: 'Terracotta',
    dot: 'bg-[#B56E66] light:bg-[#9E4F47]',
    surface:
      'bg-[#261B1A] hover:bg-[#302120] light:bg-[#F5E3E1] light:hover:bg-[#ECD2CF]',
    border: 'border-[#402D2B] light:border-[#E2C2BE]',
    ink: 'text-[#DEB0AB] light:text-[#6E302A]',
    hex: '#9E4F47',
  },
};

export const CALENDAR_COLOR_ORDER: CalendarColorName[] = [
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
  'orange',
  'red',
];
