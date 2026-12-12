import { useState, useRef, useEffect, FormEvent, KeyboardEvent, type ReactNode } from "react";
import { Markdown } from "./markdown";
import { DEFAULT_MODEL, FALLBACK_MODELS, type ModelEntry } from "../shared/models";
import "./App.css";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  type?: "text" | "image";
  imageUrl?: string;
}

type Model = ModelEntry;

// Longer than the Worker's own catalog timeout, so the timeout here only covers
// a request that never answers.
const MODELS_TIMEOUT_MS = 15000;

/**
 * Fills the model selector's box while /api/models has not answered. Same box as
 * the select, so nothing moves when the list arrives; the dots follow the motion
 * of the typing indicator and stay readable against the header.
 */
function ModelPlaceholder() {
  return (
    <span className="picker__skeleton" role="status" aria-busy="true">
      <span className="picker__skeleton-dot" />
      <span className="picker__skeleton-dot" />
      <span className="picker__skeleton-dot" />
      <svg className="picker__skeleton-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
        <path d="M2.5 4.5L6 8l3.5-3.5" />
      </svg>
      <span className="picker__sr-text">Loading models</span>
    </span>
  );
}

interface ModelGroup {
  label: string;
  models: Model[];
}

const GROUP_KINDS: Array<{ label: string; kind: "chat" | "image"; source: "free" | "plan" | "gateway" }> = [
  { label: "Chat", kind: "chat", source: "free" },
  { label: "Chat (paid plan)", kind: "chat", source: "plan" },
  { label: "Chat (AI Gateway)", kind: "chat", source: "gateway" },
  { label: "Image", kind: "image", source: "free" },
  { label: "Image (paid plan)", kind: "image", source: "plan" },
  { label: "Image (AI Gateway)", kind: "image", source: "gateway" },
];

function modelSource(model: Model): "free" | "plan" | "gateway" {
  if (model.thirdParty) return "gateway";
  return model.requiresPaidPlan ? "plan" : "free";
}

// One group per type and billing source: optgroups cannot nest, so this is the
// partition that answers both questions a model list raises — what it does and
// what it costs.
function groupModels(models: Model[]): ModelGroup[] {
  return GROUP_KINDS.map(({ label, kind, source }) => ({
    label,
    models: models.filter((m) => (kind === "chat" ? m.type === "text" : m.type === "image") && modelSource(m) === source),
  })).filter((group) => group.models.length > 0);
}

function formatLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

function renderValue(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") return <span className="info__empty">—</span>;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="info__empty">—</span>;
    const primitives = value.every((v) => ["string", "number", "boolean"].includes(typeof v));
    if (primitives) {
      return (
        <ul className="info__props">
          {value.map((v, i) => (
            <li key={i}>{String(v)}</li>
          ))}
        </ul>
      );
    }
    return <pre className="info__json">{JSON.stringify(value, null, 2)}</pre>;
  }
  if (typeof value === "object") {
    return <pre className="info__json">{JSON.stringify(value, null, 2)}</pre>;
  }
  return String(value);
}

