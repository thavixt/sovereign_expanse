/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** "build <commit count> · <short hash>" (see vite.config.ts), set at build time. */
declare const __APP_VERSION__: string
/** When the app was built (ISO 8601). */
declare const __BUILD_TIME__: string
