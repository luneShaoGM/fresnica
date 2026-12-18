import type { BridgeResponse, DappNotificationResponse } from './freighterSession';

// Platform owns WebView machinery; the Feature owns browsing/permission policy.
export type DappBrowserNavigation = Readonly<{
  url: string;
  title?: string;
  canGoBack: boolean;
  canGoForward: boolean;
  // Native confirmation of a committed, same-document toolbar history move.
  sameDocumentHistory?: true;
}>;

export type DappMessageReplyTarget = Readonly<{ replyId: string; expiresAt?: number }>;

// A decorative hint, never a website identity or authorization signal.
export type DappPageAppearance =
  | 'light'
  | 'dark'
  | 'default'
  | Readonly<{ solidBackground: `#${string}` }>;

export type DappBrowserSurfaceProps = Readonly<{
  url: string;
  nonce: string;
  shouldLoad: (url: string) => boolean;
  onMessage: (
    data: string,
    messageUrl: string,
    replyId?: string,
    replyExpiresAt?: number,
    firstCommittedDocumentUrl?: string,
  ) => void;
  onReplyExpired?: (replyId: string, origin: string) => void;
  onNavigation: (navigation: DappBrowserNavigation) => void;
  onPageAppearance?: (appearance: DappPageAppearance, origin: string) => void;
  onDocumentStart: (url: string) => void;
  onUnavailable?: () => void;
}>;

export type DappBrowserSurfaceHandle = Readonly<{
  reply: (response: BridgeResponse | DappNotificationResponse, target?: DappMessageReplyTarget) => void;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
}>;
