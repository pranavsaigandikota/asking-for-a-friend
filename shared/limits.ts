/** Every number a person might want to change, in one place. */
export const QUESTION_MIN_WORDS = 6;
/** Long enough for two minutes of venting posted as is. */
export const QUESTION_MAX = 1800;
export const TITLE_MAX = 80;
export const ANSWER_MIN_WORDS = 4;
export const ANSWER_MAX = 600;

/** Per browser each day. */
export const QUESTIONS_PER_BROWSER = 20;
export const ANSWERS_PER_BROWSER = 40;
export const SEARCHES_PER_BROWSER = 60;
export const VOTES_PER_BROWSER = 100;
export const REPORTS_PER_BROWSER = 15;
export const VOICE_PER_BROWSER = 15;
export const VENTS_PER_BROWSER = 6;
export const READS_PER_BROWSER = 60;
/** One internet connection gets this many browsers' worth, because a dorm or a school can share one. */
export const BROWSERS_PER_CONNECTION = 8;
/**
 * For the whole app. The free AI gives 10,000 units a day. A question uses about 60, most of it for writing the
 * disguises, and an answer 8, so it can run out before these do. Then the app says so.
 */
export const QUESTIONS_PER_DAY = 300;
export const ANSWERS_PER_DAY = 600;
/** Turning a vent into a post. Three small jobs, about 15 units together. */
export const VENTS_PER_DAY = 100;
export const SEARCHES_PER_DAY = 3000;
export const AI_JOBS_PER_MINUTE = 60;
export const SEARCHES_PER_MINUTE = 120;
/** A free AssemblyAI account opens 5 a minute. One minute of talking costs about half a cent of its $50 credit. */
export const VOICE_PER_MINUTE = 5;
export const VOICE_PER_DAY = 200;
/** Reading out loud. A free account takes 50 a minute. An answer costs about half a cent of the same credit. After these the phone's own voice does it. */
export const READS_PER_MINUTE = 40;
export const READS_PER_DAY = 600;
/** Server error reports to Sentry. If the AI is down all day, this keeps it from filling the free account. */
export const TROUBLES_PER_HOUR = 3;
export const VOICE_SECONDS = 60;
export const VENT_SECONDS = 120;

/** How long the page offers Undo. A new post waits a little longer than that before anyone can see it. */
export const UNDO_SECONDS = 10;
export const HOLD_MS = (UNDO_SECONDS + 2) * 1000;
/** How often one question can be changed by hand and checked again. */
export const EDITS_PER_QUESTION = 5;
/** How often someone can ask the AI to reword one question. */
export const REWORDS_PER_QUESTION = 2;

/** What someone typed is deleted after 23 hours, so always within a day. Posting deletes it sooner. */
export const KEEP_DRAFT_MS = 23 * 60 * 60 * 1000;

export const REPORTS_TO_HIDE = 3;
/** Upvotes minus downvotes a mature post needs before it's on the main page. */
export const POPULAR_SCORE = 5;
/** A summary needs a few answers to be a summary. */
export const ANSWERS_FOR_SUMMARY = 3;
/** A summary is made from at most this many of the best answers. */
export const ANSWERS_IN_SUMMARY = 20;
export const EMBEDDING_SIZE = 768;
