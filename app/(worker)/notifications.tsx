import React from 'react';
import { NotificationsScreen } from '../../src/components';

export default function WorkerNotifications() {
  return (
    <NotificationsScreen
      homeHref="/(worker)/home"
      base="/(worker)"
    />
  );
}
