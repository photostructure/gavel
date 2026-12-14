import React, { useContext, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';

import { type DiffLine, type ExpandedLine } from '../../types/diff';
import { hasSuggestionBlock, parseSuggestionBlocks } from '../../utils/suggestionUtils';
import { CommentLinkContext, type CommentLinkSource } from '../contexts/CommentLinkContext';
import { type HastNode, rehypeBidiControls, renderBidiText } from '../utils/bidiControls';
import { parseCommentLink } from '../utils/commentLinks';
import { reviewHref } from '../utils/reviewNavigation';
import {
  extractMarkdownText,
  fragmentLinkClick,
  isElementWithCodeProps,
  isExternalUrl,
  isSafeUrl,
} from '../utils/markdownUtils';

import { DiffCodeLine } from './DiffCodeLine';
import { MermaidDiagram } from './MermaidDiagram';
import { PrismSyntaxHighlighter } from './PrismSyntaxHighlighter';
import type { AppearanceSettings } from './SettingsModal';

// mdast-util-to-hast puts a "\n" text node between block elements and after each <br>, to
// format the HTML source. Comment paragraphs and list items are white-space: pre-wrap, which
// renders each one as a line break: a blank line above a loose list item's text, around a
// nested list and between its items, and after every line break. A code block's text node
// is empty or holds its content plus a final newline, so it is never a lone "\n".
function dropFormattingNewlines(node: HastNode): void {
  if (!node.children) return;
  node.children = node.children.filter((child) => child.type !== 'text' || child.value !== '\n');
  node.children.forEach(dropFormattingNewlines);
}

const COMMENT_REMARK_PLUGINS = [remarkGfm, remarkBreaks];
const COMMENT_REHYPE_PLUGINS = [() => dropFormattingNewlines, rehypeBidiControls];

// Gavel links include `?review=…`, a relative URL that isSafeUrl does not list.
const transformCommentUrl = (url: string) =>
  isSafeUrl(url) || parseCommentLink(url) !== null ? url : '';

const LINK_CLASS = 'text-sky-400 hover:text-sky-300 underline underline-offset-4';

type SuggestionPart = {
  type: 'text';
  content: string;
};

type ParsedCommentPart =
  | SuggestionPart
  | {
      type: 'suggestion';
      code: string;
      original?: string;
    };

const getSuggestionLineTypeClass = (type: 'add' | 'delete') =>
  type === 'add' ? 'bg-diff-addition-bg' : 'bg-diff-deletion-bg';

const createSuggestionLine = (
  type: 'add' | 'delete',
  content: string,
): Pick<DiffLine | ExpandedLine, 'type' | 'content'> => ({
  type,
  content,
});

function SuggestionLines({
  code,
  type,
  filename,
  keyPrefix,
  syntaxTheme,
}: {
  code: string;
  type: 'add' | 'delete';
  filename?: string;
  keyPrefix: string;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
}) {
  return (
    <>
      {code.split('\n').map((line, index) => (
        <div key={`${keyPrefix}-${index}`} className={getSuggestionLineTypeClass(type)}>
          <DiffCodeLine
            line={createSuggestionLine(type, line)}
            filename={filename}
            syntaxTheme={syntaxTheme}
            showPrefixBorder={false}
          />
        </div>
      ))}
    </>
  );
}

const getDiffCodeLineClass = (line: string) => {
  if (line.startsWith('+')) return 'bg-diff-addition-bg';
  if (line.startsWith('-')) return 'bg-diff-deletion-bg';
  return '';
};

function CommentDiffCodeBlock({ code }: { code: string }) {
  return (
    <div className="my-2 rounded-md border border-github-border bg-github-bg-secondary overflow-x-auto font-mono text-xs leading-5">
      {code.split('\n').map((line, index) => (
        <div key={index} className={`px-3 whitespace-pre ${getDiffCodeLineClass(line)}`}>
          {renderBidiText(line || ' ')}
        </div>
      ))}
    </div>
  );
}

const getCommentMarkdownComponents = (
  syntaxTheme: AppearanceSettings['syntaxTheme'] | undefined,
  // linkHref is what the browser opens on a modified click or copies as the address.
  links: { follow: (href: string) => void; linkHref: (href: string) => string } | null,
) => ({
  h1: ({ children }: { children?: React.ReactNode }) => (
    <h1 className="text-lg font-semibold mt-4 mb-2 first:mt-0">{children}</h1>
  ),
  h2: ({ children }: { children?: React.ReactNode }) => (
    <h2 className="text-base font-semibold mt-4 mb-2 first:mt-0">{children}</h2>
  ),
  h3: ({ children }: { children?: React.ReactNode }) => (
    <h3 className="text-sm font-semibold mt-3 mb-1 first:mt-0">{children}</h3>
  ),
  h4: ({ children }: { children?: React.ReactNode }) => (
    <h4 className="text-sm font-semibold mt-3 mb-1 first:mt-0">{children}</h4>
  ),
  h5: ({ children }: { children?: React.ReactNode }) => (
    <h5 className="text-sm font-semibold mt-3 mb-1 first:mt-0">{children}</h5>
  ),
  h6: ({ children }: { children?: React.ReactNode }) => (
    <h6 className="text-sm font-semibold mt-3 mb-1 first:mt-0">{children}</h6>
  ),
  // whitespace-pre-wrap keeps consecutive spaces/tabs inside a paragraph, which the
  // pre-markdown plain-text rendering preserved (e.g. agent comments aligned with spaces).
  p: ({ children }: { children?: React.ReactNode }) => (
    <p className="my-2 first:mt-0 last:mb-0 whitespace-pre-wrap">{children}</p>
  ),
  // A list inside a list item gets no margin, as GitHub renders it. first:mt-0 alone misses
  // a nested list whenever its item's text starts with an element such as <strong>.
  ul: ({ children }: { children?: React.ReactNode }) => (
    <ul className="list-disc pl-5 my-2 first:mt-0 last:mb-0 [li>&]:my-0 space-y-0.5">{children}</ul>
  ),
  ol: ({ children }: { children?: React.ReactNode }) => (
    <ol className="list-decimal pl-5 my-2 first:mt-0 last:mb-0 [li>&]:my-0 space-y-0.5">
      {children}
    </ol>
  ),
  li: ({ children }: { children?: React.ReactNode }) => (
    <li className="whitespace-pre-wrap">{children}</li>
  ),
  blockquote: ({ children }: { children?: React.ReactNode }) => (
    <blockquote className="border-l-4 border-github-border pl-3 pr-2 py-1 my-2 rounded-r bg-github-text-primary/[6%]">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-github-border" />,
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) => {
    const safeHref = href ?? '';
    if (links && safeHref && parseCommentLink(safeHref) !== null) {
      const linkHref = links.linkHref(safeHref);
      return (
        <a
          href={linkHref}
          onClick={(event) => {
            // A click in a Conversation card would otherwise also jump to that card's thread.
            event.stopPropagation();
            // Modified clicks open the URL in a new tab or window.
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            links.follow(safeHref);
          }}
          className={LINK_CLASS}
        >
          {children}
        </a>
      );
    }
    if (!safeHref || !isSafeUrl(safeHref)) {
      return <span>{children}</span>;
    }
    const isExternal = isExternalUrl(safeHref);
    return (
      <a
        href={safeHref}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noreferrer' : undefined}
        onClick={fragmentLinkClick(safeHref)}
        className={LINK_CLASS}
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }: { src?: string; alt?: string }) => {
    const safeSrc = src ?? '';
    if (!safeSrc || !isSafeUrl(safeSrc)) {
      return null;
    }
    return (
      <img
        src={safeSrc}
        alt={alt ?? ''}
        loading="lazy"
        className="max-w-full rounded border border-github-border"
      />
    );
  },
  pre: ({ children }: { children?: React.ReactNode }) => {
    const nodes = Array.isArray(children) ? children : [children];
    const codeElement = nodes.find(isElementWithCodeProps);
    const codeText = extractMarkdownText(codeElement ?? children);
    const match = /language-(\S+)/.exec(codeElement?.props.className ?? '');
    const language = match?.[1];
    const normalizedCodeText = codeText.replace(/\n$/, '');

    if (language === 'diff' && normalizedCodeText) {
      return <CommentDiffCodeBlock code={normalizedCodeText} />;
    }

    if (language === 'mermaid' && normalizedCodeText.trim()) {
      return (
        <div className="my-2">
          <MermaidDiagram chart={normalizedCodeText} />
        </div>
      );
    }

    if (!codeText.trim()) {
      return (
        <pre className="my-2 rounded-md border border-github-border bg-github-bg-secondary p-3 overflow-x-auto text-xs leading-5">
          {children}
        </pre>
      );
    }

    return (
      <pre className="my-2 rounded-md border border-github-border bg-github-bg-secondary p-3 overflow-x-auto text-xs leading-5">
        <PrismSyntaxHighlighter
          code={normalizedCodeText}
          language={language}
          syntaxTheme={syntaxTheme}
          className="font-mono text-github-text-primary"
        />
      </pre>
    );
  },
  code: ({ className, children }: { className?: string; children?: React.ReactNode }) => {
    if (className) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code className="px-1 py-0.5 rounded bg-github-bg-tertiary border border-github-border font-mono text-[85%]">
        {children}
      </code>
    );
  },
  table: ({ children }: { children?: React.ReactNode }) => (
    <div className="overflow-x-auto my-2 first:mt-0 last:mb-0">
      <table className="border-collapse">{children}</table>
    </div>
  ),
  thead: ({ children }: { children?: React.ReactNode }) => (
    <thead className="bg-github-bg-secondary">{children}</thead>
  ),
  tbody: ({ children }: { children?: React.ReactNode }) => <tbody>{children}</tbody>,
  tr: ({ children }: { children?: React.ReactNode }) => (
    <tr className="border-b border-github-border">{children}</tr>
  ),
  th: ({ children }: { children?: React.ReactNode }) => (
    <th className="px-2 py-1 text-left font-semibold border border-github-border">{children}</th>
  ),
  td: ({ children }: { children?: React.ReactNode }) => (
    <td className="px-2 py-1 border border-github-border">{children}</td>
  ),
});

