import type { CalendarColorName } from '../types/memory';

export interface CalendarColorToken {
  label: string;
  dot: string;
  surface: string;
  ink: string;
  hex: string;
}

/**
 * One palette for every calendar surface (week grid, agenda, composer, month
 * dots). Previously each component had its own greens and labels.
 */
export const CALENDAR_COLORS: Record<CalendarColorName, CalendarColorToken> = {
  green: {
    label: 'Mint',
    dot: 'bg-[#6FBF9E]',
    surface: 'bg-[#13261F] hover:bg-[#182F27]',
    ink: 'text-[#9AD6C0]',
    hex: '#14926C',
  },
  blue: {
    label: 'Sky',
    dot: 'bg-[#7CA3DC]',
    surface: 'bg-[#141F33] hover:bg-[#1A283F]',
    ink: 'text-[#A6C2E8]',
    hex: '#2F6FE0',
  },
  purple: {
    label: 'Lavender',
    dot: 'bg-[#9A8DD6]',
    surface: 'bg-[#1B1730] hover:bg-[#221D3A]',
    ink: 'text-[#BDB1EA]',
    hex: '#6A4BE0',
  },
  orange: {
    label: 'Butter',
    dot: 'bg-[#D4A36A]',
    surface: 'bg-[#272012] hover:bg-[#302815]',
    ink: 'text-[#E0B87F]',
    hex: '#B86A00',
  },
  red: {
    label: 'Coral',
    dot: 'bg-[#CE7F76]',
    surface: 'bg-[#281715] hover:bg-[#321C19]',
    ink: 'text-[#E9A59E]',
    hex: '#D0483A',
  },
};

export const CALENDAR_COLOR_ORDER: CalendarColorName[] = [
  'green',
  'blue',
  'purple',
  'orange',
  'red',
];
