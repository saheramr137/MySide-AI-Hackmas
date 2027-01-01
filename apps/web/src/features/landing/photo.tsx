const files = import.meta.glob<string>("./photos/*.{avif,webp}", {
  eager: true,
  query: "?url",
  import: "default",
});

/** The address of one picture, such as "desk-900". */
export function picture(name: string): string {
  const url = files[`./photos/${name}.webp`] ?? files[`./photos/${name}.avif`];
  if (!url) throw new Error(`There is no picture ${name}`);
  return url;
}

interface PhotoProps {
  name: string;
  /** The larger of its two widths. The smaller one is 900. */
  width: number;
  height: number;
  /** Which part stays in sight when the frame has another shape. */
  focus?: string;
  sizes?: string;
  className?: string;
}

/** A photograph that sets the scene. What matters is said beside it in words, so it has no text of its own. */
export function Photo({ name, width, height, focus, sizes = "100vw", className }: PhotoProps) {
  return (
    <img
      src={picture(`${name}-900`)}
      srcSet={`${picture(`${name}-900`)} 900w, ${picture(`${name}-${String(width)}`)} ${String(width)}w`}
      sizes={sizes}
      width={width}
      height={height}
      alt=""
      loading="lazy"
      decoding="async"
      className={className}
      style={focus ? { objectPosition: focus } : undefined}
    />
  );
}
