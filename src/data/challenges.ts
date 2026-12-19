import type { Category, Challenge } from '../types';

/**
 * Category weights = the BZDC Jack & Jill judging weights.
 * Source: https://www.brazilianzoukcouncil.com/rules/judge-criteria
 */
export const CATEGORY_WEIGHTS: Record<Category, number> = {
  Technique: 40,
  Timing: 20,
  Teamwork: 20,
  Difficulty: 10,
  Presentation: 10,
};

/** One line per category on what judges look for, shown under the challenge. */
export const CATEGORY_HINTS: Record<Category, string> = {
  Technique: 'Judges look for weight transfer, posture, frame and clean fundamentals.',
  Timing: 'Judges look for dancing on the beat, with the strong counts clear.',
  Teamwork: 'Judges look for continuous connection and adapting to your partner.',
  Difficulty: 'Harder moves only count when they stay controlled.',
  Presentation: 'Judges look for posture, use of the floor and expressiveness.',
};

/** Solo-friendly drills. Check them with your teacher and add your own. */
export const CHALLENGES: Challenge[] = [
  { id: 'tech-basics', category: 'Technique', text: 'One phrase each of base, soltinho, boomerang and abertura, with clean weight transfers' },
  { id: 'tech-wave', category: 'Technique', text: 'A body wave at every phrase change' },
  { id: 'tech-frame', category: 'Technique', text: 'Hold posture and frame for the whole song (film it)' },
  { id: 'tech-finish', category: 'Technique', text: 'Let your ribs, shoulders and head finish after your feet land' },
  { id: 'tech-no-head', category: 'Technique', text: 'No head movements: clean basics, posture and turns only' },
  { id: 'tech-compact', category: 'Technique', text: 'Steps 30% smaller, weight always over your feet' },
  { id: 'time-1-5', category: 'Timing', text: 'Mark counts 1 and 5 clearly for the whole song' },
  { id: 'time-edges', category: 'Timing', text: 'Start with the music and finish on the last beat' },
  { id: 'time-basics', category: 'Timing', text: 'Basics only until every 1 lands on time' },
  { id: 'time-freeze', category: 'Timing', text: 'Freeze clean on every break, restart with the music' },
  { id: 'time-vocals', category: 'Timing', text: 'Dance only to the vocals: let the singing drive every move' },
  { id: 'time-drums', category: 'Timing', text: 'Dance only to the drums: hit the beats, ignore the melody' },
  { id: 'time-melody', category: 'Timing', text: 'Dance only to the melody: flow with it, ignore the drums' },
  { id: 'time-phrase', category: 'Timing', text: 'New phrase, new move: start something new on every 8-count' },
  { id: 'time-find-1', category: 'Timing', text: "Find the 1 first: count the 8s, and start only when you're sure" },
  { id: 'time-chorus', category: 'Timing', text: 'Chorus in slow motion: half speed whenever the chorus comes in' },
  { id: 'time-build', category: 'Timing', text: 'Grow with the build-up: bigger as it builds, smaller after the drop' },
  { id: 'time-accents', category: 'Timing', text: 'Hit every accent with a different body part: head, ribs, hips, arm' },
  { id: 'time-quiet', category: 'Timing', text: 'When instruments go quiet, make your movement smaller' },
  { id: 'team-shadow', category: 'Teamwork', text: 'Shadow dance: wait for an imagined preparation before every move' },
  { id: 'diff-one', category: 'Difficulty', text: 'Add one harder move per song, only if it stays controlled' },
  { id: 'pres-judges', category: 'Presentation', text: 'Face the phone as the judges and use the space' },
  { id: 'pres-energy', category: 'Presentation', text: 'Match your energy to the song: soft, sharp, soft' },
  { id: 'pres-lyric', category: 'Presentation', text: 'Act out a lyric: pick one line of the song and show it' },
];
