'use client';

import { useEffect, useRef, useState } from 'react';
import { Send, Trash2, Sparkles, Bot, User } from 'lucide-react';
import { parseCoachMarkdown } from '@/lib/coach-markdown';
import type { ChatMessage } from '@/lib/types';

interface ChatTabProps {
  messages: ChatMessage[];
  hasMore?: boolean;
  loadingEarlier?: boolean;
  context?: {
    daysCount: number;
    activeExpCount: number;
    connectedProviders: string[];
  };
  onSendMessage: (text: string) => Promise<void>;
  onLoadEarlier?: () => Promise<void>;
  onClearChat: () => Promise<void>;
}

const STARTER_PROMPTS = [
  'Why did my energy change over the last two weeks?',
  'How is my active experiment affecting HRV and Whoop recovery?',
  'Compare my Whoop recovery against Oura readiness lately.',
  'Suggest a 7-day experiment to improve afternoon energy and focus.',
];

function renderFormattedText(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300 text-xs font-mono"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}

function renderCoachMarkdown(text: string) {
  return parseCoachMarkdown(text).map((block, i) => {
    if (block.kind === 'heading') {
      const Heading = (['h3', 'h4', 'h5', 'h6'] as const)[Math.min(block.level - 1, 3)];
      return <Heading key={i} className="font-semibold text-white">{renderFormattedText(block.text)}</Heading>;
    }
    if (block.kind === 'list') {
      const items = block.items.map((item, j) => <li key={j}>{renderFormattedText(item)}</li>);
      return block.ordered
        ? <ol key={i} start={block.start} className="list-decimal pl-5">{items}</ol>
        : <ul key={i} className="list-disc pl-5">{items}</ul>;
    }
    if (block.kind === 'table') {
      return (
        <div key={i} className="overflow-x-auto">
          <table className="border-collapse text-left text-sm">
            <thead><tr>{block.header.map((cell, j) => (
              <th key={j} scope="col" className="border border-[#242e40] px-2 py-1">{renderFormattedText(cell)}</th>
            ))}</tr></thead>
            <tbody>{block.rows.map((row, j) => (
              <tr key={j}>{row.map((cell, k) => (
                <td key={k} className="border border-[#242e40] px-2 py-1">{renderFormattedText(cell)}</td>
              ))}</tr>
            ))}</tbody>
          </table>
        </div>
      );
    }
    return <div key={i} className="whitespace-pre-wrap">{renderFormattedText(block.text.trim())}</div>;
  });
}

export function ChatTab({
  messages,
  hasMore,
  loadingEarlier,
  context,
  onSendMessage,
  onLoadEarlier,
  onClearChat,
}: ChatTabProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesRef = useRef<HTMLDivElement | null>(null);

  const lastMessageId = messages[messages.length - 1]?.id ?? null;

  useEffect(() => {
    const container = messagesRef.current;
    if (container && (lastMessageId || sending)) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }, [lastMessageId, sending]);

  async function submitText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    setInput('');
    try {
      await onSendMessage(trimmed);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send message');
      setInput(trimmed);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-2xl bg-[#11161f] border border-[#242e40] flex flex-col h-[calc(100vh-190px)] min-h-[520px]">
      {/* Context bar */}
      <div className="px-5 py-3.5 border-b border-[#242e40] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <span className="font-semibold text-white">Health &amp; Experiment Coach</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">
            {context
              ? `${context.daysCount} days in context · ${context.activeExpCount} active experiment${context.activeExpCount === 1 ? '' : 's'}${context.connectedProviders.length > 0 ? ` · ${context.connectedProviders.join(', ')}` : ''}`
              : 'Health context unavailable'}
          </span>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear chat
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={messagesRef} className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="min-h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-5">
            <div className="w-11 h-11 shrink-0 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Bot className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-white">
                Talk to your Whoop, Oura &amp; experiment data
              </h3>
              <p className="text-xs text-slate-400">
                Ask about energy dips, sleep &amp; HRV patterns, or design your next N=1 experiment.
                Every reply uses your latest synced observations.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => submitText(prompt)}
                  className="text-left rounded-xl bg-[#0a0d12] hover:bg-[#171e2b] border border-[#242e40] px-3.5 py-2.5 text-xs text-slate-300 transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {hasMore && onLoadEarlier && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={loadingEarlier}
                  onClick={onLoadEarlier}
                  className="px-3 py-1.5 rounded-lg bg-[#171e2b] hover:bg-[#1f293b] border border-[#242e40] text-xs text-slate-300 disabled:opacity-50"
                >
                  {loadingEarlier ? 'Loading earlier messages...' : 'Load earlier messages'}
                </button>
              </div>
            )}
            {messages.map((m) => {
              const toolsUsed = Array.isArray(m.context_snapshot?.toolsUsed)
                ? (m.context_snapshot.toolsUsed as string[])
                : [];
              return (
                <div
                  key={m.id}
                  className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role === 'assistant' && (
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-emerald-500 text-slate-950 font-medium'
                        : 'bg-[#0a0d12] border border-[#242e40] text-slate-200'
                    }`}
                  >
                    {m.role === 'assistant' && m.context_snapshot?.usedFallback === true && (
                      <div className="mb-2 text-xs font-semibold text-amber-300">Limited mode</div>
                    )}
                    {m.role === 'assistant' && toolsUsed.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1">
                        {toolsUsed.map((tool) => (
                          <span
                            key={tool}
                            className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono text-emerald-300"
                          >
                            {tool}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.role === 'assistant' ? <div className="space-y-2 whitespace-normal">{renderCoachMarkdown(m.content)}</div> : m.content}
                  </div>
                  {m.role === 'user' && (
                    <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
        {sending && (
          <div className="flex gap-3 items-center text-xs text-slate-400">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Bot className="w-4 h-4 animate-pulse" />
            </div>
            Analyzing your biometrics &amp; experiments...
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitText(input);
        }}
        className="p-4 border-t border-[#242e40] space-y-2"
      >
        {error && <div className="text-xs text-rose-400">{error}</div>}
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about your energy, recovery, HRV, or an experiment..."
            className="min-w-0 flex-1 rounded-xl bg-[#0a0d12] border border-[#242e40] px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
