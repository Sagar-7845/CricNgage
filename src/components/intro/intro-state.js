// Whether the opening shot has played this session. Kept apart from Intro.jsx so the intro's
// artwork is only downloaded when it actually plays.
export const INTRO_KEY = 'cricngage.intro-seen';

export const introSeen = () => {
  try {
    return sessionStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return true;
  }
};

export const markIntroSeen = () => {
  try {
    sessionStorage.setItem(INTRO_KEY, '1');
  } catch {
    // no session storage: the intro may play again, which is harmless
  }
};
