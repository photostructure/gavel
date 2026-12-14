import { Check, CircleAlert, X } from 'lucide-react';
import { useState } from 'react';

import { useDismissOnEscape } from '../hooks/useDismissOnEscape';

import {
  toastActionsClasses,
  toastButtonClasses,
  toastClasses,
  toastDismissClasses,
  toastGlyphCellClasses,
  toastGlyphClasses,
} from './toastStyles';

/**
 * Says that the reviewer's Approve stands on an earlier capture than the one shown, which the
 * idle "Approve vN" button alone did not make plain. Dismissing it closes it for this capture
 * version only; App gives each review its own key.
 */
export function OlderApprovalNotice({
  olderApproval,
  disabled,
  onApprove,
}: {
  olderApproval: { approvedVersion: number; captureVersion: number } | undefined;
  // As the verdict buttons' Approve is.
  disabled: boolean;
  onApprove: () => void;
}) {
  const [dismissedVersion, setDismissedVersion] = useState<number>();
  const shown = olderApproval !== undefined && olderApproval.captureVersion !== dismissedVersion;
  const dismiss = () => setDismissedVersion(olderApproval?.captureVersion);
  useDismissOnEscape(shown, dismiss);
  // The live region stays mounted so screen readers announce the toast.
  return (
    <div role="status" aria-label="Approval needed">
      {shown && (
        <div className={toastClasses('warning')}>
          <div className={toastGlyphCellClasses}>
            <CircleAlert aria-hidden="true" size={16} className={toastGlyphClasses.warning} />
          </div>
          {/* No detail line follows, so the title drops its bottom margin. */}
          <div className="col-start-2 row-start-1 font-semibold">
            You approved v{olderApproval.approvedVersion}. v{olderApproval.captureVersion} needs
            your approval.
          </div>
          <div className="col-start-3 row-start-1">
            <button
              type="button"
              aria-label="Dismiss"
              title="Dismiss"
              onClick={dismiss}
              className={toastDismissClasses}
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <div className={toastActionsClasses}>
            <button
              type="button"
              disabled={disabled}
              onClick={onApprove}
              className={toastButtonClasses}
            >
              <Check aria-hidden="true" size={14} />
              Approve v{olderApproval.captureVersion}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
