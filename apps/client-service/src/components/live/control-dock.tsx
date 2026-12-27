'use client';

import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  ScreenShare,
  Hand,
  Smile,
  MessageSquare,
  HelpCircle,
  BarChart3,
  Users,
  PenTool,
  PhoneOff,
  ShieldAlert,
  VolumeX,
} from 'lucide-react';

interface ControlDockProps {
  isMicOn: boolean;
  isCameraOn: boolean;
  isScreenSharing: boolean;
  isHandRaised: boolean;
  activePanel: 'chat' | 'qna' | 'polls' | 'people' | 'whiteboard' | null;
  unreadChatCount: number;
  waitingCount: number;
  role: string;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onToggleHandRaise: () => void;
  onSendReaction: (reaction: string) => void;
  onTogglePanel: (panel: 'chat' | 'qna' | 'polls' | 'people' | 'whiteboard') => void;
  onMuteAll?: () => void;
  onEndSession?: () => void;
  onLeave: () => void;
}

const REACTIONS = [
  { id: 'clap', emoji: '👏', label: 'Clap' },
  { id: 'fire', emoji: '🔥', label: 'Fire' },
  { id: 'heart', emoji: '❤️', label: 'Heart' },
  { id: 'thumbs_up', emoji: '👍', label: 'Thumbs Up' },
  { id: 'celebrate', emoji: '🎉', label: 'Celebrate' },
  { id: 'confused', emoji: '🤔', label: 'Confused' },
];

export function ControlDock({
  isMicOn,
  isCameraOn,
  isScreenSharing,
  isHandRaised,
  activePanel,
  unreadChatCount,
  waitingCount,
  role,
  onToggleMic,
  onToggleCamera,
  onToggleScreenShare,
  onToggleHandRaise,
  onSendReaction,
  onTogglePanel,
  onMuteAll,
  onEndSession,
  onLeave,
}: ControlDockProps) {
  const [showReactions, setShowReactions] = useState(false);
  const isHost = role === 'HOST' || role === 'INSTRUCTOR' || role === 'CO_HOST';

  return (
    <div className="relative flex items-center justify-center p-3">
      {/* Floating Reaction Popover */}
      {showReactions && (
        <div className="absolute bottom-16 rounded-xl bg-popover border border-border p-2 shadow-2xl flex items-center gap-1.5 animate-in fade-in slide-in-from-bottom-2 duration-150 z-50">
          {REACTIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                onSendReaction(r.id);
                setShowReactions(false);
              }}
              className="p-2 hover:bg-accent text-lg rounded-lg transition-transform active:scale-125 cursor-pointer"
              title={r.label}
            >
              {r.emoji}
            </button>
          ))}
        </div>
      )}

      {/* Main Control Strip */}
      <div className="flex items-center gap-1.5 md:gap-2 px-3 py-2 rounded-xl bg-card/90 backdrop-blur-md border border-border shadow-xl">
        {/* Mic Toggle */}
        <button
          onClick={onToggleMic}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            isMicOn
              ? 'bg-secondary border-border text-foreground hover:bg-secondary/80'
              : 'bg-destructive/15 border-destructive/40 text-destructive hover:bg-destructive/25'
          }`}
          title={isMicOn ? 'Mute Mic' : 'Unmute Mic'}
        >
          {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
        </button>

        {/* Camera Toggle */}
        <button
          onClick={onToggleCamera}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            isCameraOn
              ? 'bg-secondary border-border text-foreground hover:bg-secondary/80'
              : 'bg-destructive/15 border-destructive/40 text-destructive hover:bg-destructive/25'
          }`}
          title={isCameraOn ? 'Turn off Camera' : 'Turn on Camera'}
        >
          {isCameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
        </button>

        {/* Screen Share */}
        <button
          onClick={onToggleScreenShare}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            isScreenSharing
              ? 'bg-primary/15 border-primary/40 text-primary'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
        >
          <ScreenShare className="w-4 h-4" />
        </button>

        {/* Hand Raise */}
        <button
          onClick={onToggleHandRaise}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            isHandRaised
              ? 'bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title={isHandRaised ? 'Lower Hand' : 'Raise Hand'}
        >
          <Hand className="w-4 h-4" />
        </button>

        {/* Reaction Popover Toggle */}
        <button
          onClick={() => setShowReactions(!showReactions)}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            showReactions
              ? 'bg-accent border-border text-foreground'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title="Reactions"
        >
          <Smile className="w-4 h-4" />
        </button>

        <div className="h-6 w-px bg-border mx-1" />

        {/* Whiteboard Toggle */}
        <button
          onClick={() => onTogglePanel('whiteboard')}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            activePanel === 'whiteboard'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title="Interactive Whiteboard"
        >
          <PenTool className="w-4 h-4" />
        </button>

        {/* Chat Toggle */}
        <button
          onClick={() => onTogglePanel('chat')}
          type="button"
          className={`relative p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            activePanel === 'chat'
              ? 'bg-accent border-border text-foreground'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title="Classroom Chat"
        >
          <MessageSquare className="w-4 h-4" />
          {unreadChatCount > 0 && activePanel !== 'chat' && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-emerald-600 text-white text-[9px] font-bold rounded-full">
              {unreadChatCount}
            </span>
          )}
        </button>

        {/* Q&A Toggle */}
        <button
          onClick={() => onTogglePanel('qna')}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            activePanel === 'qna'
              ? 'bg-accent border-border text-foreground'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title="Questions & Answers"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {/* Polls Toggle */}
        <button
          onClick={() => onTogglePanel('polls')}
          type="button"
          className={`p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            activePanel === 'polls'
              ? 'bg-accent border-border text-foreground'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title="Live Polls"
        >
          <BarChart3 className="w-4 h-4" />
        </button>

        {/* People / Waiting Room Toggle */}
        <button
          onClick={() => onTogglePanel('people')}
          type="button"
          className={`relative p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            activePanel === 'people'
              ? 'bg-accent border-border text-foreground'
              : 'bg-secondary border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80'
          }`}
          title="Participants"
        >
          <Users className="w-4 h-4" />
          {waitingCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-amber-500 text-amber-950 text-[9px] font-bold rounded-full">
              {waitingCount}
            </span>
          )}
        </button>

        {/* Host Operations */}
        {isHost && onMuteAll && (
          <button
            onClick={onMuteAll}
            type="button"
            className="p-2.5 rounded-lg bg-secondary border border-border text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-colors cursor-pointer"
            title="Mute All Participants"
          >
            <VolumeX className="w-4 h-4 text-amber-500" />
          </button>
        )}

        <div className="h-6 w-px bg-border mx-1" />

        {/* End Class (Host) or Leave */}
        {isHost && onEndSession ? (
          <button
            onClick={onEndSession}
            type="button"
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 bg-destructive hover:bg-destructive/90 text-destructive-foreground text-xs uppercase tracking-wider font-bold transition-colors cursor-pointer"
            title="End Class for Everyone"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">End Class</span>
          </button>
        ) : (
          <button
            onClick={onLeave}
            type="button"
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 bg-destructive/15 border border-destructive/40 hover:bg-destructive/25 text-destructive text-xs uppercase tracking-wider font-bold transition-colors cursor-pointer"
            title="Leave Class"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        )}
      </div>
    </div>
  );
}
