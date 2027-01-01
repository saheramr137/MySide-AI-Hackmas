import { useId, type SVGProps } from "react";
import markLeft from "@/assets/brand/mark-left.png";
import markRight from "@/assets/brand/mark-right.png";

/*
 * The official brand, in the measures of its artwork: MySide-Icon.png and MySide-Logo.png. The lettering is that of
 * the logo as outlines, so that it stays sharp at every size and can stand on a dark ground.
 */

/** The mark. Only ever at a restrained size, beside the name or in its place. It never moves. */
export function BrandMark(props: SVGProps<SVGSVGElement>) {
  const id = useId();
  return (
    <svg viewBox="307 219 632 788" aria-hidden {...props}>
      <clipPath id={`${id}-left`}>
        <path d="M615 399a304 304 0 0 0 0 608Z" />
      </clipPath>
      <clipPath id={`${id}-right`}>
        <path d="M635 219.5a304 304 0 0 1 0 608Z" />
      </clipPath>
      <g clipPath={`url(#${id}-left)`}>
        <image
          href={markLeft}
          x={311}
          y={399}
          width={304}
          height={608}
          preserveAspectRatio="none"
        />
      </g>
      <g clipPath={`url(#${id}-right)`}>
        <image
          href={markRight}
          x={635}
          y={219.5}
          width={304}
          height={608}
          preserveAspectRatio="none"
        />
      </g>
      <circle cx={473} cy={312.5} r={58.7} className="brand-point" />
    </svg>
  );
}

const NAME =
  "M326.4 55.6L293 55.6L263.9 142.5L234.5 55.6L196.1 55.6L196.1 2.2L142.7 2.2L98 127.1L53.6 2.3L0 2.3L0 183.3L36.4 183.3L36.4 50.4L82.5 183.3L111.5 183.3L159.5 48.8L159.5 183.3L196.2 183.3L196.2 56.2L245.8 182.9C241.4 194.6 241.9 197.5 231.5 204.5L210.5 204.5L210.5 233.7L235.6 233.7C256.4 233.7 267.8 221.1 274.7 203L327.5 65C334.9 89.4 350.7 97.8 374.4 104.3C391.2 108.8 428.7 112.3 428.7 133.5C428.7 149.3 408.7 154.7 395.8 154.7C372.3 154.7 363.9 145.2 359.2 124.2L323.3 124.2C325.3 168 354.2 186.5 395.8 186.5C431.6 186.5 466.2 169.8 466.2 129.7C466.2 63.4 365 88.8 365 51.5C365 37.6 381.3 31.6 393.3 31.6C412.9 31.6 422.6 39.7 426.3 58.2L461.7 58.2C460.8 17.8 430.9 0 393.3 0C377.1 0 360.5 4.2 347.1 13.7C331.5 24.7 328 37.7 326.4 55.6ZM605 2.4L605 70.7C594.6 58.1 585.8 52.5 568.7 52.5C533.5 52.5 514.1 86.4 514.1 118.4C514.1 152.5 532.2 186 570 186C587.6 186 596.3 178.5 606.6 165.9L606.6 183.3L641.9 183.3L641.9 2.4L605 2.4ZM469.5 21.2C469.5 33.1 479.1 40.6 490.5 40.6C500.8 40.6 510.3 32.1 510.3 21.2C510.3 10.6 500.8 2.3 490.5 2.3C479.3 2.3 469.5 9.5 469.5 21.2ZM773.5 142.8L739.8 142.8C733.4 153.6 727.2 158.7 713.8 158.7C693.7 158.7 685.6 146.1 683.3 128L774.5 128C774.6 107.9 772.7 89.8 759.3 73.7C747.2 59.2 730 52.3 711.3 52.3C672.9 52.3 647.6 82.2 647.6 119.7C647.6 157.7 675.1 186.1 713.8 186.1C744.2 186.1 764.1 171.1 773.5 142.8ZM472.6 55.5L472.6 183.3L508.2 183.3L508.2 55.5L472.6 55.5ZM739.5 105.1L683.4 105.1C687.7 89.5 694.8 80 712.6 80C728.6 80 736.7 90.6 739.5 105.1ZM578.8 82.1C599.9 82.1 608.1 101.3 608.1 119.7C608.1 137.5 598.8 156.2 578.8 156.2C559.1 156.2 550.7 136.7 550.7 119.7C550.7 102.3 558.5 82.1 578.8 82.1Z";
const AI =
  "M879.5 2.1L810.5 183.5L832.2 183.5L851.3 132.2L931.4 132.2L950.6 183.5L972.4 183.5C970.7 178.9 968.8 173 967.2 168.7L902.8 2.1L879.5 2.1ZM978.3 2.2L978.3 183.5L1000 183.5L1000 2.2L978.3 2.2ZM891.1 23.7L924.7 113.2L858.4 113.2L891.1 23.7Z";

/** Where the letters stand. Only the "y" reaches below it. */
export const BASELINE = 183.4;

/** The name. `className` colours it: the letters take the colour of the text, "AI" that of the brand. */
export function Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 1000 233.7" aria-hidden fillRule="evenodd" {...props}>
      <path d={NAME} className="wordmark-name" />
      <path d={AI} className="wordmark-ai" />
    </svg>
  );
}
