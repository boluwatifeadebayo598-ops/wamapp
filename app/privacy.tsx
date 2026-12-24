import React from 'react';
import { LegalScreen } from '../src/components/LegalScreen';
import { PRIVACY_SECTIONS } from '../src/data/legal';

export default function PrivacyPolicy() {
  return <LegalScreen title="Privacy Policy" sections={PRIVACY_SECTIONS} />;
}
