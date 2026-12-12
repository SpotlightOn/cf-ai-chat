import { useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Model output as Markdown.
 *
 * react-markdown renders React elements and never raw HTML, so a model cannot
 * inject markup; unsafe link protocols are dropped by its default transform.
 * remark-gfm adds tables, strikethrough, task lists and autolinks.
 *
 * Every element carries a BEM class from the `markdown` block, so App.css has no
 * tag selectors here.
 */

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (insecure context or denied): the code stays readable.
    }
  }

  return (
    <div className="markdown__code">
      <div className="markdown__code-bar">
        <span className="markdown__code-lang">{lang || "text"}</span>
        <button type="button" className="markdown__code-copy" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="markdown__code-pre">
        <code className="markdown__code-body">{code.replace(/\n$/, "")}</code>
      </pre>
    </div>
  );
}

const components: Components = {
  // CodeBlock brings its own <pre>, so the wrapper is skipped.
  pre: ({ children }) => <>{children}</>,
  p: ({ children }) => <p className="markdown__paragraph">{children}</p>,
  code: ({ className, children }) => {
    const text = String(children ?? "");
    const lang = /language-([\w+#.-]*)/.exec(className || "")?.[1];
    const isBlock = Boolean(lang) || text.includes("\n");
    if (!isBlock) {
      return <code className="markdown__inline-code">{children}</code>;
    }
    return <CodeBlock code={text} lang={lang} />;
  },
  h1: ({ children }) => <h1 className="markdown__heading">{children}</h1>,
  h2: ({ children }) => <h2 className="markdown__heading">{children}</h2>,
  h3: ({ children }) => <h3 className="markdown__heading">{children}</h3>,
  h4: ({ children }) => <h4 className="markdown__heading">{children}</h4>,
  h5: ({ children }) => <h5 className="markdown__heading">{children}</h5>,
  h6: ({ children }) => <h6 className="markdown__heading">{children}</h6>,
  ul: ({ children }) => <ul className="markdown__list">{children}</ul>,
  ol: ({ children }) => <ol className="markdown__list">{children}</ol>,
  li: ({ children }) => <li className="markdown__item">{children}</li>,
  input: ({ checked, ...props }) => (
    <input className="markdown__task" {...props} checked={Boolean(checked)} readOnly />
  ),
  a: ({ href, children }) => (
    <a className="markdown__link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  blockquote: ({ children }) => <blockquote className="markdown__quote">{children}</blockquote>,
  hr: () => <hr className="markdown__rule" />,
  img: ({ src, alt }) => <img className="markdown__image" src={src} alt={alt ?? ""} />,
  table: ({ children }) => (
    <div className="markdown__table-wrap">
      <table className="markdown__table">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="markdown__table-cell markdown__table-cell--head">{children}</th>,
  td: ({ children }) => <td className="markdown__table-cell">{children}</td>,
};

export function Markdown({ text }: { text: string }): ReactNode {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
