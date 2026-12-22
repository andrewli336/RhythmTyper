// Lets the current screen refuse to be left, by the in-app Back button or the browser's buttons
// The browser's Back can't be cancelled, so the navigation stack undoes it instead (handlePopState)

// true if the current screen can be left right now
type LeaveGuard = () => boolean;

let canLeave: LeaveGuard | null = null;

export const setLeaveGuard = (check: LeaveGuard | null) => { canLeave = check; };

export const clearLeaveGuard = () => { canLeave = null; };

export const canLeaveNow = (): boolean => (canLeave ? canLeave() : true);
