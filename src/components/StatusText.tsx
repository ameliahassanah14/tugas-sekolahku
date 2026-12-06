import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  FileCheck2,
  RotateCcw,
} from 'lucide-react';
import { WorkStatus } from '../types.ts';
import { getWorkStatusDisplay } from '../lib/formatters.ts';

export const StatusText: React.FC<{ status: WorkStatus; className?: string }> = ({
  status,
  className = '',
}) => {
  const info = getWorkStatusDisplay(status);

  const Icon =
    status === 'reviewed'
      ? CheckCircle2
      : status === 'submitted'
        ? FileCheck2
        : status === 'late'
          ? AlertTriangle
          : status === 'needs_revision'
            ? RotateCcw
            : status === 'reviewing'
              ? Eye
              : status === 'done_not_submitted'
                ? CheckCircle2
                : status === 'in_progress'
                  ? Clock
                  : Circle;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${info.colorClass} ${className}`}>
      <Icon className={`h-3.5 w-3.5 shrink-0 ${info.dotColor}`} />
      <span>{info.label}</span>
    </span>
  );
};
