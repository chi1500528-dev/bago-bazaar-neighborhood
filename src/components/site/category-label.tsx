import { Fragment } from "react";

// Prefer separators and Myanmar compound boundaries over splitting the final
// consonant from its syllable. <wbr> keeps the original name intact.
export function BreakableLabel({ name }: { name: string }) {
  return name.split(/(?<=[/၊])|(?=အ)|(?<=\u103A)(?=[က-အ])/u).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}

export function CategoryLabel({ name }: { name: string }) {
  return (
    <span className="line-clamp-2 w-full min-w-0 text-balance leading-[1.5] wrap-break-word [&:lang(my)]:leading-[1.85] [&:lang(my)]:pb-0.5">
      <BreakableLabel name={name} />
    </span>
  );
}
