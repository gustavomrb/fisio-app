"use client";

import * as React from "react";
import { splitHighlightSegments } from "@/lib/clinical-text";
import { cn } from "@/lib/utils";

interface HighlightedTextProps {
  text: string;
  query?: string;
  className?: string;
}

export function HighlightedText({
  text,
  query = "",
  className,
}: HighlightedTextProps) {
  const segments = React.useMemo(
    () => splitHighlightSegments(text, query),
    [text, query],
  );

  return (
    <p
      className={cn(
        "whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground",
        className,
      )}
    >
      {segments.map((segment, index) =>
        segment.highlighted ? (
          <mark
            key={index}
            className="rounded-xs bg-warn-soft px-0.5 text-warn font-medium"
          >
            {segment.text}
          </mark>
        ) : (
          <React.Fragment key={index}>{segment.text}</React.Fragment>
        ),
      )}
    </p>
  );
}