function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [defaultModel, setDefaultModel] = useState<string>("");
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [freeOnly, setFreeOnly] = useState<boolean>(
    () => localStorage.getItem("cfai.freeOnly") !== "0"
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const infoDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = "auto";
      ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
    }
  }, [input]);

  useEffect(() => {
    let settled = false;
    const controller = new AbortController();

    function applyModels(list: Model[], defaultId?: string) {
      if (settled || list.length === 0) return;
      settled = true;
      setModels(list);
      const preferred = defaultId || DEFAULT_MODEL;
      setDefaultModel(preferred);
      const savedModel = localStorage.getItem("cfai.model");
      if (savedModel && list.some((m) => m.id === savedModel)) {
        setSelectedModel(savedModel);
      } else if (list.some((m) => m.id === preferred)) {
        setSelectedModel(preferred);
      } else {
        setSelectedModel(list[0].id);
      }
      setModelsLoading(false);
    }

    // The placeholder is replaced by the catalog, or by the built-in list once the
    // request fails, answers nothing usable, or takes longer than MODELS_TIMEOUT_MS.
    const timer = setTimeout(() => {
      console.warn("Loading models timed out; using the built-in list");
      applyModels(FALLBACK_MODELS);
      controller.abort();
    }, MODELS_TIMEOUT_MS);

    fetch("/api/models", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ models?: Model[]; defaultModel?: string }>;
      })
      .then((data) => {
        clearTimeout(timer);
        applyModels(data.models ?? [], data.defaultModel);
      })
      .catch((err) => {
        clearTimeout(timer);
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Failed to load models:", err);
        applyModels(FALLBACK_MODELS);
      });

    return () => {
      settled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const visibleModels = freeOnly
    ? models.filter((m) => !m.requiresPaidPlan)
    : models;

  useEffect(() => {
    if (visibleModels.length === 0) return;
    if (visibleModels.some((m) => m.id === selectedModel)) return;
    const fallback = visibleModels.some((m) => m.id === defaultModel)
      ? defaultModel
      : visibleModels[0].id;
    setSelectedModel(fallback);
  }, [visibleModels, selectedModel, defaultModel]);

  function handleModelChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const model = e.target.value;
    setSelectedModel(model);
    localStorage.setItem("cfai.model", model);
  }

  function handleFreeOnlyChange(e: React.ChangeEvent<HTMLInputElement>) {
    const checked = e.target.checked;
    setFreeOnly(checked);
    localStorage.setItem("cfai.freeOnly", checked ? "1" : "0");
  }

  const currentModel = models.find((m) => m.id === selectedModel);
  const isImageModel = currentModel?.type === "image";

  async function sendMessage(e?: FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || isLoading) return;

    setError(null);
    setInput("");
    setIsLoading(true);

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    };

    const assistantId = crypto.randomUUID();
    const assistantMsg: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      type: isImageModel ? "image" : "text",
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    try {
      if (isImageModel) {
        const res = await fetch("/api/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: text, model: selectedModel }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(
            (errData as { error?: string }).error || `HTTP ${res.status}`
          );
        }

        const contentType = res.headers.get("content-type");
        if (contentType?.includes("image")) {
          const blob = await res.blob();
          const imageUrl = URL.createObjectURL(blob);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: "Image generated", imageUrl, type: "image" }
                : m
            )
          );
        } else {
          const data: any = await res.json();
          throw new Error(data.error || "Failed to generate image");
        }
      } else {
        const history = [...messages, userMsg].map((m) => ({
          role: m.role,
          content: m.content,
        }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history, model: selectedModel }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(
            (errData as { error?: string }).error || `HTTP ${res.status}`
          );
        }

        const data = (await res.json()) as { reply?: string };
        const reply = data.reply?.trim() || "No response received";
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: reply } : m))
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      setError(msg);
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
    } finally {
      setIsLoading(false);
      textareaRef.current?.focus();
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  function clearChat() {
    setMessages([]);
    setError(null);
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__brand">
          <div className="topbar__logo">
            <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
              <path
                d="M24 4L4 14v20l20 10 20-10V14L24 4z"
                fill="#F6821F"
                opacity="0.9"
              />
              <path
                d="M24 14l-10 5v10l10 5 10-5V19l-10-5z"
                fill="#fff"
                opacity="0.95"
              />
            </svg>
          </div>
          <div>
            <h1 className="topbar__title">Cloudflare AI Chat</h1>
            <p className="topbar__subtitle">
              {currentModel
                ? currentModel.name
                : modelsLoading
                  ? "Loading models…"
                  : "Workers AI"}
            </p>
          </div>
        </div>
        <div className="topbar__controls">
          <label
            className="picker__free"
            title="Show only models available on the Workers Free plan"
          >
            <input
              className="picker__checkbox"
              type="checkbox"
              checked={freeOnly}
              onChange={handleFreeOnlyChange}
              disabled={isLoading || modelsLoading}
            />
            Free
          </label>
          {modelsLoading ? (
            <ModelPlaceholder />
          ) : (
            <select
              className="picker__control"
              value={selectedModel}
              onChange={handleModelChange}
              disabled={isLoading}
            >
              {groupModels(visibleModels).map((group) => (
                <optgroup key={group.label} label={`${group.label} (${group.models.length})`}>
                  {group.models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}
          <button
            type="button"
            className="picker__info"
            title="Model info"
            aria-label="Show model info"
            disabled={modelsLoading || !currentModel}
            onClick={() => infoDialogRef.current?.showModal()}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          </button>
          {messages.length > 0 && (
            <button className="topbar__new-chat" onClick={clearChat} title="Start new chat">
              New Chat
            </button>
          )}
        </div>
      </header>

      <main className="chat">
        {messages.length === 0 ? (
          <div className="empty">
            <div className="empty__icon">💬</div>
            <h2 className="empty__title">Start a conversation</h2>
            <p className="empty__text">
              Ask a question or start a chat.
              <br />
              {isImageModel
                ? "Enter a prompt to generate an image."
                : "Responses powered by Cloudflare Workers AI."}
            </p>
          </div>
        ) : (
          <div className="chat__messages">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`message ${msg.role === "user" ? "message--user" : "message--assistant"}`}
              >
                <div className="message__role">
                  {msg.role === "user" ? "You" : "AI"}
                </div>
                <div className="message__content">
                  {msg.type === "image" && msg.imageUrl ? (
                    <img
                      className="message__image"
                      src={msg.imageUrl}
                      alt="Generated"
                    />
                  ) : msg.content ? (
                    msg.role === "assistant" ? (
                      <Markdown text={msg.content} />
                    ) : (
                      msg.content
                    )
                  ) : (
                    <span className="typing">
                      <span className="typing__dot"></span>
                      <span className="typing__dot"></span>
                      <span className="typing__dot"></span>
                    </span>
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {error && (
        <div className="alert">
          <span className="alert__text">⚠ {error}</span>
          <button className="alert__close" onClick={() => setError(null)}>×</button>
        </div>
      )}

      <form className="composer" onSubmit={sendMessage}>
        <div className="composer__field">
          <textarea
            className="composer__input"
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isImageModel
                ? "Describe the image you want to generate... (Enter = send, Shift+Enter = new line)"
                : "Type your message... (Enter = send, Shift+Enter = new line)"
            }
            rows={1}
            disabled={isLoading}
            autoFocus
          />
        </div>
        <button
          type="submit"
          className="composer__send"
          disabled={!input.trim() || isLoading}
          title="Send"
        >
          {isLoading ? (
            <span className="composer__spinner" />
          ) : (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          )}
        </button>
      </form>

      <dialog
        ref={infoDialogRef}
        className="info"
        onClick={(e) => {
          if (e.target === infoDialogRef.current) infoDialogRef.current.close();
        }}
      >
        {currentModel && (() => {
          const preferred = ["name", "id", "type", "task", "description", "properties"];
          const entries = [
            ...preferred.filter((k) => k in currentModel).map((k) => [k, currentModel[k]] as const),
            ...Object.entries(currentModel).filter(([k]) => !preferred.includes(k)),
          ];
          return (
            <div className="info__content">
              <div className="info__header">
                <h2 className="info__title">{currentModel.name}</h2>
                <button
                  type="button"
                  className="info__close"
                  aria-label="Close"
                  onClick={() => infoDialogRef.current?.close()}
                >
                  ×
                </button>
              </div>
              <dl className="info__list">
                {entries.map(([key, value]) => (
                  <div key={key} className="info__row">
                    <dt className="info__term">{formatLabel(key)}</dt>
                    <dd className="info__value">{renderValue(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })()}
      </dialog>
    </div>
  );
}

export default App;