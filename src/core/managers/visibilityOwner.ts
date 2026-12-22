// Decides who reacts when the tab is hidden or shown, one owner at a time
// Owners stack up and only the top one hears it, so an overlay and the screen under it
// never both control audioManager

export type VisibilityHandler = (hidden: boolean) => void;

interface VisibilityClaim {
  key: string;
  handler: VisibilityHandler;
  claimId: number;
}

// What this reads from the document, which is missing under node
type VisibilityDocument = Pick<Document, 'hidden' | 'addEventListener'>;

interface VisibilityOwners {
  claim: (key: string, handler: VisibilityHandler) => () => void;
}

function createVisibilityOwners(getDocument: () => VisibilityDocument | null | undefined): VisibilityOwners {
  const stack: VisibilityClaim[] = [];
  let nextClaimId = 1;
  let attached = false;

  const onVisibilityChange = () => {
    const top = stack[stack.length - 1];
    if (top) top.handler(getDocument()!.hidden);
  };

  const attach = () => {
    if (attached) return;
    const doc = getDocument();
    if (!doc) return;
    doc.addEventListener('visibilitychange', onVisibilityChange);
    attached = true;
  };

  // Reclaiming a key replaces it in place, so an HMR or StrictMode remount can't jump an overlay
  const claim = (key: string, handler: VisibilityHandler) => {
    attach();
    const claimId = nextClaimId++;
    const existing = stack.find(entry => entry.key === key);
    if (existing) {
      existing.handler = handler;
      existing.claimId = claimId;
    } else {
      stack.push({ key, handler, claimId });
    }

    // Removes this claim wherever it is, unless the key has since been reclaimed
    return () => {
      const index = stack.findIndex(entry => entry.claimId === claimId);
      if (index !== -1) stack.splice(index, 1);
    };
  };

  return { claim };
}

const visibilityOwners = createVisibilityOwners(() => globalThis.document);

export const claimVisibility = (key: string, handler: VisibilityHandler): (() => void) => visibilityOwners.claim(key, handler);
