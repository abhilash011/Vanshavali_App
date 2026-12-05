export const publicUrl = import.meta.env.BASE_URL;
export const logo = `${publicUrl}vanshavali-logo.gif`;
export const staticLogo = `${publicUrl}landing-art/logo-still.webp`;
export const art = (filename: string) => `${publicUrl}landing-art/${filename}.webp`;

export const commitments = [
  { icon: 'lock', label: 'Private by default' },
  { icon: 'invite', label: 'Invite only' },
  { icon: 'shield', label: 'Your data, your control' },
] as const;

// The artwork has a gray checkerboard baked into its pixels. These display
// masks let the cream page show through while keeping the original assets intact.
export function ArtworkMasks() {
  return (
    <svg className="artwork-masks" aria-hidden="true" width="0" height="0">
      <defs>
        <filter id="tree-matte" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix in="SourceGraphic" type="matrix" result="matte" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  11.7 -2.7 -18 0 6.3" />
          <feComposite in="SourceGraphic" in2="matte" operator="in" />
        </filter>
        <filter id="leaf-matte" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix in="SourceGraphic" type="matrix" result="matte" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  16 0 -16 0 -.35" />
          <feComposite in="SourceGraphic" in2="matte" operator="in" />
        </filter>
        <filter id="landscape-matte" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix in="SourceGraphic" type="matrix"
            values="-.38 0 .38 0 1  -.67 0 .67 0 .96  -1.03 0 1.03 0 .86  9 0 -9 0 -.12" />
        </filter>
        <filter id="logo-matte" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix in="SourceGraphic" type="matrix" result="matte" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 -8 0 8" />
          <feComposite in="SourceGraphic" in2="matte" operator="in" />
        </filter>
        <clipPath id="tree-portraits" clipPathUnits="objectBoundingBox">
          <g transform="scale(.000416666667 .000558035714)">
            <path d="M1235 244 C1109 154 996 180 945 269 C887 358 926 477 1004 519 C1080 566 1154 546 1215 520 C1330 570 1429 542 1475 470 C1543 363 1479 257 1405 231 C1350 209 1290 221 1235 244Z" />
            <path d="M575 678 C472 605 362 615 320 710 C259 842 349 967 439 982 C490 992 536 973 589 975 C700 1010 790 976 822 889 C867 774 807 672 738 657 C681 640 630 650 575 678Z" />
            <path d="M1263 685 C1159 600 1047 616 993 704 C949 778 960 892 1034 945 C1110 999 1184 985 1258 965 C1345 1009 1459 975 1498 907 C1550 824 1526 712 1466 675 C1410 643 1342 656 1263 685Z" />
            <path d="M1953 668 C1870 596 1767 621 1721 712 C1659 821 1708 930 1774 962 C1832 997 1881 979 1949 974 C2040 1002 2130 987 2168 914 C2223 805 2169 705 2115 673 C2075 650 2002 651 1953 668Z" />
            <circle cx="666" cy="1271" r="125" />
            <circle cx="967" cy="1269" r="125" />
            <circle cx="1558" cy="1270" r="125" />
            <circle cx="1860" cy="1271" r="125" />
          </g>
        </clipPath>
      </defs>
    </svg>
  );
}
