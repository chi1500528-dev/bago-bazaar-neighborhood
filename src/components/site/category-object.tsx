import type { ReactNode } from "react";

// Original vector miniatures in a 100-unit viewBox. The shared paint ramps
// give every material the same upper-left light without bitmaps or filters.
const ramps = {
  gold: ["#fff49c", "#ffbc26", "#de7109"],
  mint: ["#a9edbb", "#38aa7d", "#12624e"],
  leaf: ["#e0fa81", "#83c93b", "#36863f"],
  rose: ["#ffb6a9", "#f05164", "#a6194b"],
  coral: ["#ffd6a2", "#ff8c44", "#d94b21"],
  blue: ["#b3eeff", "#54a4eb", "#37529c"],
  ink: ["#768994", "#354459", "#101d30"],
  ivory: ["#ffffff", "#fff2d8", "#d79c61"],
  caramel: ["#ffe09a", "#d78b42", "#834326"],
  violet: ["#e6ceff", "#a282ed", "#55309d"],
};
export function ObjectPaints() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        {Object.entries(ramps).map(([name, [light, mid, deep]]) => (
          <linearGradient id={"bm-object-" + name} key={name} x1="0" y1="0" x2=".82" y2="1">
            <stop stopColor={light} />
            <stop offset=".46" stopColor={mid} />
            <stop offset="1" stopColor={deep} />
          </linearGradient>
        ))}
      </defs>
    </svg>
  );
}

type Paint = keyof typeof ramps | `#${string}`;
const color = (c: Paint) => (c.startsWith("#") ? c : "url(#bm-object-" + c + ")");
const shape = (c: Paint, d: string) => <path d={d} fill={color(c)} />;
const oval = (c: Paint, x: number, y: number, w: number, h = w) => (
  <ellipse cx={x} cy={y} rx={w} ry={h} fill={color(c)} />
);
const box = (c: Paint, x: number, y: number, w: number, h: number, r = 3) => (
  <rect x={x} y={y} width={w} height={h} rx={r} fill={color(c)} />
);
const line = (c: Paint, width: number, d: string) => (
  <path
    d={d}
    stroke={color(c)}
    strokeWidth={width}
    fill="none"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);
const sheen = "#ffffffa8";
const cocoa = "#522d27";
const stem = "#17644c";
const steel = "#233448";
const porcelain = "#fff9e7";
const paw = (
  <>
    {oval(porcelain, 50, 64, 10, 7)}
    {oval(porcelain, 40, 55, 3)}
    {oval(porcelain, 49, 52, 3)}
    {oval(porcelain, 58, 55, 3)}
  </>
);
const handle = line(steel, 5, "M38 31V20Q38 15 44 15H56Q62 15 62 20V31");

