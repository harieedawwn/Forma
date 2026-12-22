declare module 'rtf.js/dist/*'
declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' { export * from 'pdfjs-dist' }
declare module 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url' { const u: string; export default u }
declare const __VERSION__: string
