'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Send, Pin, Trash2, Megaphone } from 'lucide-react';
import { ChatMessage } from '@/types/live';

interface ChatPanelProps {
  messages: ChatMessage[];
  role: string;
  onSendMessage: (content: string, type?: 'PUBLIC' | 'ANNOUNCEMENT') => void;
  onDeleteMessage?: (id: string) => void;
}

export function ChatPanel({
  messages,
  role,
  onSendMessage,
  onDeleteMessage,
}: ChatPanelProps) {
  const [inputText, setInputText] = useState('');
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const isHost = role === 'HOST' || role === 'INSTRUCTOR' || role === 'CO_HOST';
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    onSendMessage(inputText.trim(), isAnnouncement ? 'ANNOUNCEMENT' : 'PUBLIC');
    setInputText('');
    setIsAnnouncement(false);
  };

  return (
    <div className="flex flex-col h-full bg-card border-l border-border">
      {/* Panel Header */}
      <div className="p-3 border-b border-border flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-foreground font-bold">
          Classroom Chat
        </span>
        <span className="text-[11px] text-muted-foreground">
          {messages.length} messages
        </span>
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((m) => {
          const isAnnounce = m.message_type === 'ANNOUNCEMENT';
          return (
            <div
              key={m.id}
              className={`p-2.5 rounded-lg text-xs border transition-colors ${
                isAnnounce
                  ? 'bg-amber-500/10 border-amber-500/30 text-foreground'
                  : 'bg-background border-border text-foreground'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  {isAnnounce && <Megaphone className="w-3 h-3 text-amber-500" />}
                  <span
                    className={`font-bold ${
                      m.sender_role === 'HOST' || m.sender_role === 'INSTRUCTOR'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-foreground'
                    }`}
                  >
                    {m.sender_name}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground uppercase">
                    {m.sender_role}
                  </span>
                </div>

                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <span>
                    {new Date(m.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {isHost && onDeleteMessage && (
                    <button
                      onClick={() => onDeleteMessage(m.id)}
                      type="button"
                      className="hover:text-destructive p-0.5 cursor-pointer"
                      title="Delete message"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="whitespace-pre-wrap break-words leading-relaxed text-muted-foreground">
                {m.content}
              </p>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Box */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-border space-y-2">
        {isHost && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAnnouncement(!isAnnouncement)}
              className={`text-[10px] px-2 py-1 rounded-md border flex items-center gap-1 transition-colors cursor-pointer ${
                isAnnouncement
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-300 font-bold'
                  : 'bg-background border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              <Megaphone className="w-2.5 h-2.5" />
              {isAnnouncement ? 'Broadcasting Announcement' : 'Make Announcement'}
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              isAnnouncement ? 'Write pinned announcement...' : 'Send message to classroom...'
            }
            className="flex-1 rounded-lg bg-background border border-input px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            className="p-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
