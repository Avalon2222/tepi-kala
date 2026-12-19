import type { ReactNode } from "react";

/** A very small Markdown renderer: paragraphs, "- " lists and **bold**. Nothing else is interpreted. */
function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(/\*\*([^*]+)\*\*/g)) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    nodes.push(<strong key={key++}>{match[1]}</strong>);
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let paragraph: string[] = [];
  let key = 0;
  const flush = () => {
    if (paragraph.length) {
      blocks.push(<p key={key++}>{inline(paragraph.join(" "))}</p>);
      paragraph = [];
    }
    if (list.length) {
      blocks.push(
        <ul key={key++}>
          {list.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      if (paragraph.length) flush();
      list.push(bullet[1]!);
    } else if (!line) {
      flush();
    } else {
      if (list.length) flush();
      paragraph.push(line.replace(/^#{1,6}\s+/, ""));
    }
  }
  flush();
  return <>{blocks}</>;
}
