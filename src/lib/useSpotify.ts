import { useEffect, useState } from 'preact/hooks';
import { handleRedirect, isSignedIn, signOut, startLogin } from './spotifyAuth';

export type SpotifyConnection = {
  connected: boolean;
  notice: string | null;
  connect: () => void;
  disconnect: () => void;
  markSignedOut: (message?: string) => void;
  clearNotice: () => void;
};

/** Sign-in state for the UI. Finishes the sign-in when Spotify sends the browser back here. */
export function useSpotify(): SpotifyConnection {
  const [connected, setConnected] = useState(() => isSignedIn());
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    handleRedirect(window.location.href).then((result) => {
      if (!active) return;
      if (result === 'signed-in') setConnected(true);
      if (result === 'declined') setNotice('Spotify sign-in was cancelled.');
      if (result === 'failed') setNotice('Spotify sign-in failed. Try Connect Spotify again.');
    });
    return () => {
      active = false;
    };
  }, []);

  return {
    connected,
    notice,
    connect: () => void startLogin(),
    disconnect: () => {
      signOut();
      setConnected(false);
    },
    markSignedOut: (message) => {
      setConnected(isSignedIn());
      if (message) setNotice(message);
    },
    clearNotice: () => setNotice(null),
  };
}
