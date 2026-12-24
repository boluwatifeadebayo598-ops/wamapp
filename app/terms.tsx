import React from 'react';
import { LegalScreen } from '../src/components/LegalScreen';
import { TERMS_SECTIONS } from '../src/data/legal';

export default function TermsOfUse() {
  return <LegalScreen title="Terms of Use" sections={TERMS_SECTIONS} />;
}
