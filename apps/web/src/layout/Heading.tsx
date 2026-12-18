import { Children, type HTMLAttributes, type ReactNode } from "react";
import { splitApostrophes } from "life-dashboard-brand-text";

interface HeadingProps extends HTMLAttributes<HTMLHeadingElement> {
  level: 1 | 2 | 3;
  children?: ReactNode;
}

/** A string's runs, each apostrophe in a span the brand colors (`.heading-apostrophe`). */
function withApostrophes(text: string): ReactNode {
  return splitApostrophes(text).map((run, index) =>
    run.apostrophe ? (
      <span key={index} className="heading-apostrophe">
        {run.text}
      </span>
    ) : (
      run.text
    ),
  );
}

/**
 * Every heading on web (docs/BRAND.md, The heading apostrophe): an h1–h3
 * whose text apostrophes take the logo's color. Elements inside pass through.
 */
export function Heading({ level, children, ...attributes }: HeadingProps) {
  const Tag = `h${level}` as const;
  return <Tag {...attributes}>{Children.map(children, (child) => (typeof child === "string" ? withApostrophes(child) : child))}</Tag>;
}
