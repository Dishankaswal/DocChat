import { configure } from '@testing-library/dom';

// Async queries (findBy*/waitFor) default to a 1s timeout. Under
// parallel workers on a loaded machine, real-timer crossfades and
// lazy workspace renders can legitimately take longer than that to
// settle, which made pageTransition/finalRefinement fail
// intermittently in full-suite runs while passing in isolation.
// Waiting longer for the same condition does not weaken any
// assertion; it only stops CPU starvation looking like a failure.
configure({ asyncUtilTimeout: 5000 });
