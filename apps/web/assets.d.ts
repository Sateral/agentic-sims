/** The player bundles its fonts; importing one gives its address. */
declare module "*.woff2" {
  const url: string;
  export default url;
}
