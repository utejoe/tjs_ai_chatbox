"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowUp, Command, Menu, MessageSquarePlus, Sparkles, X } from "lucide-react";

type Message = { id: string; role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; updatedAt: number; messages: Message[] };

const starters = [
  { icon: "✳", title: "Untangle an idea", prompt: "Help me think through an idea I'm stuck on." },
  { icon: "↗", title: "Write something", prompt: "Help me write a clear, thoughtful email about…" },
  { icon: "⌘", title: "Learn a concept", prompt: "Explain a tricky concept in a simple way." },
  { icon: "◌", title: "Make a plan", prompt: "Help me make a realistic plan for my week." },
];

function updateMessage(conversations: Conversation[], conversationId: string, messageId: string, content: string) {
  return conversations.map((conversation) => conversation.id === conversationId
    ? { ...conversation, messages: conversation.messages.map((message) => message.id === messageId ? { ...message, content } : message), updatedAt: Date.now() }
    : conversation);
}

export default function Home() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("morrow-conversations");
      if (saved) setConversations(JSON.parse(saved) as Conversation[]);
    } catch {
      localStorage.removeItem("morrow-conversations");
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) localStorage.setItem("morrow-conversations", JSON.stringify(conversations));
  }, [conversations, hydrated]);

  const active = conversations.find((conversation) => conversation.id === selectedId) ?? null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [active?.messages, sending]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
    }
  }, [draft]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSelectedId(null);
        setSidebarOpen(false);
        setError("");
        setDraft("");
        textareaRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  function startNewChat() {
    setSelectedId(null);
    setSidebarOpen(false);
    setError("");
    setDraft("");
    textareaRef.current?.focus();
  }

  async function sendMessage(text: string) {
    const content = text.trim();
    if (!content || sending) return;

    const conversationId = active?.id ?? crypto.randomUUID();
    const userMessage: Message = { id: crypto.randomUUID(), role: "user", content };
    const assistantId = crypto.randomUUID();
    const assistantMessage: Message = { id: assistantId, role: "assistant", content: "" };
    const history = [...(active?.messages ?? []), userMessage];
    setError("");
    setDraft("");
    setSending(true);

    setConversations((previous) => {
      const exists = previous.some((conversation) => conversation.id === conversationId);
      if (!exists) {
        return [{ id: conversationId, title: content.slice(0, 42) || "New conversation", updatedAt: Date.now(), messages: [...history, assistantMessage] }, ...previous];
      }
      return previous.map((conversation) => conversation.id === conversationId
        ? { ...conversation, updatedAt: Date.now(), messages: [...history, assistantMessage] }
        : conversation);
    });
    setSelectedId(conversationId);
    setSidebarOpen(false);

    let answer = "";
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.map(({ role, content: messageContent }) => ({ role, content: messageContent })) }),
      });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error || "Something went wrong. Please try again.");
      }
      if (!response.body) throw new Error("The response stream was empty.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (payload === "[DONE]") continue;
          try {
            const event = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
            answer += event.choices?.[0]?.delta?.content ?? "";
            setConversations((previous) => updateMessage(previous, conversationId, assistantId, answer));
          } catch {
            // Ignore incomplete or provider-specific event frames.
          }
        }
        if (done) break;
      }
      if (!answer) throw new Error("The provider returned an empty answer. Check the selected model and provider settings.");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Unable to send your message.";
      setError(message);
      setConversations((previous) => answer
        ? updateMessage(previous, conversationId, assistantId, answer)
        : previous.map((conversation) => conversation.id === conversationId
          ? { ...conversation, messages: conversation.messages.filter((entry) => entry.id !== assistantId) }
          : conversation));
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  const grouped = conversations.reduce<{ today: Conversation[]; earlier: Conversation[] }>((groups, conversation) => {
    (Date.now() - conversation.updatedAt < 86_400_000 ? groups.today : groups.earlier).push(conversation);
    return groups;
  }, { today: [], earlier: [] });

  return (
    <main className="app-shell">
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <a className="brand" href="#" onClick={(event) => { event.preventDefault(); startNewChat(); }} aria-label="Morrow home">
            <span className="brand-mark"><span /></span><span>morrow</span>
          </a>
          <button className="icon-button sidebar-collapse" aria-label="Close sidebar" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
          <button className="icon-button new-chat" aria-label="New chat" title="New chat" onClick={startNewChat}><MessageSquarePlus size={18} /></button>
        </div>

        <button className="new-chat-row" onClick={startNewChat}><MessageSquarePlus size={17} /><span>New conversation</span><kbd>⌘ K</kbd></button>
        <div className="history">
          {grouped.today.length > 0 && <p className="history-label">Today</p>}
          {grouped.today.map((conversation) => <button key={conversation.id} className={`history-item ${selectedId === conversation.id ? "history-active" : ""}`} onClick={() => { setSelectedId(conversation.id); setSidebarOpen(false); setError(""); }} title={conversation.title}><span>{conversation.title}</span></button>)}
          {grouped.earlier.length > 0 && <p className="history-label history-older">Previous</p>}
          {grouped.earlier.map((conversation) => <button key={conversation.id} className={`history-item ${selectedId === conversation.id ? "history-active" : ""}`} onClick={() => { setSelectedId(conversation.id); setSidebarOpen(false); setError(""); }} title={conversation.title}><span>{conversation.title}</span></button>)}
          {conversations.length === 0 && <p className="history-empty">Your conversations will appear here.</p>}
        </div>
        <div className="sidebar-footer">
          <div className="profile-avatar">M</div>
          <div className="profile-copy"><strong>My workspace</strong><span>Personal</span></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={19} /></button>
          <div className="model-picker"><span className="model-dot" />Morrow <span className="model-light">Assist</span></div>
          <div className="topbar-right"><span className="privacy-label"><span />Local history</span></div>
        </header>

        <div className={`chat-area ${active?.messages.length ? "chat-area-active" : ""}`}>
          {active?.messages.length ? (
            <div className="message-list">
              {active.messages.map((message) => message.role === "user" ? (
                <div className="user-message-row" key={message.id}><div className="user-message">{message.content}</div></div>
              ) : (
                <div className="assistant-row" key={message.id}>
                  <div className="assistant-mark"><span /></div>
                  <div className="assistant-content">
                    {message.content ? <div className="message-text">{message.content}</div> : sending ? <div className="thinking"><span /><span /><span /></div> : null}
                    {message.content && <div className="message-actions"><button aria-label="Copy response" onClick={() => void navigator.clipboard.writeText(message.content)}><Command size={13} /> Copy</button></div>}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>
          ) : (
            <div className="welcome">
              <div className="welcome-kicker"><span className="kicker-line" />A little room to think<span className="kicker-line" /></div>
              <h1>Good questions<br /><em>go places.</em></h1>
              <p className="welcome-copy">Bring the half-formed thought, the big task, or the thing you just want to understand.</p>
              <div className="starter-grid">
                {starters.map((starter) => <button className="starter" key={starter.title} onClick={() => { setDraft(starter.prompt); textareaRef.current?.focus(); }}><span className="starter-icon">{starter.icon}</span><span className="starter-title">{starter.title}</span><span className="starter-prompt">{starter.prompt}</span><ArrowUp className="starter-arrow" size={15} /></button>)}
              </div>
              <div className="welcome-note"><Sparkles size={14} /> Thoughtful answers, one conversation at a time.</div>
            </div>
          )}
        </div>

        <div className="composer-wrap">
          {error && <div className="error-banner" role="alert"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
          <form className="composer" onSubmit={onSubmit}>
            <textarea ref={textareaRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(draft); } }} placeholder="Ask anything, or start with a thought..." aria-label="Message Morrow" rows={1} />
            <div className="composer-bottom"><div className="composer-tools"><span className="composer-hint">Shift + Enter for a new line</span></div><div className="composer-submit-group"><span className="model-tag">Assist</span><button className="send-button" type="submit" disabled={!draft.trim() || sending} aria-label="Send message">{sending ? <span className="send-spinner" /> : <ArrowUp size={18} />}</button></div></div>
          </form>
          <p className="disclaimer">Morrow can make mistakes. Check important information.</p>
        </div>
      </section>
    </main>
  );
}
