import { useEffect, useState } from 'preact/hooks';
import { canPlayInBrowser, handleRedirect, isSignedIn, signOut, startLogin } from './spotifyAuth';
import { initWebPlayer, stopWebPlayer } from './webPlayer';

export type SpotifyConnection = {
  connected: boolean;
  /** Signed in before in-app playback existed: reconnect once to allow it. */
  needsReconnect: boolean;
  notice: string | null;
  connect: () => void;
  disconnect: () => void;
  markSignedOut: (message?: string) => void;
  clearNotice: () => void;
};

/** Sign-in state for the UI. Finishes the sign-in when Spotify sends the browser back here. */
export function useSpotify(): SpotifyConnection {
  const [connected, setConnected] = useState(() => isSignedIn());
  const [inBrowser, setInBrowser] = useState(() => canPlayInBrowser());
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    handleRedirect(window.location.href).then((result) => {
      if (!active) return;
      if (result === 'signed-in') {
        setConnected(true);
        setInBrowser(canPlayInBrowser());
      }
      if (result === 'declined') setNotice('Spotify sign-in was cancelled.');
      if (result === 'failed') setNotice('Spotify sign-in failed. Try Connect Spotify again.');
    });
    return () => {
      active = false;
    };
  }, []);

  // Start Spotify's in-app player as soon as the sign-in allows it, so it's ready by Start round.
  useEffect(() => {
    if (connected && inBrowser) void initWebPlayer();
  }, [connected, inBrowser]);

  return {
    connected,
    needsReconnect: connected && !inBrowser,
    notice,
    connect: () => void startLogin(),
    disconnect: () => {
      stopWebPlayer();
      signOut();
      setConnected(false);
      setInBrowser(false);
    },
    markSignedOut: (message) => {
      setConnected(isSignedIn());
      setInBrowser(canPlayInBrowser());
      if (message) setNotice(message);
    },
    clearNotice: () => setNotice(null),
  };
}
