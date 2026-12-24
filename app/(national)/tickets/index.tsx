import { ManagerTicketsScreen } from '../../../src/components';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

export default function TicketsIndex() {
  useSeenOnFocus(['ticket']);
  return (
    <ManagerTicketsScreen
      roleGroup="(national)"
      showBranchFilter={true}
    />
  );
}
