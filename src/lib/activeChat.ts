/** Which chat is open on screen right now (null = none). A message for THIS chat must not pop up as a notification. */
let active: string | null = null;
export const getActiveChat = (): string | null => active;
export const setActiveChat = (id: string | null): void => {
  active = id;
};
