'use client';

import React, { useState } from 'react';
import { Users, Search, Hand, Mic, MicOff, Check, X, Shield, UserCheck, VolumeX } from 'lucide-react';
import { ClassroomParticipant } from '@/types/live';

interface ParticipantsPanelProps {
  participants: ClassroomParticipant[];
  role: string;
  onAdmit?: (userIds: string[]) => void;
  onDeny?: (userIds: string[]) => void;
  onMuteAll?: () => void;
}

export function ParticipantsPanel({
  participants,
  role,
  onAdmit,
  onDeny,
  onMuteAll,
}: ParticipantsPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const isHost = role === 'HOST' || role === 'INSTRUCTOR' || role === 'CO_HOST';

  const waitingParticipants = participants.filter((p) => p.admission_status === 'WAITING');
  const admittedParticipants = participants.filter(
    (p) => p.admission_status === 'ADMITTED' || !p.admission_status
  );

  const filtered = admittedParticipants.filter((p) =>
    p.display_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-card border-l border-border">
      {/* Panel Header */}
      <div className="p-3 border-b border-border flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-foreground font-bold flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-emerald-500" />
          Participants ({admittedParticipants.length})
        </span>

        {isHost && onMuteAll && (
          <button
            onClick={onMuteAll}
            type="button"
            className="flex items-center gap-1 rounded-md px-2 py-1 bg-secondary border border-border hover:text-foreground text-muted-foreground text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer"
            title="Mute all students"
          >
            <VolumeX className="w-3 h-3 text-amber-500" /> Mute All
          </button>
        )}
      </div>

      {/* Search Input */}
      <div className="p-2 border-b border-border">
        <div className="flex items-center gap-1.5 rounded-lg bg-background border border-input px-2.5 py-1.5 text-xs">
          <Search className="w-3.5 h-3.5 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter participants..."
            className="w-full bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
      </div>

      {/* Content Stream */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Waiting Room Section (Host Only) */}
        {isHost && waitingParticipants.length > 0 && (
          <div className="space-y-2 pb-3 border-b border-border">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                Waiting Room ({waitingParticipants.length})
              </span>
              {onAdmit && (
                <button
                  onClick={() =>
                    onAdmit(
                      waitingParticipants
                        .map((p) => p.user_id)
                        .filter(Boolean) as string[]
                    )
                  }
                  type="button"
                  className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline uppercase font-bold cursor-pointer"
                >
                  Admit All
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {waitingParticipants.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-2 rounded-lg bg-background border border-amber-500/30 text-xs"
                >
                  <span className="text-foreground truncate max-w-[140px]">
                    {p.display_name}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => p.user_id && onAdmit?.([p.user_id])}
                      type="button"
                      className="p-1 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40 rounded-md cursor-pointer"
                      title="Admit student"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => p.user_id && onDeny?.([p.user_id])}
                      type="button"
                      className="p-1 bg-destructive/15 hover:bg-destructive/25 text-destructive border border-destructive/40 rounded-md cursor-pointer"
                      title="Deny entry"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Admitted Participants List */}
        <div className="space-y-1">
          {filtered.map((p) => {
            const isPLeader = p.role === 'HOST' || p.role === 'INSTRUCTOR' || p.role === 'CO_HOST';
            return (
              <div
                key={p.id}
                className="flex items-center justify-between p-2 hover:bg-secondary/50 rounded-lg transition-colors text-xs"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-secondary border border-border flex items-center justify-center text-[10px] font-bold text-foreground uppercase">
                    {p.display_name.slice(0, 2)}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-foreground flex items-center gap-1 font-medium">
                      {p.display_name}
                      {isPLeader && <Shield className="w-2.5 h-2.5 text-emerald-500" />}
                    </span>
                    <span className="text-[9px] text-muted-foreground uppercase">{p.role}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {p.hand_raised && (
                    <span className="p-1 bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/40 rounded-md animate-bounce" title="Hand Raised">
                      <Hand className="w-3 h-3" />
                    </span>
                  )}
                  {p.is_muted ? (
                    <span title="Muted"><MicOff className="w-3.5 h-3.5 text-rose-500" /></span>
                  ) : (
                    <span title="Mic Available"><Mic className="w-3.5 h-3.5 text-muted-foreground" /></span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
