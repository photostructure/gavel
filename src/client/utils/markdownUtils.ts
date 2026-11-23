import React, { type MouseEventHandler } from 'react';

import { getFileExtension } from '../../utils/fileUtils';

const MARKDOWN_EXTENSIONS = ['md', 'markdown'];

export function isMarkdownFile(filename: string): boolean {
  if (!filename) return false;

  const extension = getFileExtension(filename);
  return extension ? MARKDOWN_EXTENSIONS.includes(extension) : false;
}

export const isSafeUrl = (url: string) =>
  /^(https?:|mailto:|#|\.{0,2}\/(?![/\\]))/i.test(url.trim());

export const isExternalUrl = (url: string) => /^https?:/i.test(url);

const cancelClick: MouseEventHandler<HTMLAnchorElement> = (event) => event.preventDefault();

/**
 * The click handler for a rendered link: a same-page `#fragment` link goes nowhere. A native
 * fragment navigation would add a history entry, after which the verdict toast cannot close the
 * page (see reviewNavigation.ts), and rendered Markdown gives its headings no IDs to scroll to.
 */
export const fragmentLinkClick = (url: string): MouseEventHandler<HTMLAnchorElement> | undefined =>
  url.startsWith('#') ? cancelClick : undefined;

export const isElementWithCodeProps = (
  node: React.ReactNode,
): node is React.ReactElement<{
  className?: string;
  children?: React.ReactNode;
}> => React.isValidElement(node);

const isElementWithChildren = (
  node: React.ReactNode,
): node is React.ReactElement<{ children?: React.ReactNode }> => React.isValidElement(node);

export const extractMarkdownText = (node: React.ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractMarkdownText).join('');
  }
  if (isElementWithChildren(node)) {
    return extractMarkdownText(node.props.children);
  }
  return '';
};
