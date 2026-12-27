'use client';

import React, { useState } from 'react';
import { HelpCircle, ThumbsUp, CheckCircle, MessageSquare, Send } from 'lucide-react';
import { QnAQuestion } from '@/types/live';

interface QnAPanelProps {
  questions: QnAQuestion[];
  role: string;
  onAskQuestion: (question: string) => void;
  onUpvoteQuestion: (questionId: string) => void;
  onAnswerQuestion: (questionId: string, answer: string) => void;
}

export function QnAPanel({
  questions,
  role,
  onAskQuestion,
  onUpvoteQuestion,
  onAnswerQuestion,
}: QnAPanelProps) {
  const [newQuestionText, setNewQuestionText] = useState('');
  const [filter, setFilter] = useState<'all' | 'unanswered' | 'answered'>('all');
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const isHost = role === 'HOST' || role === 'INSTRUCTOR' || role === 'CO_HOST';

  const filtered = questions.filter((q) => {
    if (filter === 'unanswered') return !q.is_answered;
    if (filter === 'answered') return q.is_answered;
    return true;
  });

  const handleAsk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim()) return;
    onAskQuestion(newQuestionText.trim());
    setNewQuestionText('');
  };

  const handleSendReply = (questionId: string) => {
    if (!replyText.trim()) return;
    onAnswerQuestion(questionId, replyText.trim());
    setReplyText('');
    setReplyingToId(null);
  };

  return (
    <div className="flex flex-col h-full bg-card border-l border-border">
      {/* Header & Filters */}
      <div className="p-3 border-b border-border space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase tracking-wider text-foreground font-bold flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5 text-primary" />
            Classroom Q&A
          </span>
          <span className="text-[11px] text-muted-foreground">
            {questions.length} questions
          </span>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 rounded-lg bg-secondary/70 p-1 border border-border text-[10px]">
          <button
            onClick={() => setFilter('all')}
            className={`flex-1 py-1 rounded-md text-center transition-colors cursor-pointer ${
              filter === 'all' ? 'bg-background text-foreground font-bold shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All ({questions.length})
          </button>
          <button
            onClick={() => setFilter('unanswered')}
            className={`flex-1 py-1 rounded-md text-center transition-colors cursor-pointer ${
              filter === 'unanswered' ? 'bg-background text-foreground font-bold shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Unanswered ({questions.filter((q) => !q.is_answered).length})
          </button>
          <button
            onClick={() => setFilter('answered')}
            className={`flex-1 py-1 rounded-md text-center transition-colors cursor-pointer ${
              filter === 'answered' ? 'bg-background text-foreground font-bold shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Answered ({questions.filter((q) => q.is_answered).length})
          </button>
        </div>
      </div>

      {/* Questions List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-xs">
            No questions in this view yet.
          </div>
        ) : (
          filtered.map((q) => (
            <div
              key={q.id}
              className="p-3 rounded-xl border border-border bg-background text-xs space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-foreground font-medium leading-snug">{q.question}</p>
                {/* Upvote Button */}
                <button
                  onClick={() => onUpvoteQuestion(q.id)}
                  type="button"
                  className="flex items-center gap-1 rounded-md px-2 py-1 bg-card border border-border hover:border-primary/50 text-foreground transition-colors cursor-pointer"
                  title="Upvote question"
                >
                  <ThumbsUp className="w-3 h-3 text-primary" />
                  <span className="text-[10px] font-bold">{q.upvotes}</span>
                </button>
              </div>

              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span>Asked by {q.asker_name}</span>
                {q.is_answered && (
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                    <CheckCircle className="w-3 h-3" /> Answered
                  </span>
                )}
              </div>

              {/* Answer Box if answered */}
              {q.is_answered && q.answer_text && (
                <div className="mt-2 p-2.5 rounded-lg bg-muted/60 border-l-2 border-emerald-500 text-foreground text-xs">
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mb-0.5">
                    {q.answered_by_name || 'Instructor'} Answer:
                  </div>
                  <p className="whitespace-pre-wrap text-muted-foreground">{q.answer_text}</p>
                </div>
              )}

              {/* Instructor Reply Trigger */}
              {isHost && !q.is_answered && (
                <div className="pt-1">
                  {replyingToId === q.id ? (
                    <div className="space-y-1.5 pt-1">
                      <textarea
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write instructor answer..."
                        rows={2}
                        className="w-full rounded-lg bg-card border border-input p-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReplyingToId(null)}
                          className="px-2 py-1 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendReply(q.id)}
                          className="rounded-md px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                        >
                          Submit Answer
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setReplyingToId(q.id)}
                      type="button"
                      className="text-[11px] text-primary hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-2.5 h-2.5" /> Answer Question
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Ask Question Form */}
      <form onSubmit={handleAsk} className="p-3 border-t border-border space-y-2">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={newQuestionText}
            onChange={(e) => setNewQuestionText(e.target.value)}
            placeholder="Ask a question to the class..."
            className="flex-1 rounded-lg bg-background border border-input px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <button
            type="submit"
            disabled={!newQuestionText.trim()}
            className="p-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
