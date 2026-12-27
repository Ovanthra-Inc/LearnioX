'use client';

import React, { useState } from 'react';
import { BarChart3, Plus, CheckCircle, Clock, Lock, Sparkles } from 'lucide-react';
import { Poll } from '@/types/live';

interface PollsPanelProps {
  polls: Poll[];
  role: string;
  onVote: (pollId: string, optionIds: string[]) => void;
  onCreatePoll?: (data: {
    question: string;
    options: { option_text: string }[];
    timerSeconds: number;
    pollType: string;
  }) => void;
  onClosePoll?: (pollId: string) => void;
}

export function PollsPanel({
  polls,
  role,
  onVote,
  onCreatePoll,
  onClosePoll,
}: PollsPanelProps) {
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [isCreating, setIsCreating] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [timerSeconds, setTimerSeconds] = useState(60);
  const isHost = role === 'HOST' || role === 'INSTRUCTOR' || role === 'CO_HOST';

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    const validOpts = options.filter((o) => o.trim().length > 0);
    if (validOpts.length < 2) return;

    onCreatePoll?.({
      question: question.trim(),
      options: validOpts.map((o) => ({ option_text: o.trim() })),
      timerSeconds,
      pollType: 'SINGLE_CHOICE',
    });

    setQuestion('');
    setOptions(['', '']);
    setIsCreating(false);
  };

  const addOptionField = () => {
    if (options.length < 6) {
      setOptions([...options, '']);
    }
  };

  const updateOptionText = (idx: number, text: string) => {
    const next = [...options];
    next[idx] = text;
    setOptions(next);
  };

  return (
    <div className="flex flex-col h-full bg-card border-l border-border">
      {/* Header */}
      <div className="p-3 border-b border-border flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-foreground font-bold flex items-center gap-1.5">
          <BarChart3 className="w-3.5 h-3.5 text-amber-500" />
          Live Polls
        </span>
        {isHost && onCreatePoll && (
          <button
            onClick={() => setIsCreating(!isCreating)}
            type="button"
            className="flex items-center gap-1 rounded-md px-2 py-1 bg-secondary border border-border hover:text-foreground text-muted-foreground text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" /> {isCreating ? 'Cancel' : 'Create Poll'}
          </button>
        )}
      </div>

      {/* Poll Creation Form (Host) */}
      {isCreating && (
        <form onSubmit={handleCreateSubmit} className="p-3 bg-muted/40 border-b border-border space-y-3 text-xs">
          <div className="space-y-1">
            <label className="text-muted-foreground uppercase text-[10px] tracking-wider font-semibold">Question</label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Which concurrency model does Node.js use?"
              className="w-full rounded-lg bg-background border border-input p-2 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-muted-foreground uppercase text-[10px] tracking-wider font-semibold">Options</label>
            {options.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                value={opt}
                onChange={(e) => updateOptionText(idx, e.target.value)}
                placeholder={`Option ${idx + 1}`}
                className="w-full rounded-lg bg-background border border-input p-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
            ))}
            {options.length < 6 && (
              <button
                type="button"
                onClick={addOptionField}
                className="text-[11px] text-primary hover:underline pt-0.5 cursor-pointer"
              >
                + Add Another Option
              </button>
            )}
          </div>

          <button
            type="submit"
            className="w-full rounded-lg py-2 bg-primary hover:bg-primary/90 text-primary-foreground font-bold uppercase tracking-wider text-[11px] transition-colors cursor-pointer"
          >
            Launch Poll to Classroom
          </button>
        </form>
      )}

      {/* Polls Stream */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {polls.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-xs">
            No live polls running right now.
          </div>
        ) : (
          polls.map((poll) => {
            const isClosed = poll.status === 'CLOSED';
            const userHasVoted = poll.has_voted;

            return (
              <div key={poll.id} className="p-3 rounded-xl bg-background border border-border space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-bold text-foreground">{poll.question}</h4>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider font-bold ${
                      isClosed
                        ? 'bg-secondary text-muted-foreground'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {isClosed ? 'Closed' : 'Active'}
                  </span>
                </div>

                {/* Options List */}
                <div className="space-y-2">
                  {poll.options.map((opt) => {
                    const isSelected = poll.user_voted_option_ids?.includes(opt.id) || selectedOptionId === opt.id;
                    return (
                      <div key={opt.id} className="space-y-1">
                        {!userHasVoted && !isClosed ? (
                          <label className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card hover:bg-secondary/60 cursor-pointer">
                            <input
                              type="radio"
                              name={`poll-${poll.id}`}
                              checked={selectedOptionId === opt.id}
                              onChange={() => setSelectedOptionId(opt.id)}
                              className="accent-primary"
                            />
                            <span className="text-foreground">{opt.option_text}</span>
                          </label>
                        ) : (
                          <div>
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className={isSelected ? 'text-primary font-bold' : 'text-foreground'}>
                                {opt.option_text} {isSelected && '✓'}
                              </span>
                              <span className="text-muted-foreground font-semibold">
                                {opt.vote_percentage}% ({opt.vote_count})
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-secondary border border-border overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  isSelected ? 'bg-primary' : 'bg-muted-foreground/40'
                                }`}
                                style={{ width: `${opt.vote_percentage}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Actions */}
                {!userHasVoted && !isClosed && (
                  <button
                    onClick={() => {
                      if (selectedOptionId) {
                        onVote(poll.id, [selectedOptionId]);
                        setSelectedOptionId('');
                      }
                    }}
                    disabled={!selectedOptionId}
                    className="w-full rounded-lg py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground font-bold uppercase tracking-wider text-[10px] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    Submit Vote
                  </button>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-border text-[10px] text-muted-foreground">
                  <span>{poll.total_votes} total votes</span>
                  {isHost && !isClosed && onClosePoll && (
                    <button
                      onClick={() => onClosePoll(poll.id)}
                      className="text-destructive hover:underline cursor-pointer"
                    >
                      Close Poll
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
