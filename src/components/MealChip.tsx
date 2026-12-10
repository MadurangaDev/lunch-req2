import React from 'react';
import { MealType } from '../domain/types.ts';

export function MealIcon({ meal, size = 14 }: { meal: MealType; size?: number }) {
  if (meal === 'Chicken') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M15.5 3.5a4.5 4.5 0 0 1 5 5c0 4.5-4.5 7.5-9 12L7 16c4.5-4.5 7.5-9 8.5-12.5Z" />
        <path d="M7 16l-3 3" />
      </svg>
    );
  }
  if (meal === 'Vegetable') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
        <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.46-3.44 6-7 6-3.56 0-7.56-2.54-8.5-6Z" />
      <path d="M18 12v.5" />
    </svg>
  );
}

export function MealChip({ meal }: { meal: MealType }) {
  const cls = meal === 'Chicken' ? 'chip-chicken' : meal === 'Vegetable' ? 'chip-veg' : 'chip-fish';
  return (
    <span className={`chip ${cls}`}>
      <MealIcon meal={meal} size={14} />
      <span>{meal}</span>
    </span>
  );
}
