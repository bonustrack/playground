import { languages, translate, useLanguage } from '../language';
import { Select } from './Select';

export function LanguageSelect() {
  const { browser, preference, choose } = useLanguage();
  return (
    <Select
      label={translate('Interface language')}
      value={preference}
      options={[
        { value: 'auto', label: `${translate('Browser default')} · ${languages[browser]}` },
        ...Object.entries(languages).map(([value, label]) => ({ value, label })),
      ]}
      onChange={(value) => choose(value as typeof preference)}
    />
  );
}
