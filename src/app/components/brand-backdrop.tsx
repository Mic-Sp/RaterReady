/** Paint the shared decorative glow and dot grid beneath the content of an isolated container. */
export function BrandBackdrop({ showDots = true }: { showDots?: boolean }) {
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 [mask-composite:intersect]
    [mask-image:radial-gradient(ellipse_65%_65%_at_50%_45%,black_25%,transparent_72%),linear-gradient(to_right,transparent_3%,black_14%,black_86%,transparent_97%),linear-gradient(to_bottom,transparent_3%,black_14%,black_86%,transparent_97%)]">
    <div className="absolute top-6 left-4 h-72 w-1/2 rounded-full bg-indigo-400/20 blur-3xl dark:bg-indigo-500/15" />
    <div className="absolute top-1/4 right-0 h-2/3 w-1/2 rounded-full bg-sky-300/25 blur-3xl dark:bg-sky-500/10" />
    {showDots && <div className="absolute inset-0 opacity-50 [background-image:radial-gradient(rgb(99_102_241/0.25)_1px,transparent_1px)] [background-size:22px_22px] dark:opacity-35" />}
  </div>;
}
