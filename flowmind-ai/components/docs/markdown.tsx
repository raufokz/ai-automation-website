import { Fragment, type ReactNode } from "react";

/**
 * A small Markdown renderer that builds React elements. Nothing is ever set as
 * raw HTML, so a shared page cannot carry a script.
 */

const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(~~[^~]+~~)|(\[[^\]]+\]\((?:https?:\/\/|mailto:|\/)[^)\s]+\))|(https?:\/\/[^\s<)]+)/g;

function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const [token, code, bold, italic, strike, link, bare] = match;
    const at = match.index ?? 0;
    if (at > last) nodes.push(text.slice(last, at));
    if (code) nodes.push(<code key={at} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.9em]">{code.slice(1, -1)}</code>);
    else if (bold) nodes.push(<strong key={at}>{inline(bold.slice(2, -2))}</strong>);
    else if (italic) nodes.push(<em key={at}>{inline(italic.slice(1, -1))}</em>);
    else if (strike) nodes.push(<s key={at}>{strike.slice(2, -2)}</s>);
    else if (link || bare) {
      const parts = link ? /^\[([^\]]+)\]\(([^)]+)\)$/.exec(link)! : null;
      const href = parts ? parts[2] : bare;
      nodes.push(
        <a key={at} href={href} target="_blank" rel="noreferrer noopener" className="text-[#187adc] underline">
          {parts ? parts[1] : bare}
        </a>,
      );
    } else nodes.push(token);
    last = at + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

const BLOCK_START = /^(#{1,4}\s|```|>\s?|\s*[-*]\s|\s*\d+\.\s|\||---\s*$)/;

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  const take = (pattern: RegExp) => {
    const found: string[] = [];
    while (index < lines.length && pattern.test(lines[index])) found.push(lines[index++]);
    return found;
  };

  while (index < lines.length) {
    const line = lines[index];
    const key = index;
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);

    if (!line.trim()) index += 1;
    else if (line.startsWith("```")) {
      index += 1;
      const code: string[] = [];
      while (index < lines.length && !lines[index].startsWith("```")) code.push(lines[index++]);
      index += 1;
      blocks.push(<pre key={key} className="overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-slate-100">{code.join("\n")}</pre>);
    } else if (heading) {
      index += 1;
      const size = ["text-2xl", "text-xl", "text-lg", "text-base"][heading[1].length - 1];
      blocks.push(<p key={key} role="heading" aria-level={heading[1].length + 1} className={`${size} pt-2 font-semibold text-[#1f2a47]`}>{inline(heading[2])}</p>);
    } else if (/^---\s*$/.test(line)) {
      index += 1;
      blocks.push(<hr key={key} className="border-black/10" />);
    } else if (/^>\s?/.test(line)) {
      const quote = take(/^>\s?/).map((item) => item.replace(/^>\s?/, ""));
      blocks.push(<blockquote key={key} className="border-l-4 border-[#3f7bf7]/40 pl-3 italic text-slate-600">{inline(quote.join(" "))}</blockquote>);
    } else if (/^\|/.test(line)) {
      const rows = take(/^\|/)
        .filter((row) => !/^\|[\s:|-]+\|?$/.test(row))
        .map((row) => row.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()));
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className={r === 0 ? "font-semibold" : ""}>
                  {row.map((cell, c) => (
                    <td key={c} className="border border-black/10 px-2 py-1">{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (/^\s*[-*]\s/.test(line)) {
      const items = take(/^\s*[-*]\s/);
      blocks.push(
        <ul key={key} className="list-disc space-y-1 pl-5">
          {items.map((item, i) => {
            const text = item.replace(/^\s*[-*]\s+/, "");
            const box = /^\[( |x|X)\]\s+(.*)$/.exec(text);
            return box ? (
              <li key={i} className="list-none">
                <input type="checkbox" readOnly checked={box[1] !== " "} className="-ml-5 mr-2" />
                {inline(box[2])}
              </li>
            ) : (
              <li key={i}>{inline(text)}</li>
            );
          })}
        </ul>,
      );
    } else if (/^\s*\d+\.\s/.test(line)) {
      const items = take(/^\s*\d+\.\s/);
      blocks.push(
        <ol key={key} className="list-decimal space-y-1 pl-5">
          {items.map((item, i) => (
            <li key={i}>{inline(item.replace(/^\s*\d+\.\s+/, ""))}</li>
          ))}
        </ol>,
      );
    } else {
      const paragraph = [lines[index++]];
      while (index < lines.length && lines[index].trim() && !BLOCK_START.test(lines[index])) paragraph.push(lines[index++]);
      blocks.push(
        <p key={key}>
          {paragraph.map((text, i) => (
            <Fragment key={i}>
              {i ? <br /> : null}
              {inline(text)}
            </Fragment>
          ))}
        </p>,
      );
    }
  }

  return <div className="space-y-3 break-words text-sm leading-relaxed text-slate-700">{blocks}</div>;
}
