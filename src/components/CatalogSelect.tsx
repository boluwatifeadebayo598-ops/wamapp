import React, { useMemo } from 'react';
import { DropdownField, type DropdownOption } from './DropdownField';
import { TextField } from './TextField';

/** Sentinel value for the "Custom" option. */
export const CATALOG_CUSTOM = '__custom__';

type Props = {
  label: string;
  hint?: string;
  /** Options the org has created (roles or departments). Empty → only "Custom" + note. */
  options: DropdownOption[];
  /** Selected option value, CATALOG_CUSTOM, or '' */
  value: string;
  onChange: (value: string) => void;
  /** Text typed when Custom is selected. */
  customText: string;
  onCustomText: (text: string) => void;
  customLabel: string;
  customPlaceholder?: string;
  /** e.g. "No roles yet - create one" (shown when options is empty) */
  emptyNote: string;
  placeholder?: string;
  loading?: boolean;
};

/**
 * Dropdown of org-created values + a "Custom" option that reveals a text box.
 * The caller saves the custom value to the org table on submit (ensureOrgRole / ensureDepartment).
 */
export function CatalogSelect({
  label,
  hint,
  options,
  value,
  onChange,
  customText,
  onCustomText,
  customLabel,
  customPlaceholder,
  emptyNote,
  placeholder,
  loading,
}: Props) {
  const all = useMemo(
    () => [...options, { label: 'Custom', value: CATALOG_CUSTOM }],
    [options],
  );
  return (
    <>
      <DropdownField
        label={label}
        hint={hint}
        value={value}
        options={all}
        onChange={onChange}
        placeholder={placeholder}
        loading={loading}
        sheetNote={options.length === 0 ? emptyNote : undefined}
      />
      {value === CATALOG_CUSTOM ? (
        <TextField
          label={customLabel}
          value={customText}
          onChangeText={onCustomText}
          placeholder={customPlaceholder}
          hint="Saved to your organisation so it appears in future lists."
          style={{ marginBottom: 12 }}
        />
      ) : null}
    </>
  );
}
