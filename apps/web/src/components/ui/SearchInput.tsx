import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import { springOrInstant, SPRING_SNAPPY } from '../../lib/motion';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder = 'Search...',
  className = '',
  ariaLabel = 'Search',
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className={`relative flex items-center ${className}`}>
      <Search
        className="pointer-events-none absolute left-3 h-4 w-4 text-ink-muted"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-9 w-full rounded-xl border border-line bg-surface-card pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-line-focus focus:bg-surface focus:outline-none"
      />
      <AnimatePresence initial={false}>
        {value && (
          <motion.button
            key="clear"
            type="button"
            onClick={() => onChange('')}
            aria-label="Clear search"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
            className="absolute right-2.5 rounded-full p-0.5 text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};
