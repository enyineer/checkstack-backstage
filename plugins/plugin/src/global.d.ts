// CSS module declarations for the Backstage CLI's bundler and the repo's
// typecheck. The widget renderer styles its primitives with CSS modules that
// reference BUI design tokens, so every class name resolves to a string.

declare module '*.module.css' {
  const classes: { readonly [key: string]: string };
  export default classes;
}

declare module '*.css' {
  const content: string;
  export default content;
}
