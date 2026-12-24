import React from 'react';
import { ChatDirectoryScreen } from '../../../src/components/ChatDirectoryScreen';

export default function ChatDirectory() {
  return <ChatDirectoryScreen chatsBase="/(worker)/chats" />;
}
