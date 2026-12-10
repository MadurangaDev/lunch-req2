import React from 'react';
import { shiftServiceDate } from '../domain/clock.ts';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons.tsx';

export interface StepperDatePickerProps {
  value: string;
  today: string;
  onChange: (nextDate: string) => void;
}

export function StepperDatePicker({ value, today, onChange }: StepperDatePickerProps) {
  const isToday = value === today;
  return (
    <div
      className="flex-row"
      style={{
        gap: 0,
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-control)',
        background: 'var(--surface)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        aria-label="Previous day"
        className="btn btn-secondary"
        style={{ border: 0, borderRight: '1px solid var(--border)', borderRadius: 0, padding: '0 10px' }}
        onClick={() => onChange(shiftServiceDate(value, -1))}
      >
        <ChevronLeftIcon />
      </button>
      <span className="t-mono t-body" style={{ padding: '0 12px', fontWeight: 600 }}>
        {value}
        {isToday ? ' (Today)' : ''}
      </span>
      <button
        type="button"
        aria-label="Next day"
        className="btn btn-secondary"
        disabled={isToday}
        style={{ border: 0, borderLeft: '1px solid var(--border)', borderRadius: 0, padding: '0 10px' }}
        onClick={() => onChange(shiftServiceDate(value, 1))}
      >
        <ChevronRightIcon />
      </button>
    </div>
  );
}

export interface InputDatePickerProps {
  value: string;
  max: string;
  onChange: (nextDate: string) => void;
  label?: string;
}

export function InputDatePicker({ value, max, onChange, label = 'Record date:' }: InputDatePickerProps) {
  return (
    <label className="flex-row" style={{ gap: 8 }}>
      <span className="field-label">{label}</span>
      <input
        type="date"
        value={value}
        max={max}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="input t-mono"
        style={{ width: 'auto', minHeight: 40 }}
      />
    </label>
  );
}
