import React from 'react';
import { BackspaceIcon } from './Icons.tsx';

export interface PinPadProps {
  value: string;
  disabled?: boolean;
  isError?: boolean;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function PinPad({
  value,
  disabled = false,
  isError = false,
  onDigit,
  onBackspace,
  onClear,
}: PinPadProps) {
  return (
    <div className="flex-col" style={{ gap: 14 }}>
      <div className="pin-dots" aria-label={`4-digit PIN entry, ${value.length} of 4 digits entered`}>
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < value.length;
          const cls = filled ? (isError ? 'pin-dot is-error' : 'pin-dot is-filled') : 'pin-dot';
          return <span key={idx} className={cls} />;
        })}
      </div>

      <div className="keypad-grid">
        {DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            className="keypad-key"
            disabled={disabled}
            onClick={() => onDigit(digit)}
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          className="keypad-key keypad-key-action"
          disabled={disabled}
          onClick={onClear}
        >
          Clear
        </button>
        <button
          type="button"
          className="keypad-key"
          disabled={disabled}
          onClick={() => onDigit('0')}
        >
          0
        </button>
        <button
          type="button"
          className="keypad-key keypad-key-action"
          aria-label="Backspace"
          disabled={disabled}
          onClick={onBackspace}
        >
          <BackspaceIcon />
        </button>
      </div>
    </div>
  );
}
