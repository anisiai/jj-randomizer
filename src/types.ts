/** One track in songs.json. Written by `npm run spotify:sync`. */
export type Song = {
  id: string; // Spotify track ID
  title: string;
  artist: string; // multiple artists joined with ", "
  durationSec: number;
  spotifyUrl: string; // https://open.spotify.com/track/...
  sample?: boolean; // placeholder shipped with the repo: Spotify can't play it
};

/** The five BZDC Jack & Jill judging criteria. */
export type Category = 'Technique' | 'Timing' | 'Teamwork' | 'Difficulty' | 'Presentation';

export type Challenge = {
  id: string;
  category: Category;
  text: string;
};
