// Stand-ins for `vite/client`, used only to type-check without installing Vite.
declare module '*?worker&inline' {
  const workerConstructor: { new (options?: { name?: string }): Worker };
  export default workerConstructor;
}
declare module '*.woff' {
  const url: string;
  export default url;
}
declare module '*.css' {}
