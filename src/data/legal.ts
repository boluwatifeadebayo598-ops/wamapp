/** In-app legal text. Keep in sync with docs/PRIVACY_POLICY.md and docs/privacy.html (hosted copy for the store listings). */
export const LEGAL_UPDATED = '5 October 2026';
export const LEGAL_CONTACT = 'support@wamapp.org';

export type LegalSection = { heading: string; body: string[] };

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: 'Who we are',
    body: [
      'Wamapp is a workforce and school attendance app used by organisations in Nigeria and similar markets for check-in, team chat, requests, notices and people management.',
      `Questions about privacy: ${LEGAL_CONTACT}.`,
    ],
  },
  {
    heading: 'What we collect',
    body: [
      'Account and profile: your name, work email, role, department, branch and job title, as entered by you or your organisation. If you sign in with Google we receive your email and name from Google, never your Google password.',
      'Attendance and location: check-in and check-out times and, only while you tap check-in with the app open, your location to confirm you are at your branch. We do not track you in the background.',
      'Chat: messages, photos, videos, documents and voice messages you send, and call signalling data (who called whom, when). Call audio and video go directly between participants.',
      'Notifications: a push token for this device so we can alert you to messages, requests and notices. It is removed when you sign out.',
      'Safety: the people you block and the reports you file (reason, optional note and the message concerned) are stored so blocking works and HR/Admin and the CEO of your organisation can review reports.',
      'Organisation content: requests, tickets, complaints, notices and standing reports that your organisation creates in Wamapp.',
    ],
  },
  {
    heading: 'Why we use it',
    body: [
      'To run the service: sign you in, record attendance, deliver chat and notifications, and let your managers and HR do their work. We do not sell personal data and we do not show ads.',
    ],
  },
  {
    heading: 'Who can see it',
    body: [
      'People in your organisation, according to their role: workers see their own records; heads of department, branch, state, regional, national managers, HR and the CEO see people inside their scope. Treat Wamapp like workplace email.',
      'Our hosting and delivery providers (Supabase for database, sign-in and file storage; Apple, Google and Expo for push notifications) process data only to run the service.',
    ],
  },
  {
    heading: 'Deleting your account',
    body: [
      'You can delete your account at any time in the app: Profile > Delete account. Your name, email, job title and sign-in are removed, notifications stop, and the GPS coordinates saved with your check-ins are erased. Your chat media uploads are removed where possible.',
      'Records your organisation needs (attendance times, requests, tickets, chat history) remain on the organisation under the name "Deleted user". If you are the CEO and the only person in the organisation, the whole organisation is deleted. If other people still belong to it, hand over the CEO role or remove the team first.',
      `You can also email ${LEGAL_CONTACT} to ask for deletion or correction.`,
    ],
  },
  {
    heading: 'Your choices',
    body: [
      'You can refuse location, camera, microphone, photo or notification permissions in your phone settings; features that need them (check-in, calls, voice messages, attachments) will then not work, and the rest of the app still does.',
    ],
  },
  {
    heading: 'Security',
    body: [
      'Access is authenticated and restricted by role in the database (Row Level Security) and traffic uses HTTPS. No system is perfect; report suspected issues to ' + LEGAL_CONTACT + '.',
    ],
  },
  {
    heading: 'Schools and young people',
    body: [
      'Wamapp is a business and school administration tool, not an app for unsupervised children. A school that stores student data is responsible for any required parental consent.',
    ],
  },
  {
    heading: 'Changes',
    body: ['We may update this policy; the date above will change when we do.'],
  },
];

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: 'Using Wamapp',
    body: [
      'Wamapp is provided to organisations and their people for attendance, communication and administration. By creating an account or signing in you agree to these terms and to the Privacy Policy.',
      'You must use your own account, keep your password private and give accurate information. Your organisation decides who may join and which role they have.',
    ],
  },
  {
    heading: 'Acceptable use',
    body: [
      'Do not check in from a place you are not at, share another person\'s account, harass others, upload unlawful or harmful content, or try to access data you are not allowed to see or disrupt the service.',
      'Content you post (messages, notices, tickets) may be seen by colleagues and administrators as described in the Privacy Policy.',
    ],
  },
  {
    heading: 'User content, reporting and blocking',
    body: [
      'Zero tolerance: there is no place in Wamapp for objectionable content or abusive users. This includes harassment, bullying, threats, hate speech, sexually explicit material, spam and anything unlawful.',
      'You can report any message or person (long-press a message, or open a profile and choose Report) and block any person (Block user; unblock in Profile > Blocked users). Reports go to your organisation\'s HR/Admin and CEO, who review them promptly, normally within 24 hours, and can remove content and suspend or remove accounts that break these terms. You can also write to support@wamapp.org.',
    ],
  },
  {
    heading: 'Organisations',
    body: [
      'The organisation that invites you controls your workplace records and is responsible for how it uses them, including its own legal duties as an employer or school.',
    ],
  },
  {
    heading: 'Your account',
    body: [
      'You can delete your account in the app (Profile > Delete account). We may suspend accounts that break these terms. Your organisation may also remove you from it.',
    ],
  },
  {
    heading: 'Service and liability',
    body: [
      'Wamapp is provided "as is". We work to keep it available and accurate but do not promise uninterrupted service. Calls, location checks and notifications depend on your device, network and settings. Attendance and standing figures are calculated automatically from the data recorded and should be reviewed by people before decisions are made about anyone. To the extent allowed by law we are not liable for indirect or consequential loss.',
    ],
  },
  {
    heading: 'Changes and contact',
    body: [
      'We may update these terms; continued use after an update means you accept it.',
      `Contact: ${LEGAL_CONTACT}.`,
    ],
  },
];