// Keys bind artwork only. Ordering, visibility, names and destinations come from categoriesQuery.
const art: Record<string, ReactNode> = {
  food: (
    <>
      {line(cocoa, 4, "M50 52L76 15M55 55L87 25")}
      {oval("caramel", 50, 49, 36, 13)}
      {oval("gold", 50, 48, 32, 10)}
      {line("#fff2b1", 3, "M23 48q5 -10 10 0t10 0t10 0t10 0t10 0")}
      {oval(porcelain, 41, 42, 12, 10)}
      {oval("coral", 41, 42, 6)}
      {shape("leaf", "M30 49Q10 44 19 29Q37 26 30 49M59 49Q51 28 67 34L68 45Z")}
      {box("mint", 35, 73, 30, 8)}
      {shape("mint", "M14 49Q50 67 86 49Q81 80 50 79Q19 80 14 49")}
      {line(sheen, 4, "M24 59Q28 67 36 70")}
      <g className="rise">{line("#a27245", 3, "M32 29q-5 -5 1 -11M48 27q-6 -6 2 -14")}</g>
    </>
  ),
  groceries: (
    <>
      {line(stem, 6, "M30 48Q50 -10 70 48")}
      {oval("rose", 31, 41, 13)}
      {shape("mint", "M31 31Q16 29 23 21Q34 19 31 31")}
      {shape("leaf", "M44 47Q28 16 45 22Q58 13 56 41Q64 21 70 29L57 52")}
      {oval("coral", 68, 41, 11, 14)}
      {shape("gold", "M14 43H86L76 76Q74 81 68 81H32Q26 81 24 76Z")}
      {box("gold", 10, 40, 80, 10, 5)}
      {line("#af600c", 4, "M32 56l3 15M49 56v15M66 56l-3 15")}
      {line(sheen, 2, "M16 43H79")}
    </>
  ),
  fashion: (
    <>
      {shape(
        "gold",
        "M37 15Q50 25 63 15L76 21L91 44L76 53L70 43V82Q49 86 30 82V43L24 53L9 44L24 21Z",
      )}
      {shape("#d47815", "M37 15Q50 21 63 15Q62 29 50 29Q38 28 37 15")}
      {line(sheen, 3, "M27 24L16 42M36 44V74")}
      {shape("ivory", "M51 43H65V54L58 58L51 54Z")}
      {line("#dd8d1a", 2, "M32 77Q50 80 68 77")}
    </>
  ),
  beauty: (
    <g transform="rotate(14 50 50)">
      <g className="rise">
        {shape("rose", "M39 51V20Q39 6 49 13L60 24V51Z")}
        {oval("#ff9eab", 50, 19, 11, 4)}
        {line(sheen, 3, "M43 26V42")}
      </g>
      {box("gold", 35, 39, 30, 26, 4)}
      {box("ink", 31, 55, 38, 33, 6)}
      {box("gold", 30, 55, 40, 7, 2)}
      {line(sheen, 3, "M39 64V81M40 44V52")}
    </g>
  ),
  electronics: (
    <>
      {line("ink", 11, "M18 60V47a32 32 0 0 1 64 0V60")}
      {line("#9bcfed", 3, "M17 50Q15 17 49 14")}
      {box("blue", 11, 46, 22, 32, 10)}
      {box("ink", 24, 44, 13, 37, 6)}
      {box("blue", 67, 46, 22, 32, 10)}
      {box("ink", 63, 44, 13, 37, 6)}
      {line(sheen, 3, "M16 60V55M72 51V67")}
    </>
  ),
  phones: (
    <g transform="rotate(10 50 50)">
      {box("ink", 26, 9, 48, 82, 9)}
      {box("blue", 30, 13, 40, 73, 6)}
      {shape("violet", "M30 66Q56 72 70 29V80Q70 86 64 86H36Q30 86 30 80Z")}
      {shape("rose", "M30 81Q55 54 70 59V80Q70 86 64 86H36Q30 86 30 81")}
      {box(steel, 41, 13, 18, 5, 3)}
      {line(sheen, 3, "M35 23V44M44 81H56")}
    </g>
  ),
  home: (
    <>
      {oval("caramel", 50, 82, 23, 6)}
      {box("gold", 45, 40, 10, 42)}
      {line(cocoa, 2, "M67 50V64")}
      {oval("gold", 67, 67, 4)}
      {shape("mint", "M32 15H68L83 53H17Z")}
      {oval("ivory", 50, 53, 33, 6)}
      {oval("gold", 50, 54, 10, 6)}
      {line(sheen, 4, "M36 22L28 44")}
    </>
  ),
  kitchen: (
    <>
      {line(steel, 7, "M26 45H10Q10 58 24 59M74 45H90Q90 58 76 59")}
      {box("coral", 20, 38, 60, 41, 12)}
      {line(sheen, 4, "M27 48V65Q28 71 33 71")}
      <g className="lid">
        {box("ink", 41, 17, 18, 12, 5)}
        {shape("coral", "M20 36Q50 8 80 36Z")}
        {box("ink", 15, 34, 70, 7, 4)}
        {line(sheen, 2, "M29 32L40 27")}
      </g>
    </>
  ),
  health: (
    <>
      {handle}
      {box("mint", 15, 28, 70, 52, 11)}
      {line(sheen, 3, "M21 50V40Q21 34 29 34H56")}
      <g className="pulse">
        {box(porcelain, 44, 37, 12, 34)}
        {box(porcelain, 33, 48, 34, 12)}
      </g>
    </>
  ),
  baby: (
    <>
      {oval("caramel", 50, 63, 23, 23)}
      {oval("ivory", 50, 66, 13, 15)}
      {oval("caramel", 26, 58, 9, 13)}
      <g className="wave">
        {oval("caramel", 76, 49, 10, 15)}
        {oval("ivory", 76, 46, 6, 8)}
      </g>
      {oval("caramel", 29, 76, 12)}
      {oval("caramel", 71, 76, 12)}
      {oval("ivory", 29, 77, 7)}
      {oval("ivory", 71, 77, 7)}
      {oval("caramel", 28, 23, 12)}
      {oval("caramel", 72, 23, 12)}
      {oval("#ab5728", 28, 23, 6)}
      {oval("#ab5728", 72, 23, 6)}
      {oval("caramel", 50, 34, 26, 23)}
      {oval(cocoa, 40, 31, 3)}
      {oval(cocoa, 60, 31, 3)}
      {oval("ivory", 50, 42, 13, 10)}
      {oval(cocoa, 50, 39, 5, 4)}
      {line(cocoa, 2, "M46 45Q50 50 54 45")}
    </>
  ),
  stationery: (
    <g transform="rotate(36 50 50)">
      {box("rose", 38, 7, 24, 17, 5)}
      {box("gold", 38, 23, 24, 50, 0)}
      {box("ink", 36, 19, 28, 9, 2)}
      {line(sheen, 4, "M44 31V69")}
      {shape("ivory", "M38 73H62L50 94Z")}
      {shape(steel, "M45 85H55L50 94Z")}
    </g>
  ),
  other: (
    <>
      {shape("gold", "M16 32L50 15L84 32V69L50 86L16 69Z")}
      {shape("ivory", "M16 32L50 15L84 32L50 50Z")}
      {shape("#b8621770", "M50 50L84 32V69L50 86Z")}
      {shape("mint", "M29 25L38 21L73 38V55L64 60V43Z")}
      {line(porcelain, 4, "M24 61L39 69")}
    </>
  ),
  "pc-accessories-5cd73c9f": (
    <>
      {box("ink", 14, 18, 72, 54, 6)}
      {box("blue", 19, 23, 62, 43)}
      {shape("mint", "M19 56L34 37L53 57L68 41L81 57V66H19Z")}
      {oval("gold", 59, 34, 7)}
      {shape("ink", "M14 69H86L94 78Q93 82 86 82H14Q7 82 6 78Z")}
      {box("#c0d8e9", 40, 73, 20, 4)}
    </>
  ),
  "bakery-desserts-0632c171": (
    <>
      {shape("violet", "M22 51H78L69 84H31Z")}
      {line(sheen, 3, "M33 60L37 79M46 60L47 79M61 60L59 79")}
      {box("rose", 17, 41, 66, 17, 9)}
      {box("ivory", 22, 30, 56, 17, 9)}
      {oval("ivory", 50, 29, 18, 12)}
      <g className="rise">
        {line(stem, 3, "M50 18Q48 9 59 8")}
        {oval("rose", 50, 19, 9)}
        {oval(sheen, 47, 16, 3)}
      </g>
      {line("#fff7de", 3, "M25 47L30 50M46 49L50 46M65 47L69 50")}
    </>
  ),
  "sports-outdoors-ef94a5ec": (
    <g className="roll">
      {oval("coral", 50, 50, 35)}
      {line("#803f29", 3, "M15 50H85M50 15V85M26 25Q53 50 26 75M74 25Q47 50 74 75")}
      {oval(sheen, 39, 31, 5, 7)}
    </g>
  ),
  "tools-hardware-19a6430a": (
    <>
      {shape(
        "ink",
        "M74 12Q44 8 46 40L15 68Q5 82 23 88Q30 89 35 82L61 53Q91 54 87 25L72 39L60 35L57 27Z",
      )}
      {line("#bacfdc", 4, "M27 70L54 44M51 30Q51 20 61 17")}
      {oval(porcelain, 24, 77, 5)}
    </>
  ),
  "automotive-motorcycle-838c5241": (
    <>
      {shape("coral", "M11 50L23 46L34 26H66L80 46Q93 47 93 61V70H8V58Z")}
      {shape("blue", "M30 46L37 30H48V46ZM53 30H64L73 46H53Z")}
      {box(porcelain, 78, 53, 13, 7)}
      {box("rose", 9, 53, 10, 7)}
      {oval("ink", 27, 69, 13)}
      {oval("ink", 73, 69, 13)}
      {oval("ivory", 27, 69, 6)}
      {oval("ivory", 73, 69, 6)}
      {line(sheen, 3, "M35 51H67")}
    </>
  ),
  "pet-supplies-15cc4563": (
    <>
      <g className="rise">
        {line("#dfa767", 10, "M32 36L65 25")}
        {oval("ivory", 28, 31, 8)}
        {oval("ivory", 33, 43, 8)}
        {oval("ivory", 64, 19, 8)}
        {oval("ivory", 69, 31, 8)}
      </g>
      {shape("blue", "M24 43H76L86 76H14Z")}
      {box("ink", 11, 74, 78, 7, 3)}
      {paw}
    </>
  ),
  "jewelry-watches-fb5e70af": (
    <>
      {box("mint", 34, 6, 32, 88, 8)}
      {box("gold", 77, 44, 9, 13)}
      {oval("gold", 50, 50, 31)}
      {oval("ivory", 50, 50, 24)}
      {line(cocoa, 4, "M50 50L38 42")}
      <g className="clock">{line(steel, 3, "M50 50L61 34")}</g>
      {oval("coral", 50, 50, 4)}
    </>
  ),
  "gifts-flowers-0450e6a4": (
    <>
      {box("rose", 20, 40, 60, 42, 6)}
      {box("gold", 44, 43, 12, 39, 1)}
      <g className="lid">
        {line("#e69713", 6, "M50 33Q19 30 31 17Q42 9 50 33Q81 30 69 17Q58 9 50 33")}
        {box("rose", 14, 31, 72, 16, 5)}
        {box("gold", 43, 31, 14, 16, 1)}
        {line(sheen, 2, "M20 35H39")}
      </g>
    </>
  ),
  "agriculture-gardening-f6c75b81": (
    <>
      <g className="sprout">
        {line(stem, 5, "M50 58V32")}
        {shape("leaf", "M50 40Q49 9 82 14Q81 45 50 40")}
        {shape("mint", "M49 46Q14 48 16 21Q48 19 49 46")}
        {line(sheen, 2, "M48 46L29 31M53 37L69 23")}
      </g>
      {shape("coral", "M25 53H75L68 83H32Z")}
      {box("caramel", 20, 49, 60, 11, 4)}
      {line(sheen, 3, "M35 64L38 77")}
    </>
  ),
  "solar-power-solutions-b7986073": (
    <>
      <g className="pulse">
        {oval("gold", 67, 26, 15)}
        {line("#e7a70c", 3, "M42 26H46M49 10L52 13M83 12L86 9M87 26H92")}
      </g>
      {box("ink", 44, 60, 12, 22)}
      {box("ink", 29, 79, 42, 6)}
      {shape("blue", "M25 32H75L89 70H11Z")}
      {line("#e2faff", 2, "M21 44H79M16 57H84M38 32L33 70M50 32V70M62 32L67 70")}
      {line(steel, 3, "M25 32H75L89 70H11Z")}
    </>
  ),
  "furniture-320953fb": (
    <>
      {box("caramel", 23, 66, 9, 18)}
      {box("caramel", 68, 66, 9, 18)}
      {box("mint", 19, 17, 62, 52, 16)}
      {oval(stem, 39, 34, 3)}
      {oval(stem, 61, 34, 3)}
      {box("mint", 13, 56, 74, 18, 7)}
      {box("leaf", 24, 49, 52, 14, 6)}
      {box("mint", 10, 40, 18, 31, 8)}
      {box("mint", 72, 40, 18, 31, 8)}
      {line(sheen, 3, "M16 56V48M79 56V48")}
    </>
  ),
  "bags-luggage-6e224d65": (
    <>
      {handle}
      {oval(steel, 34, 82, 6)}
      {oval(steel, 66, 82, 6)}
      {box("violet", 21, 25, 58, 54, 9)}
      {box("gold", 30, 25, 6, 54, 2)}
      {box("gold", 64, 25, 6, 54, 2)}
      {box("ink", 43, 47, 14, 10)}
      {line(sheen, 3, "M42 32H58")}
    </>
  ),
  "toys-games-e896ab67": (
    <g className="roll">
      {shape("rose", "M17 32L47 12L83 25L85 65L54 86L18 72Z")}
      {shape("coral", "M17 32L47 12L83 25L53 45Z")}
      {shape("#8c114a73", "M53 45L83 25L85 65L54 86Z")}
      {oval(porcelain, 50, 28, 7, 4)}
      {oval(porcelain, 28, 45, 4)}
      {oval(porcelain, 43, 69, 4)}
      {oval(porcelain, 64, 46, 4)}
      {oval(porcelain, 70, 55, 4)}
      {oval(porcelain, 76, 64, 4)}
    </g>
  ),
  "household-cleaning-ec041f53": (
    <>
      {shape("mint", "M33 14H73V26H55V39H34L43 25H33Z")}
      {line(stem, 5, "M55 25L66 37")}
      {shape("blue", "M34 35H54Q54 47 68 53Q74 58 71 84H23Q19 53 34 35")}
      {box("ivory", 28, 55, 38, 19, 7)}
      {oval("mint", 47, 64, 7)}
      <g className="rise">
        {oval("blue", 23, 18, 6)}
        {oval("blue", 14, 29, 4)}
      </g>
    </>
  ),
  "musical-instruments-7e02581b": (
    <g transform="rotate(34 50 50)">
      {box("caramel", 45, 11, 10, 51)}
      {box("ink", 42, 4, 16, 19, 4)}
      {shape("gold", "M33 61C14 93 86 93 67 61C85 32 15 32 33 61")}
      {oval(cocoa, 50, 55, 10)}
      {box("caramel", 39, 70, 22, 5)}
      {line(porcelain, 1.5, "M48 17V72M52 17V72")}
    </g>
  ),
  "religious-traditional-supplies-9dc45497": (
    <>
      {oval("gold", 50, 77, 35, 7)}
      {box("gold", 21, 67, 58, 10, 4)}
      {box("ivory", 35, 40, 30, 29, 5)}
      {line(cocoa, 3, "M50 46V34")}
      <g className="sprout">
        {shape("coral", "M50 40Q26 37 52 8Q77 36 50 40")}
        {shape("gold", "M50 40Q39 38 50 23Q61 38 50 40")}
      </g>
      {shape("rose", "M50 72Q23 72 20 49Q46 50 50 72M50 72Q77 72 80 49Q54 50 50 72")}
      {shape("rose", "M50 73Q30 66 50 43Q70 66 50 73")}
    </>
  ),
  "building-materials-5dde7c7b": (
    <>
      {box("caramel", 12, 55, 36, 22, 2)}
      {box("coral", 51, 55, 36, 22, 2)}
      <g className="rise">
        {box("coral", 26, 31, 48, 22, 2)}
        {shape("ivory", "M26 31L37 21H84L74 31Z")}
        {shape("caramel", "M74 31L84 21V42L74 53Z")}
        {oval(cocoa, 42, 26, 5, 2)}
        {oval(cocoa, 56, 26, 5, 2)}
        {oval(cocoa, 70, 26, 5, 2)}
      </g>
    </>
  ),
};
export function CategoryObject({ slug, children }: { slug: string; children?: ReactNode }) {
  const object = Object.hasOwn(art, slug) ? art[slug] : null;
  if (!object) return children;
  return (
    <svg className="category-object" viewBox="0 0 100 100" aria-hidden="true">
      <ellipse cx="50" cy="84" rx="26" ry="4" fill="#34502320" />
      <g className="miniature">{object}</g>
    </svg>
  );
}
