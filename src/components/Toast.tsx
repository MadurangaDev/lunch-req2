import React from 'react';
import { CheckCircleIcon } from './Icons.tsx';

export interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  if (!message) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      <CheckCircleIcon />
      <span>{message}</span>
    </div>
  );
}
