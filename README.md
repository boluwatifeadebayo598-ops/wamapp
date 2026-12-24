# Wamapp

Wamapp is a mobile workforce and attendance app for organisations. Teams use it for location-verified check-in and check-out, team chat and calls, requests, tickets and complaints, notices, shift assignment, work logs and people management.

- Website: https://wamapp.org
- Google Play: https://play.google.com/store/apps/details?id=com.wamapp.app

## Main features

- **Onboarding and accounts:** organisation setup for founders (organisation type, branches, work hours, shifts, team size), sign-in with email or Google, invite links, password reset, biometric unlock.
- **Attendance:** check-in and check-out with geofence checks against the branch location, attendance logs and history, remote work location review.
- **Role-based dashboards:** separate areas for workers, heads of department, branch managers, HR, and state, regional, national and CEO/founder roles.
- **Team and people management:** team and department views, inviting and activating people, bulk invite by CSV, promotions, transfers and removals, organisation structure (branches, departments, roles, titles, work hours).
- **Requests, tickets and complaints:** staff requests with approve/reject decisions, tickets, and complaints with responses.
- **Chat and calls:** direct, group and general chats, saved and scheduled messages, attachments, voice messages, and voice and video calls (WebRTC).
- **Standing, recognition and work logs:** standing reports, commendations, notes and certificates, and daily work logs.
- **Notifications:** push notifications and in-app notification lists.

## Tech stack

- Expo SDK 57, React Native 0.86, React 19, TypeScript
- Expo Router (file-based navigation)
- Supabase client (`@supabase/supabase-js`) for authentication, data and realtime updates
- `react-native-webrtc` and `react-native-incall-manager` for calls
- A small local Expo module (`modules/wamapp-call-service`) that keeps Android calls running in the foreground
- Expo Location, Notifications, Secure Store, Local Authentication, Audio, Image and Document Picker

## Folder layout

```
app/                 Screens and navigation (Expo Router)
  onboarding/        Founder organisation setup
  auth/ invite/      Sign-in callbacks, password reset, invite links
  (worker)/          Worker screens
  (hod)/             Head of department screens
  (branch)/          Branch manager screens
  (hr)/              HR screens
  (state)/ (regional)/ (national)/   Regional management screens
  (ceo)/             CEO / founder screens
assets/              App icons, splash image, logo and call sounds
design-preview/      Screenshots of the sign-in and onboarding designs
modules/             Local Expo native module for Android call service
plugins/             Expo config plugins and a Babel transform
scripts/             Client-side unit tests and static route audits
src/
  components/        Reusable UI and shared screens
  context/           App state providers
  data/              Legal text and sample data
  hooks/             Data and UI hooks
  lib/               App logic and service clients
  theme/             Design tokens
  utils/             Helpers (storage, geo, time, caching)
app.json             Expo app configuration
```

## About this copy

This repository contains the mobile app's client-side code for reading and evaluation. The backend (database rules and migrations, server functions and billing setup) and the environment configuration are kept private, so this copy will not run on its own.

## Licence

Copyright (c) 2026 Adebayo Boluwatife Philip. All rights reserved. See [LICENSE](LICENSE). Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
