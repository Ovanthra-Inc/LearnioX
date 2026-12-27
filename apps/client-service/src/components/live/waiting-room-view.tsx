'use client';

import React from 'react';
import { Clock, ShieldCheck, UserCheck, AlertCircle } from 'lucide-react';

interface WaitingRoomViewProps {
  classroomTitle: string;
  courseTitle?: string;
  displayName: string;
  onLeave: () => void;
}

export function WaitingRoomView({
  classroomTitle,
  courseTitle,
  displayName,
  onLeave,
}: WaitingRoomViewProps) {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="max-w-md w-full rounded-xl bg-card border border-border p-6 space-y-6 text-center shadow-xl">
        {/* Animated Pulse Icon */}
        <div className="mx-auto w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-700 dark:text-amber-400">
          <Clock className="w-8 h-8 animate-pulse" />
        </div>

        <div className="space-y-2">
          {courseTitle && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-border bg-muted text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              <ShieldCheck className="w-3 h-3 text-emerald-500" />
              {courseTitle}
            </div>
          )}
          <h2 className="text-xl font-bold text-foreground tracking-tight">
            Waiting Room
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Welcome, <span className="text-foreground font-semibold">{displayName}</span>. The host has been notified and will admit you into the live classroom shortly.
          </p>
        </div>

        {/* Classroom Notice */}
        <div className="p-3.5 rounded-lg bg-muted/50 border border-border text-left space-y-1.5 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 text-foreground font-semibold uppercase text-[10px] tracking-wider">
            <AlertCircle className="w-3.5 h-3.5 text-amber-500" /> Classroom Guidelines
          </div>
          <ul className="list-disc list-inside space-y-1">
            <li>Keep your microphone muted until invited to speak.</li>
            <li>Use the Raise Hand button for questions.</li>
            <li>Attendance is automatically tracked upon admission.</li>
          </ul>
        </div>

        <button
          onClick={onLeave}
          type="button"
          className="w-full rounded-lg py-2.5 bg-secondary hover:bg-secondary/80 text-secondary-foreground font-semibold text-xs uppercase tracking-wider transition-colors cursor-pointer"
        >
          Leave Waiting Room
        </button>
      </div>
    </div>
  );
}
