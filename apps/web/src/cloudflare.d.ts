/** The bindings this Worker uses, from cloudflare.config.ts. */
declare module 'cloudflare:workers' {
  export const env: {
    /** The files in public/, served the way static assets are. */
    ASSETS: { fetch(request: Request): Promise<Response> };
  };
}