interface CommentBodyRendererProps {
  body: string;
  // Set for a comment in a thread, so its relative links point into the thread's review.
  linkSource?: CommentLinkSource;
  originalCode?: string;
  filename?: string;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  /** The body's font size class; the review summary's rationale reads larger than comments. */
  textSizeClass?: string;
}

export function hasSuggestionInBody(body: string) {
  return hasSuggestionBlock(body);
}

export function CommentBodyRenderer({
  body,
  linkSource,
  originalCode,
  filename,
  syntaxTheme,
  textSizeClass = 'text-sm',
}: CommentBodyRendererProps) {
  const parts = useMemo(() => {
    const suggestions = parseSuggestionBlocks(body);
    if (suggestions.length === 0) {
      return [{ type: 'text' as const, content: body }] as ParsedCommentPart[];
    }

    const result: ParsedCommentPart[] = [];
    let lastIndex = 0;

    for (const suggestion of suggestions) {
      if (suggestion.startIndex > lastIndex) {
        result.push({
          type: 'text',
          content: body.slice(lastIndex, suggestion.startIndex),
        });
      }

      result.push({
        type: 'suggestion',
        code: suggestion.suggestedCode,
        original: originalCode || '',
      });

      lastIndex = suggestion.endIndex;
    }

    if (lastIndex < body.length) {
      result.push({
        type: 'text',
        content: body.slice(lastIndex),
      });
    }

    return result;
  }, [body, originalCode]);

  const follow = useContext(CommentLinkContext);
  const inThread = linkSource !== undefined;
  const linkReview = linkSource?.review;
  const links = useMemo(() => {
    if (!follow) return null;
    const source = inThread ? { review: linkReview } : undefined;
    return {
      follow: (href: string) => follow(href, source),
      // A relative link in another review's comment points into that review, so a modified
      // click or a copied address opens the place a plain click does.
      linkHref: (href: string) =>
        linkReview && href.startsWith('#') ? reviewHref(linkReview, href) : href,
    };
  }, [follow, inThread, linkReview]);
  const markdownComponents = useMemo(
    () => getCommentMarkdownComponents(syntaxTheme, links),
    [syntaxTheme, links],
  );

  return (
    <div className={`text-github-text-primary ${textSizeClass} leading-6`}>
      {parts.map((part, index) => {
        if (part.type === 'text') {
          if (!part.content.trim()) {
            return null;
          }
          return (
            <div key={index}>
              <ReactMarkdown
                remarkPlugins={COMMENT_REMARK_PLUGINS}
                rehypePlugins={COMMENT_REHYPE_PLUGINS}
                urlTransform={transformCommentUrl}
                components={markdownComponents}
              >
                {part.content}
              </ReactMarkdown>
            </div>
          );
        }

        return (
          <div key={index} className="my-2 border border-github-border rounded-md overflow-hidden">
            <div className="font-mono text-sm">
              {part.original && (
                <SuggestionLines
                  code={part.original}
                  type="delete"
                  filename={filename}
                  keyPrefix={`orig-${index}`}
                  syntaxTheme={syntaxTheme}
                />
              )}
              <SuggestionLines
                code={part.code}
                type="add"
                filename={filename}
                keyPrefix={`sugg-${index}`}
                syntaxTheme={syntaxTheme}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
