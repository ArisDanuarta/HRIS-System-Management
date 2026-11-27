import React from "react";

interface FormattedJobTextProps {
  text: string;
}

type TextBlock =
  | { type: "paragraph"; content: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] };

const BULLET_RE = /^\s*(?:[•\-\*]|\u2022)\s+(.+)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.+)$/;

/**
 * Mengurai teks deskripsi atau kualifikasi lowongan menjadi paragraf dan daftar semantik
 * agar baris panjang memiliki hanging indent yang rapi.
 */
export function FormattedJobText({ text }: FormattedJobTextProps) {
  const lines = text.split(/\r?\n/);
  const blocks: TextBlock[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const bulletMatch = BULLET_RE.exec(rawLine);
    if (bulletMatch?.[1]) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === "ul") {
        last.items.push(bulletMatch[1].trim());
      } else {
        blocks.push({ type: "ul", items: [bulletMatch[1].trim()] });
      }
      continue;
    }

    const orderedMatch = ORDERED_RE.exec(rawLine);
    if (orderedMatch?.[1]) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === "ol") {
        last.items.push(orderedMatch[1].trim());
      } else {
        blocks.push({ type: "ol", items: [orderedMatch[1].trim()] });
      }
      continue;
    }

    blocks.push({ type: "paragraph", content: trimmed });
  }

  return (
    <div className="space-y-3 text-sm text-[#334e68] leading-relaxed max-w-[65ch]">
      {blocks.map((block, idx) => {
        if (block.type === "ul") {
          return (
            <ul key={idx} className="space-y-2">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="flex items-start gap-2.5">
                  <span
                    className="mt-2 h-1.5 w-1.5 rounded-full bg-[#F2AF3E] ring-2 ring-[#F2AF3E]/25 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol key={idx} className="list-decimal pl-5 space-y-2 marker:text-[#102E50] marker:font-semibold">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="pl-1">
                  {item}
                </li>
              ))}
            </ol>
          );
        }

        return <p key={idx}>{block.content}</p>;
      })}
    </div>
  );
}
