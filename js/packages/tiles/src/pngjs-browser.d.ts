declare module 'pngjs/browser.js' {
  import { PNG } from 'pngjs';

  const png: { readonly PNG: typeof PNG };
  export default png;
}
