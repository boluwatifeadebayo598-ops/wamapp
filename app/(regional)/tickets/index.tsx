import { ManagerTicketsScreen } from '../../../src/components';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

export default function TicketsIndex() {
  useSeenOnFocus(['ticket']);
  return (
    <ManagerTicketsScreen
      roleGroup="(regional)"
      showBranchFilter={true}
    />
  );
}
