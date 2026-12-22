// Lets each test's background replay checks and rank announcements finish before the next test
// empties the tables, or the two can deadlock
// Also stops made-up replays being judged into ranked scores, which replayCheck.test.ts turns back on
import { drainReplayChecks, setRankedJudging } from "../src/score/replayCheck";
import { drainAnnouncements } from "../src/ranking/ranking";

beforeEach(() => setRankedJudging(false));
afterEach(() => Promise.all([drainReplayChecks(), drainAnnouncements()]));
