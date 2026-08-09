export {};

declare global {
  interface Window {
    kanadeMode: 'browse' | 'session';
    kanadeRoom: string;
  }
}
