interface RaterReadyMarkProps {
  className?: string;
}

/** Render the layered RaterReady mark beside a visible brand name. */
export function RaterReadyMark({
  className = "h-9 w-9 shrink-0 text-[#2b2a8c] dark:text-indigo-400",
}: RaterReadyMarkProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Back depth layer (offset up and to the right) */}
      <g transform="translate(4.5, -3.5)" fillOpacity="0.28">
        <path
          d="M8 6H25.5C35 6 40.5 11.5 40.5 19.5C40.5 26 36.5 30.5 30 32L41.5 42H33.5L22.5 32.5H18.5V26.5H25C31 26.5 34 23.8 34 19.5C34 15.2 31 12.5 25 12.5H14.5L8 6Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8 13.5L14.5 20V27.5L29 42H8V13.5ZM13 31.5V37.5H19L13 31.5Z"
          fill="currentColor"
        />
      </g>

      {/* Primary foreground mark (offset down and to the left) */}
      <g transform="translate(-2, 2.5)">
        <path
          d="M8 6H25.5C35 6 40.5 11.5 40.5 19.5C40.5 26 36.5 30.5 30 32L41.5 42H33.5L22.5 32.5H18.5V26.5H25C31 26.5 34 23.8 34 19.5C34 15.2 31 12.5 25 12.5H14.5L8 6Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8 13.5L14.5 20V27.5L29 42H8V13.5ZM13 31.5V37.5H19L13 31.5Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}
